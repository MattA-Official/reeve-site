import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { accounts, configVersions, exports, lifecycleEvents, plans, servers, subscriptions } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { messageStoreDays, ownerData, requestOwnerExport, requestRemoval } from '../../server/utils/owner-data'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-20T12:00:00Z')
const start = new Date('2027-01-04T00:00:00Z')
const guild = '123456789012345678'
const owner = '323456789012345678'
const DAY = 24 * 60 * 60 * 1000

let db: BatchDatabase

async function addServer(state: 'onboarding' | 'active' | 'cancelled' | 'pending_deletion') {
  await db.insert(servers).values({ id: guild, name: 'The Reading Room', state, createdAt: start, updatedAt: start })
}

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await db.insert(accounts).values({ id: owner, createdAt: start, lastSeenAt: start })
})

describe('the message log setting', () => {
  it('reads logging.message_store_days, or Warden\'s default of 14', () => {
    expect(messageStoreDays('[logging]\nmessage_store_days = 21 # three weeks\n')).toBe(21)
    expect(messageStoreDays('[automod]\nmessage_store_days = 9\n[logging]\nchannel = "1"\n')).toBe(14)
    expect(messageStoreDays('[logging]\n# message_store_days = 30\n')).toBe(14)
    expect(messageStoreDays(undefined)).toBe(14)
    expect(messageStoreDays('logging.message_store_days = 21\n')).toBe(21)
    expect(messageStoreDays('logging = { channel = "1", message_store_days = 30 }\n')).toBe(30)
    expect(messageStoreDays('[logging]\nmessage_store_days = 21\n', '[logging]\nmessage_store_days = 7\n')).toBe(7)
    expect(messageStoreDays('[logging]\nmessage_store_days = 21\n', '[guild]\nid = "1"\n')).toBe(21)
  })
})

describe('the Data tab', () => {
  it('shows the message log days from the live configuration and the latest exports', async () => {
    await addServer('active')
    await db.insert(configVersions).values({
      serverId: guild, version: 1, files: { 'warden.toml': '[logging]\nmessage_store_days = 21\n' }, hash: 'x', savedFrom: 'website', savedBy: owner, savedAt: start, live: true, validation: 'valid',
    })
    await db.insert(exports).values({ serverId: guild, requestedBy: owner, state: 'ready', requestedAt: start, expiresAt: new Date(start.getTime() + 7 * DAY) })
    const data = await ownerData(db, guild)
    expect(data).toMatchObject({ state: 'active', messageStoreDays: 21, removal: null })
    expect(data?.exports).toHaveLength(1)
  })
})

describe('asking for an export', () => {
  it('queues one at a time, recording who asked', async () => {
    await addServer('active')
    expect(await requestOwnerExport(db, guild, owner, now)).toEqual({ queued: expect.any(Number) })
    expect(await requestOwnerExport(db, guild, owner, now)).toEqual({ refused: 'open' })
    const [row] = await db.select().from(exports).where(eq(exports.serverId, guild))
    expect(row).toMatchObject({ requestedBy: owner, state: 'queued' })
  })

  it('closes 14 days after removal starts', async () => {
    await addServer('pending_deletion')
    await db.insert(lifecycleEvents).values({ serverId: guild, fromState: 'onboarding', toState: 'pending_deletion', reason: 'test', actorType: 'owner', actorId: owner, at: new Date(now.getTime() - 15 * DAY) })
    expect(await requestOwnerExport(db, guild, owner, now)).toEqual({ refused: 'closed' })
    expect(await requestOwnerExport(db, guild, owner, new Date(now.getTime() - 2 * DAY))).toEqual({ queued: expect.any(Number) })
  })
})

describe('removing Reeve', () => {
  it('stops the bot, then starts the 30 days for a server without a plan', async () => {
    await addServer('onboarding')
    const stop = vi.fn(async () => ({ suspended: true }))
    expect(await requestRemoval(db, guild, owner, now, stop)).toEqual({ started: new Date(now.getTime() + 30 * DAY) })
    expect(stop).toHaveBeenCalledOnce()
    const data = await ownerData(db, guild)
    expect(data?.removal).toEqual({ deletesOn: new Date(now.getTime() + 30 * DAY), exportsUntil: new Date(now.getTime() + 14 * DAY) })
    const [event] = await db.select().from(lifecycleEvents).where(eq(lifecycleEvents.serverId, guild))
    expect(event).toMatchObject({ toState: 'pending_deletion', actorType: 'owner', actorId: owner })
    expect(await requestRemoval(db, guild, owner, now, stop)).toEqual({ refused: 'already' })
  })

  it('changes nothing when the bot cannot be stopped', async () => {
    await addServer('onboarding')
    const stop = async () => {
      throw new Error('unavailable')
    }
    await expect(requestRemoval(db, guild, owner, now, stop)).rejects.toThrow()
    const [server] = await db.select().from(servers).where(eq(servers.id, guild))
    expect(server?.state).toBe('onboarding')
  })

  it('asks for a plan to be cancelled first, and waits for paid time to run out', async () => {
    await addServer('active')
    const stop = vi.fn(async () => ({ suspended: true }))
    expect(await requestRemoval(db, guild, owner, now, stop)).toEqual({ refused: 'cancel_first' })
    await db.update(servers).set({ state: 'cancelled' }).where(eq(servers.id, guild))
    const [plan] = await db.insert(plans).values({
      key: 'small', memberLimit: 5000, monthlyUnits: 250_000, triageLimit: 100, unitRates: { gate: 1, full: 6, edit: 1 },
      supportLevel: 'standard', monthlyPricePence: 900, activeFrom: start,
    }).returning({ id: plans.id })
    const paidUntil = new Date(now.getTime() + 5 * DAY)
    await db.insert(subscriptions).values({
      serverId: guild, planId: plan!.id, stripeCustomerId: 'cus_test', stripeSubscriptionId: 'sub_test', status: 'active',
      currentPeriodStart: start, currentPeriodEnd: paidUntil, cancelAtPeriodEnd: true, updatedAt: now,
    })
    expect(await requestRemoval(db, guild, owner, now, stop)).toEqual({ refused: 'paid_time_left', until: paidUntil })
    expect(stop).not.toHaveBeenCalled()
  })
})
