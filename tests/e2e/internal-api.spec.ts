import { expect, test } from '@playwright/test'
import { signRequest } from '../../server/utils/internal-link'

// The runtime's routes on the built server (desktop project only). The secret matches playwright.config.ts.
const secret = 'e2e-only-internal-link-secret-of-enough-length'
const unknown = '/api/internal/servers/123456789012345678'

async function signed(method: string, path: string, body = '', key = secret) {
  return { 'x-reeve-signature': await signRequest(key, { method, path, body }, Date.now()), 'content-type': 'application/json' }
}

test('an unsigned or wrongly signed call is refused without detail', async ({ request }) => {
  expect((await request.get(`${unknown}/config`)).status()).toBe(401)
  const wrong = await request.get(`${unknown}/config`, { headers: await signed('GET', `${unknown}/config`, '', `${secret}-not`) })
  expect(wrong.status()).toBe(401)
  // A signature for one path doesn't open another.
  const other = await request.get(`${unknown}/config`, { headers: await signed('GET', '/api/internal/servers/223456789012345678/config') })
  expect(other.status()).toBe(401)
})

test('a signed call reaches the route', async ({ request }) => {
  const config = await request.get(`${unknown}/config`, { headers: await signed('GET', `${unknown}/config`) })
  expect(config.status()).toBe(404)

  const body = JSON.stringify({ gateway: true, at: new Date().toISOString() })
  const health = await request.post(`${unknown}/health`, { data: body, headers: await signed('POST', `${unknown}/health`, body) })
  expect(health.status()).toBe(404)

  const bad = JSON.stringify({ gateway: 'yes' })
  const refused = await request.post(`${unknown}/health`, { data: bad, headers: await signed('POST', `${unknown}/health`, bad) })
  expect(refused.status()).toBe(400)
})

test('an unknown server\'s standing is unknown', async ({ request }) => {
  const response = await request.get(`${unknown}/standing`, { headers: await signed('GET', `${unknown}/standing`) })
  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ standing: 'unknown' })
  expect((await request.get(`${unknown}/standing`)).status()).toBe(401)
})

test('a call with a query is refused, since the signature does not cover it', async ({ request }) => {
  const response = await request.get(`${unknown}/config?version=1`, { headers: await signed('GET', `${unknown}/config`) })
  expect(response.status()).toBe(400)
})

test('leases and usage need a request ID, and answer 404 for an unknown server', async ({ request }) => {
  for (const route of ['leases', 'usage']) {
    const path = `${unknown}/${route}`
    const body = route === 'leases' ? '{}' : JSON.stringify({ hour: new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000).toISOString(), rows: [] })
    const bare = await request.post(path, { data: body, headers: await signed('POST', path, body) })
    expect(bare.status()).toBe(400)
    const withId = await request.post(path, { data: body, headers: { ...await signed('POST', path, body), 'x-reeve-request-id': 'req-00001' } })
    expect(withId.status()).toBe(404)
  }
})

test('a version from a timed change running out names the setting and no member', async ({ request }) => {
  const path = `${unknown}/config-versions`
  const headers = (body: string) => signed('POST', path, body).then(h => ({ ...h, 'x-reeve-request-id': 'req-00001' }))
  const withMember = JSON.stringify({ files: { 'warden.toml': '' }, source: 'expiry', savedBy: '223456789012345678', key: 'llm.enabled', basedOn: 1 })
  expect((await request.post(path, { data: withMember, headers: await headers(withMember) })).status()).toBe(400)
  const noKey = JSON.stringify({ files: { 'warden.toml': '' }, source: 'expiry', savedBy: null, basedOn: 1 })
  expect((await request.post(path, { data: noKey, headers: await headers(noKey) })).status()).toBe(400)
  const good = JSON.stringify({ files: { 'warden.toml': '' }, source: 'expiry', savedBy: null, key: 'llm.enabled', basedOn: 1 })
  expect((await request.post(path, { data: good, headers: await headers(good) })).status()).toBe(404)
})

test('a version from /config set needs a request ID', async ({ request }) => {
  const path = `${unknown}/config-versions`
  const body = JSON.stringify({ files: { 'warden.toml': '' }, savedBy: '223456789012345678', basedOn: null })
  const response = await request.post(path, { data: body, headers: await signed('POST', path, body) })
  expect(response.status()).toBe(400)
})

test('the operator routes admit nothing to anyone not an operator', async ({ request }) => {
  expect((await request.get('/api/operator/servers?q=reading')).status()).toBe(404)
  expect((await request.get('/api/operator/servers/123456789012345678')).status()).toBe(404)
  const grant = await request.post('/api/operator/servers/123456789012345678/grants', {
    data: { units: 1000, reason: 'test' },
    headers: { 'sec-fetch-site': 'same-origin' },
  })
  expect(grant.status()).toBe(404)
})

test('an export download needs someone signed in', async ({ request }) => {
  expect((await request.get('/api/servers/123456789012345678/exports/1')).status()).toBe(401)
})

test('the dashboard\'s config routes need someone signed in', async ({ request }) => {
  expect((await request.get('/api/servers/123456789012345678/config')).status()).toBe(401)
  const save = await request.post('/api/servers/123456789012345678/config', {
    data: { files: { 'warden.toml': '' }, basedOn: null },
    headers: { 'sec-fetch-site': 'same-origin' },
  })
  expect(save.status()).toBe(401)
  const crossSite = await request.post('/api/servers/123456789012345678/config/check', {
    data: { files: { 'warden.toml': '' } },
    headers: { 'sec-fetch-site': 'cross-site' },
  })
  expect(crossSite.status()).toBe(403)
})
