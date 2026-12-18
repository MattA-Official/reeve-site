import { expect, test } from '@playwright/test'
import { signStripePayload } from '../../server/utils/stripe-signature'

// Stripe's webhook on the built server (desktop project only). The secret matches playwright.config.ts.
const secret = 'whsec_e2e-only'
const path = '/api/stripe/webhook'

async function signed(body: string, key = secret, at = Math.floor(Date.now() / 1000)) {
  return { 'stripe-signature': await signStripePayload(body, key, at), 'content-type': 'application/json' }
}

test('an unsigned, wrongly signed or old delivery is refused before anything is read', async ({ request }) => {
  const body = JSON.stringify({ id: 'evt_e2e_refused', type: 'customer.created', data: { object: { id: 'cus_1' } } })
  expect((await request.post(path, { data: body, headers: { 'content-type': 'application/json' } })).status()).toBe(400)
  expect((await request.post(path, { data: body, headers: await signed(body, `${secret}-not`) })).status()).toBe(400)
  expect((await request.post(path, { data: body, headers: await signed(body, secret, Math.floor(Date.now() / 1000) - 3600) })).status()).toBe(400)
})

test('a signed event Reeve does not use is accepted and changes nothing, twice', async ({ request }) => {
  const body = JSON.stringify({ id: `evt_e2e_${Date.now()}`, type: 'customer.created', data: { object: { id: 'cus_1' } } })
  const first = await request.post(path, { data: body, headers: await signed(body) })
  expect(first.status()).toBe(200)
  expect(await first.json()).toEqual({ received: true, outcome: 'ignored' })
  const again = await request.post(path, { data: body, headers: await signed(body) })
  expect(await again.json()).toEqual({ received: true, outcome: 'duplicate' })
})

test('a signed delivery that is not an event is refused', async ({ request }) => {
  const body = JSON.stringify({ hello: 'there' })
  expect((await request.post(path, { data: body, headers: await signed(body) })).status()).toBe(400)
})

test('the webhook takes no browser-only checks: a cross-site header does not stop it', async ({ request }) => {
  const body = JSON.stringify({ id: `evt_e2e_cross_${Date.now()}`, type: 'customer.created', data: { object: { id: 'cus_1' } } })
  const response = await request.post(path, { data: body, headers: { ...(await signed(body)), 'sec-fetch-site': 'cross-site' } })
  expect(response.status()).toBe(200)
})
