import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { accounts, messagePacks, plans, serverHealth, serverManagers, servers, subscriptions, usageHourly, usagePeriods } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { managedServers, ownerOverview } from '../../server/utils/owner-store'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-20T12:00:00Z')
const start = new Date('2027-01-04T00:00:00Z')
const end = new Date('2027-02-04T00:00:00Z')
const guild = '123456789012345678'
const other = '223456789012345678'
const owner = '323456789012345678'

let db: BatchDatabase

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await db.insert(accounts).values({ id: owner, createdAt: now, lastSeenAt: now })
  await db.insert(servers).values([
    { id: guild, name: 'The Reading Room', state: 'active', approximateMemberCount: 5240, createdAt: start, updatedAt: now },
    { id: other, name: 'Night Owls', state: 'onboarding', createdAt: start, updatedAt: now },
    { id: '423456789012345678', name: 'Gone', state: 'deleted', createdAt: start, updatedAt: now },
  ])
  await db.insert(serverManagers).values([guild, other, '423456789012345678'].map(serverId => ({ serverId, accountId: owner, isOwner: true, checkedAt: now })))
  const [plan] = await db.insert(plans).values({
    key: 'small', memberLimit: 5000, monthlyUnits: 250_000, triageLimit: 100, unitRates: { screened: 1 },
    supportLevel: 'standard', monthlyPricePence: 900, activeFrom: start,
  }).returning({ id: plans.id })
  await db.insert(subscriptions).values({
    serverId: guild, planId: plan!.id, stripeCustomerId: 'cus_test', stripeSubscriptionId: 'sub_test', status: 'active',
    currentPeriodStart: start, currentPeriodEnd: end, updatedAt: now,
  })
})

describe('the servers a person manages', () => {
  it('lists them by name with their plan, leaving out deleted servers', async () => {
    expect(await managedServers(db, owner)).toEqual([
      { id: other, name: 'Night Owls', state: 'onboarding', approximateMemberCount: null, plan: null },
      { id: guild, name: 'The Reading Room', state: 'active', approximateMemberCount: 5240, plan: 'small' },
    ])
    expect(await managedServers(db, '999999999999999999')).toEqual([])
  })
})

describe('a server overview', () => {
  it('counts this period only, and packs that have not expired', async () => {
    await db.insert(usagePeriods).values({ serverId: guild, periodStart: start, periodEnd: end, allowance: 250_000, allowanceUsed: 1200 })
    await db.insert(usageHourly).values([
      { serverId: guild, hour: new Date('2027-01-10T10:00:00Z'), source: 'allowance', screenedMessages: 1000, triageChecks: 80 },
      { serverId: guild, hour: new Date('2027-01-11T10:00:00Z'), source: 'pack', screenedMessages: 10, triageChecks: 1 },
      // Last period: not counted.
      { serverId: guild, hour: new Date('2027-01-01T10:00:00Z'), source: 'allowance', screenedMessages: 999 },
    ])
    await db.insert(messagePacks).values([
      { serverId: guild, unitsBought: 5000, unitsLeft: 4000, boughtAt: start, expiresAt: new Date('2028-01-01T00:00:00Z') },
      { serverId: guild, unitsBought: 5000, unitsLeft: 5000, boughtAt: start, expiresAt: new Date('2027-01-10T00:00:00Z') },
    ])
    await db.insert(serverHealth).values({ serverId: guild, gatewayConnected: true, lastBatchAt: now, measuredAt: now, receivedAt: now })

    const overview = await ownerOverview(db, guild, now)
    expect(overview?.plan).toMatchObject({ key: 'small', memberLimit: 5000, monthlyPricePence: 900, status: 'active' })
    expect(overview?.period).toEqual({ start, end, allowance: 250_000, allowanceUsed: 1200, screening: { screened: 1010, checks: 81 } })
    expect(overview?.packsLeft).toBe(4000)
    expect(overview?.health).toMatchObject({ gatewayConnected: true })
    expect(JSON.stringify(overview)).not.toMatch(/content|message_text/)
  })

  it('answers for a server with no plan, usage or health yet', async () => {
    const overview = await ownerOverview(db, other, now)
    expect(overview?.plan).toBeNull()
    expect(overview?.period.allowance).toBe(0)
    expect(overview?.period.screening).toEqual({ screened: 0, checks: 0 })
    expect(overview?.health).toBeNull()
    expect(await ownerOverview(db, '999999999999999999', now)).toBeNull()
  })
})
