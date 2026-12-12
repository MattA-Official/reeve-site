// The meter's draft figures come from runtime config (NUXT_METERING_*), not code: they change once real
// volumes are measured.
import type { MeterSettings } from './meter'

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
