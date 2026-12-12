import { describe, expect, it } from 'vitest'
import { MAX_SKEW_SECONDS, signRequest, verifySignature } from '../../server/utils/internal-link'

const secret = 'a-test-secret-that-is-at-least-32-characters'
const request = { method: 'POST', path: '/api/internal/servers/123456789012345678/health', body: '{"gateway":true}' }
const now = Date.UTC(2027, 0, 4, 12)

describe('signing the runtime\'s calls', () => {
  it('accepts its own signature', async () => {
    expect(await verifySignature(secret, await signRequest(secret, request, now), request, now)).toBe(true)
  })

  it('refuses a changed body, path, method or secret', async () => {
    const header = await signRequest(secret, request, now)
    expect(await verifySignature(secret, header, { ...request, body: '{"gateway":false}' }, now)).toBe(false)
    expect(await verifySignature(secret, header, { ...request, path: '/api/internal/servers/223456789012345678/health' }, now)).toBe(false)
    expect(await verifySignature(secret, header, { ...request, method: 'GET' }, now)).toBe(false)
    expect(await verifySignature(`${secret}x`, header, request, now)).toBe(false)
  })

  it('refuses an old or future signature', async () => {
    const header = await signRequest(secret, request, now)
    expect(await verifySignature(secret, header, request, now + (MAX_SKEW_SECONDS + 1) * 1000)).toBe(false)
    expect(await verifySignature(secret, header, request, now - (MAX_SKEW_SECONDS + 1) * 1000)).toBe(false)
    expect(await verifySignature(secret, header, request, now + 60_000)).toBe(true)
  })

  it('refuses everything without a proper secret or header', async () => {
    const header = await signRequest('short', request, now)
    expect(await verifySignature('short', header, request, now)).toBe(false)
    expect(await verifySignature('', header, request, now)).toBe(false)
    expect(await verifySignature(secret, undefined, request, now)).toBe(false)
    expect(await verifySignature(secret, 't=abc,v1=00', request, now)).toBe(false)
  })
})
