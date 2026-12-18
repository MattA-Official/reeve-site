import { describe, expect, it, vi } from 'vitest'
import { formEncode, keyAllowed, STRIPE_API_VERSION, StripeError, stripeClient } from '../../server/utils/stripe'
import { signStripePayload, verifyStripeSignature } from '../../server/utils/stripe-signature'

describe('form encoding', () => {
  it('writes nested objects and arrays the way Stripe reads them, leaving out empty values', () => {
    const form = formEncode({
      mode: 'subscription',
      line_items: [{ price: 'price_1', quantity: 1 }],
      subscription_data: { trial_period_days: 30, metadata: { guild: '1' }, skipped: undefined },
      payment_method_collection: 'always',
      cancel_at_period_end: false,
      nothing: null,
    })
    expect([...form.entries()]).toEqual([
      ['mode', 'subscription'],
      ['line_items[0][price]', 'price_1'],
      ['line_items[0][quantity]', '1'],
      ['subscription_data[trial_period_days]', '30'],
      ['subscription_data[metadata][guild]', '1'],
      ['payment_method_collection', 'always'],
      ['cancel_at_period_end', 'false'],
    ])
  })
})

describe('the client', () => {
  it('pins the API version, sends the key as a bearer token, and puts GET parameters in the query', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 }))
    await stripeClient('sk_test_abc', fetchImpl as unknown as typeof fetch)({ method: 'GET', path: '/v1/prices', params: { lookup_keys: ['a'], active: true } })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.stripe.com/v1/prices?lookup_keys%5B0%5D=a&active=true')
    expect(init.method).toBe('GET')
    expect(init.body).toBeUndefined()
    expect(init.headers).toMatchObject({ 'authorization': 'Bearer sk_test_abc', 'stripe-version': STRIPE_API_VERSION })
  })

  it('posts a form body with an idempotency key when given one', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'cus_1' }), { status: 200 }))
    await stripeClient('sk_test_abc', fetchImpl as unknown as typeof fetch)({ method: 'POST', path: '/v1/customers', params: { metadata: { discord_user: '1' } }, idempotencyKey: 'k' })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.stripe.com/v1/customers')
    expect(init.body).toBe('metadata%5Bdiscord_user%5D=1')
    expect(init.headers).toMatchObject({ 'content-type': 'application/x-www-form-urlencoded', 'idempotency-key': 'k' })
  })

  it('turns Stripe errors into StripeError with the type and code', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { type: 'card_error', code: 'card_declined', message: 'Declined' } }), { status: 402 }))
    const failure = await stripeClient('sk_test_abc', fetchImpl as unknown as typeof fetch)({ method: 'GET', path: '/v1/x' }).catch(error => error)
    expect(failure).toBeInstanceOf(StripeError)
    expect(failure).toMatchObject({ status: 402, type: 'card_error', code: 'card_declined' })
  })
})

describe('keys', () => {
  it('allows test keys anywhere and live keys only in production', () => {
    expect(keyAllowed('sk_test_1', 'staging')).toBe(true)
    expect(keyAllowed('rk_test_1', '')).toBe(true)
    expect(keyAllowed('sk_live_1', 'staging')).toBe(false)
    expect(keyAllowed('sk_live_1', '')).toBe(false)
    expect(keyAllowed('sk_live_1', 'production')).toBe(true)
    expect(keyAllowed('pk_test_1', 'production')).toBe(false)
  })
})

describe('webhook signatures', () => {
  const secret = 'whsec_test'
  const payload = '{"id":"evt_1","type":"invoice.paid"}'
  const now = 1_800_000_000

  it('accepts a signature Stripe would make', async () => {
    const header = await signStripePayload(payload, secret, now)
    expect(await verifyStripeSignature(payload, header, secret, now * 1000)).toBe(true)
  })

  it('accepts any one of several v1 signatures, as during a secret roll', async () => {
    const good = (await signStripePayload(payload, secret, now)).split(',')[1]
    expect(await verifyStripeSignature(payload, `t=${now},v1=${'0'.repeat(64)},${good}`, secret, now * 1000)).toBe(true)
  })

  it('refuses a changed body, another secret, an old timestamp, or no signature', async () => {
    const header = await signStripePayload(payload, secret, now)
    expect(await verifyStripeSignature(payload.replace('paid', 'void'), header, secret, now * 1000)).toBe(false)
    expect(await verifyStripeSignature(payload, header, 'whsec_other', now * 1000)).toBe(false)
    expect(await verifyStripeSignature(payload, header, secret, (now + 301) * 1000)).toBe(false)
    expect(await verifyStripeSignature(payload, `t=${now}`, secret, now * 1000)).toBe(false)
    expect(await verifyStripeSignature(payload, undefined, secret, now * 1000)).toBe(false)
    expect(await verifyStripeSignature(payload, header, '', now * 1000)).toBe(false)
  })

  it('ignores v0 signatures, which Stripe sends only for testing', async () => {
    const v1 = (await signStripePayload(payload, secret, now)).split(',')[1]!.slice(3)
    expect(await verifyStripeSignature(payload, `t=${now},v0=${v1}`, secret, now * 1000)).toBe(false)
  })
})
