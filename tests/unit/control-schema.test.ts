import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { accounts, configVersions, messagePacks, serverManagers, servers, usageLeases } from '../../server/db/schema/control'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-04T12:00:00Z')

let client: ReturnType<typeof createClient>
let db: ReturnType<typeof drizzle>

beforeEach(async () => {
  // Every migration in order, as D1 applies them, with foreign keys on as D1 has them.
  client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  const files = readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()
  for (const file of files) {
    const sql = readFileSync(resolve(migrationsDir, file), 'utf8')
    for (const statement of sql.split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client)
  await db.insert(accounts).values({ id: '100', createdAt: now, lastSeenAt: now })
  await db.insert(servers).values({ id: '200', name: 'The Reading Room', state: 'trial', ownerAccountId: '100', createdAt: now, updatedAt: now })
})

const version = (n: number, live: boolean) => ({
  serverId: '200', version: n, toml: '', hash: 'x', savedFrom: 'website' as const, savedBy: '100', savedAt: now, validation: 'valid' as const, live,
})

describe('the control plane schema', () => {
  it('keeps at most one live configuration per server', async () => {
    await db.insert(configVersions).values(version(1, true))
    await db.insert(configVersions).values(version(2, false))
    await expect(db.insert(configVersions).values(version(3, true))).rejects.toThrow()
  })

  it('refuses a pack with more left than was bought', async () => {
    await expect(db.insert(messagePacks).values({
      serverId: '200', unitsBought: 100, unitsLeft: 101, boughtAt: now, expiresAt: now,
    })).rejects.toThrow()
  })

  it('refuses a lease that returns more than it issued', async () => {
    await expect(db.insert(usageLeases).values({
      id: 'lease', serverId: '200', unitsIssued: 10, unitsReturned: 11, issuedAt: now,
    })).rejects.toThrow()
  })

  it('refuses rows for a server it has never heard of', async () => {
    await expect(db.insert(serverManagers).values({ serverId: '999', accountId: '100', isOwner: true, checkedAt: now })).rejects.toThrow()
  })

  it('lets an account be erased, forgetting what it managed and keeping the server', async () => {
    await db.insert(serverManagers).values({ serverId: '200', accountId: '100', isOwner: true, checkedAt: now })
    await db.delete(accounts)
    expect(await db.select().from(serverManagers)).toEqual([])
    expect((await db.select().from(servers))[0]?.ownerAccountId).toBeNull()
  })
})
