import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { accounts, configVersions, serverManagers, servers } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { INSTALL_PERMISSIONS, installUrl, liveOrStarter, registerServer, serversWithReeve } from '../../server/utils/sign-up'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-20T12:00:00Z')
const guild = { id: '123456789012345678', name: 'The Reading Room', isOwner: true }
const owner = '323456789012345678'
const someoneElse = '423456789012345678'

let db: BatchDatabase

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await db.insert(accounts).values([{ id: owner, createdAt: now, lastSeenAt: now }, { id: someoneElse, createdAt: now, lastSeenAt: now }])
})

describe('the install link', () => {
  it('locks the server and asks for Warden\'s permissions, never Administrator', () => {
    const url = new URL(installUrl('999', guild.id))
    expect(url.origin + url.pathname).toBe('https://discord.com/oauth2/authorize')
    expect(url.searchParams.get('guild_id')).toBe(guild.id)
    expect(url.searchParams.get('disable_guild_select')).toBe('true')
    expect(url.searchParams.get('scope')).toBe('bot applications.commands')
    const permissions = BigInt(url.searchParams.get('permissions')!)
    expect(permissions).toBe(INSTALL_PERMISSIONS)
    expect(permissions & (1n << 3n)).toBe(0n)
    // Pin Messages, its own permission since February 2026.
    expect(permissions & (1n << 51n)).not.toBe(0n)
  })
})

describe('signing a server up', () => {
  it('writes it as onboarding, owned by whoever signed it up, and is safe to repeat', async () => {
    expect(await registerServer(db, guild, owner, now)).toBe('registered')
    const [row] = await db.select().from(servers).where(eq(servers.id, guild.id))
    expect(row).toMatchObject({ state: 'onboarding', ownerAccountId: owner, name: 'The Reading Room' })
    const managers = await db.select().from(serverManagers).where(eq(serverManagers.serverId, guild.id))
    expect(managers).toMatchObject([{ accountId: owner, isOwner: true }])
    expect(await registerServer(db, guild, owner, now)).toBe('yours')
    expect(await registerServer(db, guild, someoneElse, now)).toBe('taken')
    expect(await serversWithReeve(db, [guild.id, '1'])).toEqual(new Map([[guild.id, 'active']]))
  })

  it('refuses a server that is being removed or was deleted, and says so', async () => {
    for (const state of ['pending_deletion', 'deleted']) {
      await db.delete(serverManagers)
      await db.delete(servers)
      await db.insert(servers).values({ id: guild.id, name: guild.name, state, ownerAccountId: owner, createdAt: now, updatedAt: now })
      expect(await registerServer(db, guild, owner, now)).toBe('removed')
      expect(await registerServer(db, guild, someoneElse, now)).toBe('removed')
      expect(await serversWithReeve(db, [guild.id])).toEqual(new Map([[guild.id, 'removed']]))
      const [row] = await db.select().from(servers).where(eq(servers.id, guild.id))
      expect(row?.state).toBe(state)
    }
  })

  it('lets another manager take on a server whose owner\'s account was erased', async () => {
    expect(await registerServer(db, guild, owner, now)).toBe('registered')
    await db.delete(accounts).where(eq(accounts.id, owner))
    const [orphan] = await db.select().from(servers).where(eq(servers.id, guild.id))
    expect(orphan?.ownerAccountId).toBeNull()
    expect(await registerServer(db, { ...guild, isOwner: false }, someoneElse, now)).toBe('registered')
    const [row] = await db.select().from(servers).where(eq(servers.id, guild.id))
    expect(row).toMatchObject({ state: 'onboarding', ownerAccountId: someoneElse })
    expect(await registerServer(db, guild, someoneElse, now)).toBe('yours')
  })

  it('starts the server on a bundle holding only its guild ID, written once', async () => {
    await registerServer(db, guild, owner, now)
    const first = await liveOrStarter(db, guild.id, owner, now)
    expect(first.version).toBe(1)
    expect(first.files['warden.toml']).toContain(`[guild]\nid = ${guild.id}\n`)
    expect(await liveOrStarter(db, guild.id, owner, now)).toEqual(first)
    expect(await db.select().from(configVersions).where(eq(configVersions.serverId, guild.id))).toHaveLength(1)
  })
})
