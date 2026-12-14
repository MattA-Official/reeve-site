import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { entitlements, messagePacks, plans, servers, subscriptions, usageHourly, usageLeases, usagePeriods, usageRuntimeCounts } from '../../server/db/schema/control'
import type { ServerState } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { addMonths, currentPeriod, issueLease, paygLimitUnits, recordUsage, refundFor } from '../../server/utils/meter'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-04T12:00:00Z')
const guild = '123456789012345678'
const settings = { leaseUnits: 10_000, paygPencePer100k: 300 }

let db: BatchDatabase

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await db.insert(servers).values({ id: guild, name: 'The Reading Room', state: 'active', createdAt: now, updatedAt: now })
})

async function entitle(monthlyAllowance: number, extra: Partial<typeof entitlements.$inferInsert> = {}) {
  await db.insert(entitlements).values({ serverId: guild, monthlyAllowance, source: 'plan', updatedAt: now, ...extra })
}

async function pack(units: number, boughtAt = now, expiresAt = new Date('2028-01-01T00:00:00Z')) {
  const [row] = await db.insert(messagePacks).values({ serverId: guild, unitsBought: units, unitsLeft: units, boughtAt, expiresAt }).returning()
  return row!.id
}

const period = async () => (await db.select().from(usagePeriods))[0]

describe('leases', () => {
  it('spend the allowance first, up to the lease size', async () => {
    await entitle(250_000)
    const lease = await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    expect(lease).toMatchObject({ units: 10_000, split: { allowance: 10_000, pack: 0, payg: 0, byok: 0 }, periodEnd: new Date('2027-02-04T12:00:00Z') })
    expect((await period())?.allowanceUsed).toBe(10_000)
  })

  it('then packs, oldest first, then pay as you go within the budget', async () => {
    await entitle(3_000, { paygBudgetPence: 3 })
    const older = await pack(2_000, new Date('2026-12-01T00:00:00Z'))
    const newer = await pack(2_000)
    const lease = await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    expect(lease).toMatchObject({ units: 8_000, split: { allowance: 3_000, pack: 4_000, payg: 1_000, byok: 0 } })
    const packs = await db.select().from(messagePacks)
    expect(packs.find(row => row.id === older)?.unitsLeft).toBe(0)
    expect(packs.find(row => row.id === newer)?.unitsLeft).toBe(0)
    expect((await period())?.paygUsed).toBe(1_000)
  })

  it('skip expired packs', async () => {
    await entitle(0)
    await pack(5_000, new Date('2025-01-01T00:00:00Z'), new Date('2026-01-01T00:00:00Z'))
    expect(await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)).toMatchObject({ id: null, units: 0, reason: 'spent' })
  })

  it('stop once allowance, packs and budget are spent, until the period ends', async () => {
    await entitle(10_000)
    await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    expect(await issueLease(db, guild, { requestId: 'req-00002' }, settings, now))
      .toEqual({ id: null, units: 0, reason: 'spent', retryAfter: new Date('2027-02-04T12:00:00Z') })
  })

  it('give unspent units back when settled, last spent first', async () => {
    await entitle(6_000, { paygBudgetPence: 3 })
    const packId = await pack(2_000)
    const first = await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    expect(first).toMatchObject({ units: 9_000, split: { allowance: 6_000, pack: 2_000, payg: 1_000 } })
    const second = await issueLease(db, guild, { requestId: 'req-00002', settle: { id: first.id!, unitsReturned: 2_500 } }, settings, now)
    // 1,000 back to pay as you go, 1,500 back to the pack; then spent again in order.
    expect(second).toMatchObject({ units: 2_500, split: { allowance: 0, pack: 1_500, payg: 1_000 } })
    const [old] = await db.select().from(usageLeases).where(eq(usageLeases.id, first.id!))
    expect(old).toMatchObject({ unitsReturned: 2_500, settledBy: 'req-00002' })
    expect((await db.select().from(messagePacks).where(eq(messagePacks.id, packId)))[0]?.unitsLeft).toBe(0)
  })

  it('refund a lease once, however often it is settled', async () => {
    await entitle(20_000)
    const first = await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    await issueLease(db, guild, { requestId: 'req-00002', settle: { id: first.id!, unitsReturned: 10_000 } }, settings, now)
    await issueLease(db, guild, { requestId: 'req-00003', settle: { id: first.id!, unitsReturned: 10_000 } }, settings, now)
    expect((await period())?.allowanceUsed).toBe(20_000)
  })

  it('answer a retry with the same lease and spend nothing more', async () => {
    await entitle(250_000)
    const first = await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    expect(await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)).toEqual(first)
    expect((await period())?.allowanceUsed).toBe(10_000)
  })

  it('never spend the same units twice when asked for at once', async () => {
    await entitle(15_000)
    const leases = await Promise.all(['req-00001', 'req-00002', 'req-00003'].map(requestId => issueLease(db, guild, { requestId }, settings, now)))
    expect(leases.reduce((sum, lease) => sum + lease.units, 0)).toBe(15_000)
    expect((await period())?.allowanceUsed).toBe(15_000)
  })

  it('count but never limit a server that brings its own keys', async () => {
    await entitle(0, { bringYourOwnKeys: true })
    const lease = await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    expect(lease).toMatchObject({ units: 10_000, split: { byok: 10_000 } })
    expect(lease).not.toHaveProperty('limit')
  })

  it('say how much the period could grant in all, and how much is left after the lease', async () => {
    await entitle(30_000, { paygBudgetPence: 3 })
    await pack(5_000)
    // Allowance 30,000, a 5,000 pack and a 1,000-unit budget: 36,000 in all.
    const first = await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    expect(first).toMatchObject({ limit: { total: 36_000, left: 26_000 } })
    await issueLease(db, guild, { requestId: 'req-00002', settle: { id: first.id!, unitsReturned: 0 } }, settings, now)
    const third = await issueLease(db, guild, { requestId: 'req-00003' }, settings, now)
    expect(third).toMatchObject({ units: 10_000, split: { allowance: 10_000 }, limit: { total: 36_000, left: 6_000 } })
    // A retry answers with the balance as it is now.
    expect(await issueLease(db, guild, { requestId: 'req-00003' }, settings, now)).toMatchObject({ limit: { left: 6_000 } })
  })

  it('leave pack units spent in an earlier period out of this period\'s total', async () => {
    await entitle(30_000)
    const packId = await pack(5_000, new Date('2026-11-01T00:00:00Z'))
    // 4,000 of the pack went in an earlier period.
    await db.update(messagePacks).set({ unitsLeft: 1_000 }).where(eq(messagePacks.id, packId))
    expect(await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)).toMatchObject({ limit: { total: 31_000, left: 21_000 } })
  })

  it('count pack units given back as unused', async () => {
    await entitle(0)
    await pack(15_000)
    const first = await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    expect(first).toMatchObject({ split: { pack: 10_000 }, limit: { total: 15_000, left: 5_000 } })
    const second = await issueLease(db, guild, { requestId: 'req-00002', settle: { id: first.id!, unitsReturned: 4_000 } }, settings, now)
    // 4,000 back to the pack, then 9,000 spent: 6,000 + 9,000 used, nothing left.
    expect(second).toMatchObject({ units: 9_000, limit: { total: 15_000, left: 0 } })
  })

  it('leave the limit out of a refusal', async () => {
    await entitle(10_000)
    await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    expect(await issueLease(db, guild, { requestId: 'req-00002' }, settings, now)).not.toHaveProperty('limit')
  })

  it.each<[ServerState, string]>([['onboarding', 'no_plan'], ['pending_deletion', 'cancelled'], ['deleted', 'cancelled']])('refuse a server that is %s', async (state, reason) => {
    await entitle(250_000)
    await db.update(servers).set({ state }).where(eq(servers.id, guild))
    expect(await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)).toMatchObject({ units: 0, reason })
  })

  it('refuse a server without an entitlement', async () => {
    expect(await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)).toMatchObject({ units: 0, reason: 'no_plan' })
  })

  it('follow a raised allowance in the same period', async () => {
    await entitle(10_000)
    await issueLease(db, guild, { requestId: 'req-00001' }, settings, now)
    await db.update(entitlements).set({ monthlyAllowance: 25_000 })
    expect(await issueLease(db, guild, { requestId: 'req-00002' }, settings, now)).toMatchObject({ units: 10_000 })
  })
})

describe('a subscription\'s period', () => {
  async function subscribed(start: string, end: string) {
    const [plan] = await db.insert(plans).values({ key: 'small', memberLimit: 5_000, monthlyUnits: 10_000, triageLimit: 0, unitRates: { gate: 1, full: 6, edit: 1 }, supportLevel: 'standard', monthlyPricePence: 900, activeFrom: now }).returning()
    await db.insert(subscriptions).values({ serverId: guild, planId: plan!.id, stripeCustomerId: 'cus_test', stripeSubscriptionId: 'sub_test', status: 'active', currentPeriodStart: new Date(start), currentPeriodEnd: new Date(end), updatedAt: now })
  }

  it('stays in force after it ends until Stripe renews it, so no fresh allowance appears', async () => {
    await subscribed('2026-12-15T00:00:00Z', '2027-01-15T00:00:00Z')
    await entitle(10_000)
    await issueLease(db, guild, { requestId: 'req-00001' }, settings, new Date('2027-01-10T00:00:00Z'))
    const late = new Date('2027-01-15T00:05:00Z')
    expect(await issueLease(db, guild, { requestId: 'req-00002' }, settings, late))
      .toEqual({ id: null, units: 0, reason: 'spent', retryAfter: new Date(late.getTime() + 3_600_000) })
    expect(await db.select().from(usagePeriods)).toHaveLength(1)
  })

  it('ends a cancelled server\'s leases with its paid period', async () => {
    await subscribed('2026-12-15T00:00:00Z', '2027-01-15T00:00:00Z')
    await entitle(250_000)
    await db.update(servers).set({ state: 'cancelled' })
    expect(await issueLease(db, guild, { requestId: 'req-00001' }, settings, new Date('2027-01-10T00:00:00Z'))).toMatchObject({ units: 10_000 })
    expect(await issueLease(db, guild, { requestId: 'req-00002' }, settings, new Date('2027-03-01T00:00:00Z'))).toMatchObject({ units: 0, reason: 'cancelled' })
  })
})

describe('the meter\'s sums', () => {
  it('turn a budget into units', () => {
    expect(paygLimitUnits(300, settings)).toBe(100_000)
    expect(paygLimitUnits(null, settings)).toBe(0)
  })

  it('give back pay as you go, then packs, then allowance', () => {
    const lease = { fromAllowance: 100, fromPayg: 50, packSpends: [{ packId: 1, units: 30 }, { packId: 2, units: 20 }], periodStart: now }
    expect(refundFor(lease, 110)).toEqual({ payg: 50, packs: [{ packId: 2, units: 20 }, { packId: 1, units: 30 }], allowance: 10, periodStart: now })
  })

  it('count months from when the server was added, without a subscription', async () => {
    expect(await currentPeriod(db, guild, new Date('2027-03-10T00:00:00Z')))
      .toEqual({ start: new Date('2027-03-04T12:00:00Z'), end: new Date('2027-04-04T12:00:00Z'), ended: false })
    expect(await currentPeriod(db, guild, new Date('2027-03-04T11:00:00Z')))
      .toEqual({ start: new Date('2027-02-04T12:00:00Z'), end: new Date('2027-03-04T12:00:00Z'), ended: false })
  })

  it('end a month on its last day when it is shorter', () => {
    expect(addMonths(new Date('2027-01-31T00:00:00Z'), 1)).toEqual(new Date('2027-02-28T00:00:00Z'))
    expect(addMonths(new Date('2027-01-31T00:00:00Z'), 2)).toEqual(new Date('2027-03-31T00:00:00Z'))
  })
})

describe('hourly usage', () => {
  it('replaces the hour\'s total for each source', async () => {
    const hour = new Date('2027-01-04T11:00:00Z')
    const row = { source: 'allowance' as const, gateUnits: 10, fullUnits: 6, editUnits: 1, triageCount: 0, screenedMessages: 0, triageChecks: 0 }
    await recordUsage(db, guild, hour, [row])
    await recordUsage(db, guild, hour, [{ ...row, gateUnits: 20 }, { ...row, source: 'pack' }])
    const rows = await db.select().from(usageHourly)
    expect(rows.map(each => [each.source, each.gateUnits])).toEqual([['allowance', 20], ['pack', 10]])
  })

  it('stores learned triage\'s counts, and the runtime\'s own counts only when sent', async () => {
    const hour = new Date('2027-01-04T11:00:00Z')
    const row = { source: 'allowance' as const, gateUnits: 0, fullUnits: 0, editUnits: 0, triageCount: 0, screenedMessages: 900, triageChecks: 70 }
    const runtime = { embedCalls: 90, embeddedMessages: 900, checks: 70, checkInputTokens: 52_000, claudeCalls: 2, claudeInputTokens: 8_000, claudeOutputTokens: 400 }
    await recordUsage(db, guild, hour, [row], runtime, hour)
    expect((await db.select().from(usageHourly))[0]).toMatchObject({ screenedMessages: 900, triageChecks: 70 })
    // A later report with no rows replaces the runtime's counts; one without them leaves them.
    await recordUsage(db, guild, hour, [], { ...runtime, embedCalls: 91 }, hour)
    await recordUsage(db, guild, hour, [{ ...row, screenedMessages: 901 }], null, hour)
    expect((await db.select().from(usageRuntimeCounts)).map(each => [each.embedCalls, each.embeddedMessages, each.claudeCalls, each.claudeOutputTokens])).toEqual([[91, 900, 2, 400]])
    expect((await db.select().from(usageHourly))[0]?.screenedMessages).toBe(901)
  })
})
