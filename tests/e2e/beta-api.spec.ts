import { expect, test } from '@playwright/test'

// app.config.ts uses Nuxt's defineAppConfig, which is a plain identity function outside Nuxt.
;

(globalThis as Record<string, unknown>).defineAppConfig = (config: unknown) => config
const { default: appConfig } = await import('../../app/app.config')
const signupOpen = appConfig.reeve.betaSignup

const valid = { role: 'owner', members: 'small', email: 'e2e@example.com', trap: '' }

// The sign-up API on the built server. It runs in the desktop project only and sends three requests, so a
// retry stays inside the rate limit.
// Which test runs follows betaSignup in app.config.ts, the same switch the API reads.
if (!signupOpen) {
  test('the beta API collects nothing while sign-up is closed', async ({ request }) => {
    const response = await request.post('/api/beta', { data: { ...valid, server: 'E2E closed' } })
    expect(response.status()).toBe(404)
  })
}
else test('the beta API stores a valid request and turns away a bad one', async ({ request }, testInfo) => {
  const ok = await request.post('/api/beta', { data: { ...valid, server: `E2E ${testInfo.project.name}` } })
  expect(ok.status()).toBe(201)
  expect(await ok.json()).toEqual({ ok: true })

  const bad = await request.post('/api/beta', { data: { server: '', role: 'king', members: 'small', email: 'nope' } })
  expect(bad.status()).toBe(400)

  // Another site's form can't sign anyone up.
  const crossSite = await request.post('/api/beta', {
    form: { server: 'Forged', role: 'owner', members: 'small', email: 'victim@example.com' },
    headers: { Origin: 'https://evil.example' },
  })
  expect(crossSite.status()).toBe(415)
})
