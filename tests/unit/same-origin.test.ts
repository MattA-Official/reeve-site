import { describe, expect, it } from 'vitest'
import { isCrossSite, needsSameOrigin } from '../../server/utils/same-origin'

describe('the same-origin rule', () => {
  it('applies to every /api request that can change data', () => {
    expect(needsSameOrigin('POST', '/api/auth/sign-out')).toBe(true)
    expect(needsSameOrigin('DELETE', '/api/servers/1')).toBe(true)
    expect(needsSameOrigin('patch', '/api/beta')).toBe(true)
  })

  it('leaves reads, pages and the signed routes alone', () => {
    expect(needsSameOrigin('GET', '/api/auth/session')).toBe(false)
    expect(needsSameOrigin('POST', '/dashboard')).toBe(false)
    expect(needsSameOrigin('POST', '/api/stripe/webhook')).toBe(false)
    expect(needsSameOrigin('POST', '/api/internal/usage')).toBe(false)
  })

  it('refuses what a browser marks as cross-site or from another origin', () => {
    expect(isCrossSite({ fetchSite: 'cross-site' })).toBe(true)
    expect(isCrossSite({ fetchSite: 'same-site' })).toBe(true)
    expect(isCrossSite({ origin: 'https://evil.example', host: 'reeve.invalid' })).toBe(true)
    expect(isCrossSite({ origin: 'not a url', host: 'reeve.invalid' })).toBe(true)
  })

  it('lets same-origin requests and non-browser clients through', () => {
    expect(isCrossSite({ fetchSite: 'same-origin', origin: 'https://reeve.invalid', host: 'reeve.invalid' })).toBe(false)
    expect(isCrossSite({})).toBe(false)
  })
})
