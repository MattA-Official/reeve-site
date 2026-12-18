import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { exports, servers } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { claimQueued, downloadable, isExportKeyFor, markFailed, markReady, STALE_RUNNING_MS, tidyExports } from '../../server/utils/export-jobs'
import { markDeleted, moveServer } from '../../server/utils/lifecycle'
import { EXPORT_DAYS_AFTER_REMOVAL } from '../../server/utils/owner-data'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-20T12:00:00Z')
const guild = '123456789012345678'
const other = '223456789012345678'
const key = (g: string, id: number) => `exports/${g}/${id}-${'a'.repeat(32)}.zip`

let db: BatchDatabase

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await db.insert(servers).values([
    { id: guild, name: 'The Reading Room', state: 'trial', createdAt: now, updatedAt: now },
    { id: other, name: 'Elsewhere', state: 'trial', createdAt: now, updatedAt: now },
  ])
})

const queue = async (serverId: string, at = now) =>
  (await db.insert(exports).values({ serverId, requestedBy: null, state: 'queued', requestedAt: at }).returning({ id: exports.id }))[0]!.id

const stateOf = async (id: number) => (await db.select({ state: exports.state }).from(exports).where(eq(exports.id, id)))[0]!.state

describe('export jobs', () => {
  it('claims the oldest queued exports once', async () => {
    const first = await queue(guild, new Date(now.getTime() - 1000))
    const second = await queue(other)
    expect(await claimQueued(db, now, 1)).toEqual([{ id: first, serverId: guild }])
    expect(await claimQueued(db, now)).toEqual([{ id: second, serverId: other }])
    expect(await claimQueued(db, now)).toEqual([])
    expect(await stateOf(first)).toBe('running')
  })

  it('records a built export only with this server\'s key', async () => {
    const id = await queue(guild)
    await claimQueued(db, now)
    const expiresAt = new Date(now.getTime() + 7 * 86_400_000).toISOString()
    expect(await markReady(db, id, guild, { objectKey: key(other, id), bytes: 1, expiresAt })).toBe(false)
    expect(await markReady(db, id, guild, { objectKey: key(guild, id), bytes: 1, expiresAt })).toBe(true)
    expect(await downloadable(db, guild, id, now)).toEqual({ objectKey: key(guild, id) })
    // Not through another server's route, and not once expired.
    expect(await downloadable(db, other, id, now)).toBeNull()
    expect(await downloadable(db, guild, id, new Date(expiresAt))).toBeNull()
  })

  it('expires old ready exports and fails lost running ones', async () => {
    const ready = await queue(guild)
    const lost = await queue(other)
    await claimQueued(db, now)
    await markReady(db, ready, guild, { objectKey: key(guild, ready), bytes: 1, expiresAt: new Date(now.getTime() + 1000).toISOString() })
    const later = new Date(now.getTime() + STALE_RUNNING_MS)
    expect(await tidyExports(db, later)).toEqual({ expired: 1, lost: 1 })
    expect(await stateOf(ready)).toBe('expired')
    expect(await stateOf(lost)).toBe('failed')
  })

  it('times a running export from when it was claimed, not asked for', async () => {
    const id = await queue(guild, new Date(now.getTime() - 3 * STALE_RUNNING_MS))
    await claimQueued(db, now)
    expect(await tidyExports(db, new Date(now.getTime() + STALE_RUNNING_MS - 1000))).toEqual({ expired: 0, lost: 0 })
    expect(await stateOf(id)).toBe('running')
  })

  it('serves no export once a removal\'s export days end or the server is deleted', async () => {
    const id = await queue(guild)
    await claimQueued(db, now)
    const expiresAt = new Date(now.getTime() + 30 * 86_400_000).toISOString()
    await markReady(db, id, guild, { objectKey: key(guild, id), bytes: 1, expiresAt })
    await moveServer(db, guild, 'trial', 'cancelled', 'test', { type: 'system' }, now)
    await moveServer(db, guild, 'cancelled', 'pending_deletion', 'test', { type: 'system' }, now)
    const lastDay = new Date(now.getTime() + EXPORT_DAYS_AFTER_REMOVAL * 86_400_000)
    expect(await downloadable(db, guild, id, new Date(lastDay.getTime() - 1000))).toEqual({ objectKey: key(guild, id) })
    expect(await downloadable(db, guild, id, lastDay)).toBeNull()
    expect(await markDeleted(db, guild, now)).toBe(true)
    expect(await stateOf(id)).toBe('expired')
    expect(await downloadable(db, guild, id, now)).toBeNull()
  })

  it('marks a failed build, and only a running one', async () => {
    const id = await queue(guild)
    await markFailed(db, id)
    expect(await stateOf(id)).toBe('queued')
    await claimQueued(db, now)
    await markFailed(db, id)
    expect(await stateOf(id)).toBe('failed')
  })

  it('knows the runtime\'s key shape', () => {
    expect(isExportKeyFor(guild, key(guild, 3))).toBe(true)
    expect(isExportKeyFor(guild, `${key(guild, 3)}/x`)).toBe(false)
    expect(isExportKeyFor(guild, `backups/${guild}/x.zip`)).toBe(false)
  })
})
