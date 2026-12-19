// The plans on sale (hosted build plan C6). Their figures are drafts (hosted-plan.md, "The allowance
// model"), so they live in runtime config, not code: syncPlans writes them to the plans table, closing a
// plan whose figures changed and opening its replacement, so past subscriptions keep the plan they had.
import { and, asc, eq, isNull } from 'drizzle-orm'
import type { PlanUnitRates } from '../db/schema/control'
import { plans } from '../db/schema/control'
import type { BatchDatabase } from './config-store'

export interface PlanSettings {
  key: string
  // Null for the largest plan, which has no member limit.
  memberLimit: number | null
  monthlyUnits: number
  triageLimit: number
  unitRates: PlanUnitRates
  supportLevel: string
  monthlyPricePence: number
  stripePriceId?: string | null
}

// The drafts from the hosted plan, used when runtime config gives none. Raised about 20% on 13 Dec 2026 to
// cover the store cut on Discord sales (warden PR #230). One unit per screened message, as the bot meters
// learned triage (ADR 0040); the old gate, full-check and edit rates went with the old screen.
export const DRAFT_PLANS: readonly PlanSettings[] = [
  { key: 'small', memberLimit: 5_000, monthlyUnits: 250_000, triageLimit: 500, unitRates: { screened: 1 }, supportLevel: 'standard', monthlyPricePence: 1_100 },
  { key: 'medium', memberLimit: 25_000, monthlyUnits: 1_000_000, triageLimit: 2_000, unitRates: { screened: 1 }, supportLevel: 'standard', monthlyPricePence: 2_900 },
  { key: 'large', memberLimit: null, monthlyUnits: 2_000_000, triageLimit: 5_000, unitRates: { screened: 1 }, supportLevel: 'priority', monthlyPricePence: 5_900 },
]

// A plan with no member limit is stored with the largest integer SQLite holds.
const NO_LIMIT = Number.MAX_SAFE_INTEGER

export type PlanRow = typeof plans.$inferSelect

function same(row: PlanRow, plan: PlanSettings): boolean {
  return row.memberLimit === (plan.memberLimit ?? NO_LIMIT)
    && row.monthlyUnits === plan.monthlyUnits
    && row.triageLimit === plan.triageLimit
    && JSON.stringify(row.unitRates) === JSON.stringify(plan.unitRates)
    && row.supportLevel === plan.supportLevel
    && row.monthlyPricePence === plan.monthlyPricePence
    && (row.stripePriceId ?? null) === (plan.stripePriceId ?? null)
}

// Checks plans read from config. Null if any is malformed, so the caller can fall back to the drafts
// rather than sell a plan with a missing limit as unlimited.
export function parsePlanSettings(value: unknown): PlanSettings[] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const count = (n: unknown) => Number.isInteger(n) && (n as number) >= 0
  const keys = new Set<string>()
  for (const plan of value as Record<string, unknown>[]) {
    const rates = plan?.unitRates as Record<string, unknown> | undefined
    const valid = typeof plan?.key === 'string' && plan.key.length > 0 && !keys.has(plan.key)
      && (plan.memberLimit === null || (count(plan.memberLimit) && (plan.memberLimit as number) > 0))
      && count(plan.monthlyUnits) && count(plan.triageLimit) && count(plan.monthlyPricePence)
      && typeof plan.supportLevel === 'string'
      && (plan.stripePriceId === undefined || plan.stripePriceId === null || typeof plan.stripePriceId === 'string')
      && typeof rates === 'object' && rates !== null && Object.keys(rates).length === 1
      && count(rates.screened) && (rates.screened as number) > 0
    if (!valid) return null
    keys.add(plan.key as string)
  }
  return value as PlanSettings[]
}

// Returns the keys of plans opened. A plan no longer in the settings is closed; its subscriptions keep it.
export async function syncPlans(db: BatchDatabase, settings: readonly PlanSettings[], now: Date): Promise<string[]> {
  const opened: string[] = []
  const wanted = new Set(settings.map(plan => plan.key))
  for (const row of await plansOnSale(db)) {
    if (!wanted.has(row.key)) await db.update(plans).set({ activeTo: now }).where(eq(plans.id, row.id))
  }
  for (const plan of settings) {
    const [current] = await db.select().from(plans).where(and(eq(plans.key, plan.key), isNull(plans.activeTo)))
    if (current && same(current, plan)) continue
    const insert = db.insert(plans).values({
      key: plan.key,
      memberLimit: plan.memberLimit ?? NO_LIMIT,
      monthlyUnits: plan.monthlyUnits,
      triageLimit: plan.triageLimit,
      unitRates: plan.unitRates,
      supportLevel: plan.supportLevel,
      monthlyPricePence: plan.monthlyPricePence,
      stripePriceId: plan.stripePriceId ?? null,
      activeFrom: now,
    })
    if (current) await db.batch([db.update(plans).set({ activeTo: now }).where(eq(plans.id, current.id)), insert])
    else await insert
    opened.push(plan.key)
  }
  return opened
}

// The plans on sale, smallest member limit first.
export function plansOnSale(db: BatchDatabase) {
  return db.select().from(plans).where(isNull(plans.activeTo)).orderBy(asc(plans.memberLimit))
}

// The plan a server outgrowing `plan` gets during grace: the next one up on sale. Null for the largest.
export function nextPlanUp(onSale: readonly PlanRow[], plan: PlanRow): PlanRow | null {
  return onSale.find(candidate => candidate.memberLimit > plan.memberLimit) ?? null
}
