import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { entitlements, lifecycleEvents, plans, servers, subscriptions, usagePeriods } from '../../server/db/schema/control'
import type { ServerState } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { applySubscription, canMove, dailyCheck, LifecycleError, markDeleted, moveServer, stateForSubscription } from '../../server/utils/lifecycle'
import { DRAFT_PLANS, parsePlanSettings, syncPlans } from '../../server/utils/plans'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-04T12:00:00Z')
const day = 24 * 60 * 60 * 1000
const later = (days: number) => new Date(now.getTime() + days * day)
const guild = '123456789012345678'
const meter = { leaseUnits: 10_000, paygPencePer100k: 300 }

let db: BatchDatabase

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await syncPlans(db, DRAFT_PLANS, now)
  await db.insert(servers).values({ id: guild, name: 'The Reading Room', state: 'onboarding', createdAt: now, updatedAt: now })
})

const state = async () => (await db.select({ state: servers.state }).from(servers))[0]?.state
const entitlement = async () => (await db.select().from(entitlements))[0]

async function subscribe(status: string, extra: Partial<typeof subscriptions.$inferInsert> = {}, key = 'small') {
  const [plan] = await db.select().from(plans).where(eq(plans.key, key))
  await db.insert(subscriptions).values({
    serverId: guild,
    planId: plan!.id,
    stripeCustomerId: 'cus_test',
    stripeSubscriptionId: `sub_${Math.random()}`,
    status,
    currentPeriodStart: now,
    currentPeriodEnd: later(30),
    updatedAt: new Date(Date.now()),
    ...extra,
  })
}

async function setStatus(status: string, extra: Partial<typeof subscriptions.$inferInsert> = {}) {
  await db.update(subscriptions).set({ status, updatedAt: new Date(Date.now()), ...extra })
}

describe('plans from config', () => {
  it('are written once, and replaced only when their figures change', async () => {
    expect(await syncPlans(db, DRAFT_PLANS, later(1))).toEqual([])
    const changed = DRAFT_PLANS.map(plan => plan.key === 'small' ? { ...plan, monthlyUnits: 300_000 } : plan)
    expect(await syncPlans(db, changed, later(2))).toEqual(['small'])
    const small = await db.select().from(plans).where(eq(plans.key, 'small'))
    expect(small.map(row => [row.monthlyUnits, row.activeTo !== null])).toEqual([[250_000, true], [300_000, false]])
  })
})

describe('plans from config', () => {
  it('close a plan no longer in the settings', async () => {
    await syncPlans(db, DRAFT_PLANS.filter(plan => plan.key !== 'large'), later(1))
    expect((await db.select().from(plans).where(eq(plans.key, 'large')))[0]?.activeTo).toEqual(later(1))
  })

  it('refuse malformed settings rather than sell an unlimited plan', () => {
    expect(parsePlanSettings(DRAFT_PLANS)).not.toBeNull()
    const { memberLimit: _, ...missing } = DRAFT_PLANS[0]!
    expect(parsePlanSettings([missing])).toBeNull()
    expect(parsePlanSettings([{ ...DRAFT_PLANS[0], unitRates: { gate: 1 } }])).toBeNull()
    // The rates from before learned triage (gate, full check, edit) are no longer a plan's: one unit per screened message.
    expect(parsePlanSettings([{ ...DRAFT_PLANS[0], unitRates: { gate: 1, full: 6, edit: 1 } }])).toBeNull()
    expect(parsePlanSettings([{ ...DRAFT_PLANS[0], unitRates: { screened: 0 } }])).toBeNull()
    expect(parsePlanSettings('[]')).toBeNull()
  })
})

describe('moves', () => {
  it('record one event when the same move is made twice in the same second', async () => {
    expect(await moveServer(db, guild, 'onboarding', 'trial', 'first', { type: 'stripe' }, now)).toBe(true)
    expect(await moveServer(db, guild, 'onboarding', 'trial', 'again', { type: 'stripe' }, now)).toBe(false)
    expect(await db.select().from(lifecycleEvents)).toHaveLength(1)
  })

  it('record nothing for a move that lost a race in the same second', async () => {
    await moveServer(db, guild, 'onboarding', 'active', 'paid', { type: 'stripe' }, now)
    await moveServer(db, guild, 'active', 'cancelled', 'owner cancelled', { type: 'stripe' }, now)
    expect(await moveServer(db, guild, 'grace', 'cancelled', 'stale', { type: 'stripe' }, now)).toBe(false)
    expect((await db.select().from(lifecycleEvents)).map(event => event.reason)).toEqual(['paid', 'owner cancelled'])
  })

  it('follow the lifecycle and are recorded', async () => {
    expect(await moveServer(db, guild, 'onboarding', 'trial', 'payment details taken', { type: 'stripe' }, now)).toBe(true)
    const [event] = await db.select().from(lifecycleEvents)
    expect(event).toMatchObject({ serverId: guild, fromState: 'onboarding', toState: 'trial', actorType: 'stripe', actorId: null })
  })

  it('write nothing when the server already moved', async () => {
    expect(await moveServer(db, guild, 'trial', 'active', 'paid', { type: 'stripe' }, now)).toBe(false)
    expect(await db.select().from(lifecycleEvents)).toHaveLength(0)
    expect(await state()).toBe('onboarding')
  })

  it('refuse a move the lifecycle doesn\'t have', async () => {
    expect(canMove('deleted', 'active')).toBe(false)
    await expect(moveServer(db, guild, 'onboarding', 'deleted', 'no', { type: 'system' }, now)).rejects.toBeInstanceOf(LifecycleError)
  })
})

describe('the subscription', () => {
  it.each<[string, boolean, ServerState, ServerState | null]>([
    ['trialing', false, 'onboarding', 'trial'],
    ['active', false, 'trial', 'active'],
    ['active', false, 'grace', null],
    ['past_due', false, 'active', 'past_due'],
    ['active', true, 'active', 'cancelled'],
    ['canceled', false, 'past_due', 'cancelled'],
  ])('%s (cancel at period end %s) moves a %s server to %s', (status, cancel, from, to) => {
    expect(stateForSubscription(status, cancel, from)).toBe(to)
  })

  it('starts a trial with its plan\'s allowance and a usage period', async () => {
    await subscribe('trialing')
    expect(await applySubscription(db, guild, meter, now)).toBe('trial')
    expect(await entitlement()).toMatchObject({ monthlyAllowance: 250_000, source: 'plan' })
    expect((await db.select().from(usagePeriods))[0]).toMatchObject({ allowance: 250_000, periodStart: now })
  })

  it('keeps the owner\'s pay-as-you-go budget when it changes the entitlement', async () => {
    await subscribe('trialing')
    await applySubscription(db, guild, meter, now)
    await db.update(entitlements).set({ paygBudgetPence: 600 })
    await setStatus('active')
    await applySubscription(db, guild, meter, now)
    expect(await entitlement()).toMatchObject({ paygBudgetPence: 600 })
    expect((await db.select().from(usagePeriods))[0]).toMatchObject({ paygLimit: 200_000 })
  })
})

describe('the daily check', () => {
  async function activeWith(members: number) {
    await subscribe('active')
    await applySubscription(db, guild, meter, now)
    await db.update(servers).set({ approximateMemberCount: members, memberCountReadAt: now })
  }

  it('gives a server over its plan limit 30 days\' grace with the next plan\'s allowance', async () => {
    await activeWith(6_000)
    expect((await dailyCheck(db, meter, now)).moved).toEqual([{ guild, from: 'active', to: 'grace' }])
    expect(await entitlement()).toMatchObject({ monthlyAllowance: 1_000_000, source: 'grace', graceEndsAt: later(30) })
  })

  it('limits it after grace, back to its own plan\'s allowance', async () => {
    await activeWith(6_000)
    await dailyCheck(db, meter, now)
    expect((await dailyCheck(db, meter, later(29))).moved).toEqual([])
    expect((await dailyCheck(db, meter, later(30))).moved).toEqual([{ guild, from: 'grace', to: 'limited' }])
    expect(await entitlement()).toMatchObject({ monthlyAllowance: 250_000, source: 'plan', graceEndsAt: null })
  })

  it('makes it active again once back under the limit', async () => {
    await activeWith(6_000)
    await dailyCheck(db, meter, now)
    await db.update(servers).set({ approximateMemberCount: 4_000, memberCountReadAt: later(1) })
    expect((await dailyCheck(db, meter, later(1))).moved).toEqual([{ guild, from: 'grace', to: 'active' }])
  })

  it('ends grace from when it began, even without the entitlement\'s date', async () => {
    await activeWith(6_000)
    await dailyCheck(db, meter, now)
    await db.update(entitlements).set({ source: 'operator', graceEndsAt: null })
    await db.update(servers).set({ memberCountReadAt: later(30) })
    expect((await dailyCheck(db, meter, later(30))).moved).toEqual([{ guild, from: 'grace', to: 'limited' }])
  })

  it('returns a server to limited, not fresh grace, after a failed payment is paid', async () => {
    await activeWith(6_000)
    await dailyCheck(db, meter, now)
    await dailyCheck(db, meter, later(30))
    await setStatus('past_due')
    expect(await applySubscription(db, guild, meter, later(31))).toBe('past_due')
    await setStatus('active')
    expect(await applySubscription(db, guild, meter, later(32))).toBe('limited')
    await db.update(servers).set({ memberCountReadAt: later(33) })
    expect((await dailyCheck(db, meter, later(33))).moved).toEqual([])
  })

  it('ignores a member count more than a week old', async () => {
    await activeWith(6_000)
    expect((await dailyCheck(db, meter, later(8))).moved).toEqual([])
  })

  it('never puts the largest plan in grace', async () => {
    await subscribe('active', {}, 'large')
    await applySubscription(db, guild, meter, now)
    await db.update(servers).set({ approximateMemberCount: 500_000, memberCountReadAt: now })
    expect((await dailyCheck(db, meter, now)).moved).toEqual([])
  })

  it('starts the 30 days before deletion when a cancelled server\'s period ends, then asks for removal', async () => {
    await subscribe('active', { cancelAtPeriodEnd: true })
    await moveServer(db, guild, 'onboarding', 'active', 'paid', { type: 'stripe' }, now)
    await applySubscription(db, guild, meter, now)
    expect(await state()).toBe('cancelled')
    expect((await dailyCheck(db, meter, later(10))).moved).toEqual([])
    expect((await dailyCheck(db, meter, later(30))).moved).toEqual([{ guild, from: 'cancelled', to: 'pending_deletion' }])
    expect(await entitlement()).toBeUndefined()
    expect((await dailyCheck(db, meter, later(59))).toRemove).toEqual([])
    expect((await dailyCheck(db, meter, later(60))).toRemove).toEqual([guild])
    expect(await markDeleted(db, guild, later(60))).toBe(true)
    expect(await state()).toBe('deleted')
  })
})
