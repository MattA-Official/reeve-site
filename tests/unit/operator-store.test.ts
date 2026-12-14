import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { adminAudit, entitlements, exports, messagePacks, plans, servers, subscriptions } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { issueLease } from '../../server/utils/meter'
import { findServers, grantMessages, lifecycleStops, queueExport, requestDeletion, serverOverview, setSuspended, setTriageAllowed } from '../../server/utils/operator-store'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-04T12:00:00Z')
const guild = '123456789012345678'
const by = { operatorId: '323456789012345678', reason: 'support ticket 12', now }

let db: BatchDatabase

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await db.insert(servers).values([
    { id: guild, name: 'The Reading Room', state: 'active', createdAt: now, updatedAt: now },
    { id: '223456789012345678', name: '100%_real', state: 'cancelled', createdAt: now, updatedAt: now },
  ])
})

const auditActions = async () => (await db.select().from(adminAudit)).map(row => [row.action, row.serverId])

describe('finding servers', () => {
  it('matches the ID or part of the name, and logs the search', async () => {
    expect((await findServers(db, 'reading', by)).map(row => row.id)).toEqual([guild])
    expect((await findServers(db, guild, by)).map(row => row.id)).toEqual([guild])
    expect(await auditActions()).toEqual([['search', null], ['search', null]])
  })

  it('treats % and _ as plain characters', async () => {
    expect((await findServers(db, '%_', by)).map(row => row.name)).toEqual(['100%_real'])
    expect(await findServers(db, 'g_r', by)).toEqual([])
  })
})

describe('looking at a server', () => {
  it('is logged, and shows counts and states only', async () => {
    const overview = await serverOverview(db, guild, by)
    expect(overview?.server).toMatchObject({ id: guild, state: 'active', suspendedAt: null })
    expect(overview?.plan).toBeNull()
    expect(await auditActions()).toEqual([['view', guild]])
  })
})

describe('grants', () => {
  it('add a pack lasting a year, logged with the reason', async () => {
    await grantMessages(db, guild, 50_000, by)
    const [pack] = await db.select().from(messagePacks)
    expect(pack).toMatchObject({ unitsBought: 50_000, unitsLeft: 50_000, stripePaymentId: null, expiresAt: new Date('2028-01-04T12:00:00Z') })
    expect((await db.select().from(adminAudit))[0]).toMatchObject({ action: 'grant 50000', reason: 'support ticket 12' })
  })
})

describe('suspension', () => {
  it('stops leases until resumed, and logs each change once', async () => {
    await db.insert(entitlements).values({ serverId: guild, monthlyAllowance: 250_000, source: 'plan', updatedAt: now })
    expect(await setSuspended(db, guild, true, by)).toBe(true)
    expect(await setSuspended(db, guild, true, by)).toBe(false)
    expect(await issueLease(db, guild, { requestId: 'req-00001' }, { leaseUnits: 10_000, paygPencePer100k: 300 }, now)).toMatchObject({ units: 0, reason: 'suspended' })
    expect(await setSuspended(db, guild, false, by)).toBe(true)
    expect(await issueLease(db, guild, { requestId: 'req-00002' }, { leaseUnits: 10_000, paygPencePer100k: 300 }, now)).toMatchObject({ units: 10_000 })
    expect(await auditActions()).toEqual([['suspend', guild], ['resume', guild]])
  })
})

describe('the screening switch', () => {
  it('starts off, changes once each way, and logs each change', async () => {
    expect((await serverOverview(db, guild, by))?.server.triageAllowed).toBe(false)
    expect(await setTriageAllowed(db, guild, false, by)).toBe(false)
    expect(await setTriageAllowed(db, guild, true, by)).toBe(true)
    expect(await setTriageAllowed(db, guild, true, by)).toBe(false)
    expect((await serverOverview(db, guild, by))?.server.triageAllowed).toBe(true)
    expect(await setTriageAllowed(db, guild, false, by)).toBe(true)
    expect((await auditActions()).filter(([action]) => action?.startsWith('triage'))).toEqual([['triage allow', guild], ['triage disallow', guild]])
  })
})

describe('exports', () => {
  it('queue one at a time', async () => {
    expect(await queueExport(db, guild, by)).not.toBeNull()
    expect(await queueExport(db, guild, by)).toBeNull()
    expect(await db.select().from(exports)).toHaveLength(1)
  })
})

describe('deletion', () => {
  it('starts only once nothing is paid for', async () => {
    expect(await requestDeletion(db, guild, by)).toBe('cancel_first')
    expect(await requestDeletion(db, '223456789012345678', by)).toBe('started')
    expect(await requestDeletion(db, '223456789012345678', by)).toBe('already')
    expect(await auditActions()).toEqual([['delete', '223456789012345678']])
  })

  it('waits until a cancelled server has no paid time left', async () => {
    const cancelled = '223456789012345678'
    const end = await paidTo(cancelled, 5)
    expect(await requestDeletion(db, cancelled, by)).toBe('paid_time_left')
    expect(await auditActions()).toEqual([])
    expect(await requestDeletion(db, cancelled, { ...by, now: new Date(end.getTime() + 1) })).toBe('started')
  })
})

async function paidTo(serverId: string, days: number): Promise<Date> {
  const [plan] = await db.insert(plans).values({
    key: 'small', memberLimit: 1000, monthlyUnits: 250_000, triageLimit: 100, unitRates: { gate: 1, full: 6, edit: 1 },
    supportLevel: 'standard', monthlyPricePence: 900, activeFrom: now,
  }).returning({ id: plans.id })
  const end = new Date(now.getTime() + days * 24 * 60 * 60 * 1000)
  await db.insert(subscriptions).values({
    serverId, planId: plan!.id, stripeCustomerId: 'cus_test', stripeSubscriptionId: 'sub_test', status: 'active',
    currentPeriodStart: now, currentPeriodEnd: end, cancelAtPeriodEnd: true, updatedAt: now,
  })
  return end
}

describe('what the lifecycle keeps stopped', () => {
  it('keeps a server stopped once deletion starts or its paid time runs out', async () => {
    const cancelled = '223456789012345678'
    expect(await lifecycleStops(db, guild, 'active', now)).toBe(false)
    expect(await lifecycleStops(db, guild, 'pending_deletion', now)).toBe(true)
    expect(await lifecycleStops(db, guild, 'deleted', now)).toBe(true)
    expect(await lifecycleStops(db, cancelled, 'cancelled', now)).toBe(true)
    const end = await paidTo(cancelled, 5)
    expect(await lifecycleStops(db, cancelled, 'cancelled', now)).toBe(false)
    expect(await lifecycleStops(db, cancelled, 'cancelled', end)).toBe(true)
  })
})
