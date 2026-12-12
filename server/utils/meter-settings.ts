// The meter's draft figures come from runtime config (NUXT_METERING_*), not code: they change once real
// volumes are measured.
import type { MeterSettings } from './meter'
import type { PlanSettings } from './plans'
import { DRAFT_PLANS, parsePlanSettings } from './plans'

export function meterSettings(): MeterSettings {
  const config = useRuntimeConfig().metering as { leaseUnits?: unknown, paygPencePer100k?: unknown } | undefined
  return {
    leaseUnits: positive(config?.leaseUnits, 10_000),
    paygPencePer100k: positive(config?.paygPencePer100k, 300),
  }
}

function positive(value: unknown, fallback: number): number {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : fallback
}

// The plans on sale, from NUXT_METERING_PLANS (a JSON array of PlanSettings), or the drafts.
export function planSettings(): readonly PlanSettings[] {
  const configured = (useRuntimeConfig().metering as { plans?: unknown } | undefined)?.plans
  if (!Array.isArray(configured) || configured.length === 0) return DRAFT_PLANS
  const parsed = parsePlanSettings(configured)
  if (!parsed) console.warn('metering: NUXT_METERING_PLANS is malformed; using the draft plans')
  return parsed ?? DRAFT_PLANS
}
