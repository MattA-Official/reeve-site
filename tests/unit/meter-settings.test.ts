import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DRAFT_PLANS } from '../../server/utils/plans'

const config = { metering: {} as { plans?: unknown } }
vi.stubGlobal('useRuntimeConfig', () => config)
const { planSettings } = await import('../../server/utils/meter-settings')

describe('plan settings', () => {
  beforeEach(() => {
    config.metering = {}
  })

  it('are the drafts when nothing is configured', () => {
    expect(planSettings()).toBe(DRAFT_PLANS)
    config.metering = { plans: [] }
    expect(planSettings()).toBe(DRAFT_PLANS)
  })

  it('are null, leaving the plans on sale alone, when the config is malformed', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    config.metering = { plans: [{ key: 'small' }] }
    expect(planSettings()).toBeNull()
    config.metering = { plans: 'not json' }
    expect(planSettings()).toBeNull()
  })

  it('are the configured plans when they are well formed', () => {
    const plans = DRAFT_PLANS.map(plan => ({ ...plan, monthlyPricePence: plan.monthlyPricePence + 100 }))
    config.metering = { plans }
    expect(planSettings()).toEqual(plans)
  })
})
