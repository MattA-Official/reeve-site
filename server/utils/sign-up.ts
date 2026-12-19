// Signing a server up (hosted build plan D5): the servers row, owned by the person who signed it up, and
// the link that adds Reeve's bot to it. Payment is stubbed until Stripe is set up (D3, B1): no
// subscription is written, so the server stays in `onboarding`. The runtime is told about the server
// (provision) with a starter configuration before the bot joins.
import { and, eq, isNull, sql } from 'drizzle-orm'
import { configVersions, serverManagers, servers } from '../db/schema/control'
import type { ConfigFiles } from './config-bundle'
import { bundleHash } from './config-bundle'
import type { BatchDatabase } from './config-store'
import { liveConfig } from './config-store'
import type { PlanSettings } from './plans'
import type { ConfigBundle } from './runtime'

// Discord permission bits (discord.com/developers/docs/topics/permissions).
const BITS = {
  kickMembers: 1n << 1n,
  banMembers: 1n << 2n,
  manageGuild: 1n << 5n,
  viewAuditLog: 1n << 7n,
  viewChannel: 1n << 10n,
  sendMessages: 1n << 11n,
  manageMessages: 1n << 13n,
  embedLinks: 1n << 14n,
  attachFiles: 1n << 15n,
  readMessageHistory: 1n << 16n,
  manageThreads: 1n << 34n,
  createPrivateThreads: 1n << 36n,
  sendMessagesInThreads: 1n << 38n,
  moderateMembers: 1n << 40n,
  pinMessages: 1n << 51n,
} as const

// What Warden needs with its default settings (Warden's docs/reference/permissions-and-intents.md). Never
// Administrator. Manage Roles and Move Members are only for restrictions a server switches on, so the
// server grants them then.
export const INSTALL_PERMISSIONS = Object.values(BITS).reduce((all, bit) => all | bit, 0n)

// The link that adds the bot to one server, with that server chosen and the choice locked.
export function installUrl(clientId: string, guild: string): string {
  const query = new URLSearchParams({
    client_id: clientId,
    scope: 'bot applications.commands',
    permissions: INSTALL_PERMISSIONS.toString(),
    guild_id: guild,
    disable_guild_select: 'true',
  })
  return `https://discord.com/oauth2/authorize?${query}`
}

// The plans as the sign-up page shows them.
export function signUpPlans(settings: readonly PlanSettings[]) {
  return settings.map(plan => ({ key: plan.key, memberLimit: plan.memberLimit, monthlyUnits: plan.monthlyUnits, monthlyPricePence: plan.monthlyPricePence }))
}

// States in which a server has been removed from Reeve: it can't be signed up again yet (its row stays for
// the records, and a removal in progress must not be undone by a new sign-up).
const REMOVED_STATES: readonly string[] = ['pending_deletion', 'deleted']

// Which of these servers Reeve already has, and which were removed from it.
export async function serversWithReeve(db: BatchDatabase, ids: string[]): Promise<Map<string, 'active' | 'removed'>> {
  if (!ids.length) return new Map()
  const rows = await db.select({ id: servers.id, state: servers.state }).from(servers).where(sql`${servers.id} in ${ids}`)
  return new Map(rows.map(row => [row.id, REMOVED_STATES.includes(row.state) ? 'removed' : 'active']))
}

export type RegisterAnswer = 'registered' | 'yours' | 'taken' | 'removed'

// Writes the server as `onboarding`, owned by the person signing it up, unless Reeve already has it. Signing
// the same server up again is harmless: `yours` if they signed it up before. A removed server is refused.
// A server whose owner's account was erased has no owner: the next manager to sign it up takes it on, in
// the state it is in (the caller has checked with Discord that they manage it).
export async function registerServer(db: BatchDatabase, guild: { id: string, name: string, isOwner: boolean }, accountId: string, now: Date): Promise<RegisterAnswer> {
  const [existing] = await db.select({ owner: servers.ownerAccountId, state: servers.state }).from(servers).where(eq(servers.id, guild.id))
  if (existing && REMOVED_STATES.includes(existing.state)) return 'removed'
  if (existing && existing.owner !== null) return existing.owner === accountId ? 'yours' : 'taken'
  await db.batch([
    existing
      // Only while it still has no owner, so two managers adopting at once can't both win.
      ? db.update(servers).set({ ownerAccountId: accountId, updatedAt: now }).where(and(eq(servers.id, guild.id), isNull(servers.ownerAccountId)))
      : db.insert(servers).values({ id: guild.id, name: guild.name, state: 'onboarding', ownerAccountId: accountId, createdAt: now, updatedAt: now }).onConflictDoNothing(),
    db.insert(serverManagers).values({ serverId: guild.id, accountId, isOwner: guild.isOwner, checkedAt: now })
      .onConflictDoUpdate({ target: [serverManagers.serverId, serverManagers.accountId], set: { isOwner: guild.isOwner, checkedAt: now } }),
  ])
  const [row] = await db.select({ owner: servers.ownerAccountId }).from(servers).where(eq(servers.id, guild.id))
  return row?.owner === accountId ? 'registered' : 'taken'
}

// The bundle a newly signed-up server starts with: only its guild ID. Warden can't run on it, so the hosted
// bot waits in setup mode until the person saves a configuration that passes (runtime thread, 13 Dec).
export function starterFiles(guild: string): ConfigFiles {
  return { 'warden.toml': `# Reeve configuration for this server. Fill in the rest on the dashboard's Configuration tab.\n[guild]\nid = ${guild}\n` }
}

// The server's live configuration, writing the starter as version 1 when it has none yet.
export async function liveOrStarter(db: BatchDatabase, guild: string, accountId: string, now: Date): Promise<ConfigBundle> {
  const live = await liveConfig(db, guild)
  if (live) return live
  const files = starterFiles(guild)
  // Only if the server has no versions at all, so a retried sign-up writes nothing new.
  await db.insert(configVersions).values({
    serverId: guild, version: 1, files, hash: await bundleHash(files), savedFrom: 'website', savedBy: accountId, savedAt: now, validation: 'unchecked', live: true,
  }).onConflictDoNothing()
  return (await liveConfig(db, guild)) ?? { version: 1, files }
}
