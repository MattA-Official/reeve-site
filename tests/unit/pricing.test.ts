import { describe, expect, it } from 'vitest'
import { DRAFT_PLANS } from '../../server/utils/plans'

// app.config.ts uses Nuxt's defineAppConfig, which is a plain identity function outside Nuxt.
;

(globalThis as Record<string, unknown>).defineAppConfig = (config: unknown) => config
const { default: appConfig } = await import('../../app/app.config')

describe('pricing page figures', () => {
  it('show the plans the dashboard sells', () => {
    const shown = appConfig.reeve.pricing.plans.map(plan => [plan.key, plan.memberLimit, plan.monthlyMessages, plan.monthlyPricePence])
    const sold = DRAFT_PLANS.map(plan => [plan.key, plan.memberLimit, plan.monthlyUnits, plan.monthlyPricePence])
    expect(shown).toEqual(sold)
  })

  it('list packs from smallest to largest, each cheaper per message than the last', () => {
    const { packs } = appConfig.reeve.pricing
    for (let i = 1; i < packs.length; i++) {
      expect(packs[i]!.messages).toBeGreaterThan(packs[i - 1]!.messages)
      expect(packs[i]!.pricePence / packs[i]!.messages).toBeLessThanOrEqual(packs[i - 1]!.pricePence / packs[i - 1]!.messages)
    }
  })
})
