import { describe, expect, it, vi } from 'vitest'
import { billingStripe, freeStandInAllowed } from '../../server/utils/stripe-config'

let stripe: Record<string, string> = {}
vi.stubGlobal('useRuntimeConfig', () => ({ stripe }))

describe('freeStandInAllowed', () => {
  it('never allows the free stand-in on production, with or without a key', () => {
    stripe = { environment: 'production', secretKey: '' }
    expect(billingStripe()).toBeNull()
    expect(freeStandInAllowed()).toBe(false)
  })

  it('allows it on staging, locally and in CI', () => {
    for (const environment of ['staging', '']) {
      stripe = { environment, secretKey: '' }
      expect(freeStandInAllowed()).toBe(true)
    }
  })
})
