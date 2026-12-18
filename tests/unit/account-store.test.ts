import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { accounts, serverManagers, servers } from '../../server/db/schema/control'
import { recordManagerCheck, recordSignIn } from '../../layers/dashboard/server/utils/account-store'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const earlier = new Date('2027-01-01T12:00:00Z')
const now = new Date('2027-01-04T12:00:00Z')

let db: ReturnType<typeof drizzle>

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client)
  for (const id of ['A', 'B', 'C']) {
    await db.insert(servers).values({ id, name: id, state: 'trial', createdAt: earlier, updatedAt: earlier })
  }
})

describe('recording a sign-in', () => {
  it('creates the account once and keeps when it was created', async () => {
    await recordSignIn(db, 'u', [], earlier)
    await recordSignIn(db, 'u', [], now)
    expect(await db.select().from(accounts)).toEqual([{ id: 'u', email: null, stripeCustomerId: null, createdAt: earlier, lastSeenAt: now }])
  })

  it('records only Reeve servers the person manages, and forgets ones they no longer do', async () => {
    await recordSignIn(db, 'u', [{ id: 'A', name: 'A', isOwner: true }, { id: 'B', name: 'B', isOwner: false }], earlier)
    const known = await recordSignIn(db, 'u', [{ id: 'B', name: 'B', isOwner: true }, { id: 'Z', name: 'Unknown', isOwner: true }], now)
    expect(known).toEqual(['B'])
    expect(await db.select().from(serverManagers)).toEqual([{ serverId: 'B', accountId: 'u', isOwner: true, checkedAt: now }])
  })

  it('forgets every server when the person manages none', async () => {
    await recordSignIn(db, 'u', [{ id: 'A', name: 'A', isOwner: true }], earlier)
    await recordSignIn(db, 'u', [], now)
    expect(await db.select().from(serverManagers)).toEqual([])
  })
})

describe('checking again before a sensitive action', () => {
  it('drops the row when Discord no longer lists the server', async () => {
    await recordSignIn(db, 'u', [{ id: 'A', name: 'A', isOwner: true }, { id: 'C', name: 'C', isOwner: false }], earlier)
    await recordManagerCheck(db, 'u', 'A', undefined, now)
    expect((await db.select().from(serverManagers)).map(row => row.serverId)).toEqual(['C'])
  })

  it('refreshes the row when it does', async () => {
    // The account exists first, as it does after any sign-in.
    await recordSignIn(db, 'u', [], earlier)
    await recordManagerCheck(db, 'u', 'A', { id: 'A', name: 'A', isOwner: false }, now)
    expect(await db.select().from(serverManagers)).toEqual([{ serverId: 'A', accountId: 'u', isOwner: false, checkedAt: now }])
  })
})
