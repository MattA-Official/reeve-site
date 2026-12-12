// Database steps for sign-in, kept apart from the routes so tests can run them against an in-memory
// SQLite database.
import { and, eq, inArray, notInArray } from 'drizzle-orm'
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core'
import { accounts, serverManagers, servers } from '../../../../server/db/schema/control'
import type { ManageableGuild } from './discord-auth'

type Database = BaseSQLiteDatabase<'async', unknown, Record<string, unknown>>

// Records a sign-in: the account (created on first sign-in), and which of Reeve's servers the person may
// manage now. Servers Reeve has never heard of are not recorded; rows for servers they no longer manage go.
// Returns the IDs of Reeve's servers they manage.
export async function recordSignIn(db: Database, userId: string, guilds: ManageableGuild[], now: Date): Promise<string[]> {
  await db.insert(accounts).values({ id: userId, createdAt: now, lastSeenAt: now })
    .onConflictDoUpdate({ target: accounts.id, set: { lastSeenAt: now } })

  const ids = guilds.map(guild => guild.id)
  const known = ids.length
    ? await db.select({ id: servers.id }).from(servers).where(inArray(servers.id, ids))
    : []
  const knownIds = new Set(known.map(row => row.id))

  for (const guild of guilds) {
    if (!knownIds.has(guild.id)) continue
    await db.insert(serverManagers).values({ serverId: guild.id, accountId: userId, isOwner: guild.isOwner, checkedAt: now })
      .onConflictDoUpdate({ target: [serverManagers.serverId, serverManagers.accountId], set: { isOwner: guild.isOwner, checkedAt: now } })
  }

  const stale = knownIds.size
    ? and(eq(serverManagers.accountId, userId), notInArray(serverManagers.serverId, [...knownIds]))
    : eq(serverManagers.accountId, userId)
  await db.delete(serverManagers).where(stale)

  return [...knownIds]
}

// After asking Discord again before a sensitive action: keep or drop the one row for this server.
export async function recordManagerCheck(db: Database, userId: string, serverId: string, guild: ManageableGuild | undefined, now: Date): Promise<void> {
  if (!guild) {
    await db.delete(serverManagers).where(and(eq(serverManagers.accountId, userId), eq(serverManagers.serverId, serverId)))
    return
  }
  await db.insert(serverManagers).values({ serverId, accountId: userId, isOwner: guild.isOwner, checkedAt: now })
    .onConflictDoUpdate({ target: [serverManagers.serverId, serverManagers.accountId], set: { isOwner: guild.isOwner, checkedAt: now } })
}
