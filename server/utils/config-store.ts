// Database steps for config versions and server health (hosted build plan C3–C4), kept apart from the
// routes so tests can run them against an in-memory SQLite database.
//
// At most one version per server is live; a unique index enforces it. Moving `live` is one batch (one
// transaction on D1 and libsql): unset the old version, then set the new one.
import { and, desc, eq, max } from 'drizzle-orm'
import type { BatchItem, BatchResponse } from 'drizzle-orm/batch'
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core'
import { configVersions, serverHealth, servers } from '../db/schema/control'
import type { ConfigFiles } from './config-bundle'
import { bundleHash } from './config-bundle'

export interface BatchDatabase extends BaseSQLiteDatabase<'async', unknown, Record<string, unknown>> {
  batch<U extends BatchItem<'sqlite'>, T extends Readonly<[U, ...U[]]>>(batch: T): Promise<BatchResponse<T>>
}

export async function serverExists(db: BatchDatabase, guild: string): Promise<boolean> {
  const [row] = await db.select({ id: servers.id }).from(servers).where(eq(servers.id, guild))
  return Boolean(row)
}

export async function liveConfig(db: BatchDatabase, guild: string): Promise<{ version: number, files: ConfigFiles } | null> {
  const [row] = await db.select({ version: configVersions.version, files: configVersions.files })
    .from(configVersions)
    .where(and(eq(configVersions.serverId, guild), eq(configVersions.live, true)))
  return row ?? null
}

// The newest versions first, without their files.
export function configHistory(db: BatchDatabase, guild: string, limit = 20) {
  return db.select({
    version: configVersions.version,
    hash: configVersions.hash,
    savedFrom: configVersions.savedFrom,
    savedBy: configVersions.savedBy,
    changedKey: configVersions.changedKey,
    savedAt: configVersions.savedAt,
    live: configVersions.live,
  }).from(configVersions).where(eq(configVersions.serverId, guild)).orderBy(desc(configVersions.version)).limit(limit)
}

// The newest versions first, with their files, for the History section's "what changed". One more than
// asked for, so the oldest shown can be compared with the one before it.
export function configVersionsWithFiles(db: BatchDatabase, guild: string, limit = 20) {
  return db.select({
    version: configVersions.version,
    files: configVersions.files,
    savedFrom: configVersions.savedFrom,
    savedBy: configVersions.savedBy,
    changedKey: configVersions.changedKey,
    savedAt: configVersions.savedAt,
    live: configVersions.live,
  }).from(configVersions).where(eq(configVersions.serverId, guild)).orderBy(desc(configVersions.version)).limit(limit + 1)
}

export async function configVersion(db: BatchDatabase, guild: string, version: number) {
  const [row] = await db.select().from(configVersions)
    .where(and(eq(configVersions.serverId, guild), eq(configVersions.version, version)))
  return row ?? null
}

async function nextVersion(db: BatchDatabase, guild: string): Promise<number> {
  const [row] = await db.select({ latest: max(configVersions.version) }).from(configVersions).where(eq(configVersions.serverId, guild))
  return (row?.latest ?? 0) + 1
}

// Stores a version saved on the website after the bot checked it. It is not live until the bot has
// applied it (makeLive). Null if another website save took the same number meanwhile.
export async function addWebsiteVersion(db: BatchDatabase, guild: string, files: ConfigFiles, savedBy: string, now: Date): Promise<number | null> {
  const version = await nextVersion(db, guild)
  try {
    await db.insert(configVersions).values({
      serverId: guild,
      version,
      files,
      hash: await bundleHash(files),
      savedFrom: 'website',
      savedBy,
      savedAt: now,
      validation: 'valid',
      live: false,
    })
  }
  catch {
    return null
  }
  return version
}

// Makes a version live once the bot has applied it, but only if `basedOn` is still the live version
// (or, for null, nothing is live). If a /config set moved `live` meanwhile, the unset matches nothing,
// the set breaks the one-live index, the batch writes nothing and the answer is false.
export async function makeLive(db: BatchDatabase, guild: string, version: number, basedOn: number | null): Promise<boolean> {
  try {
    await db.batch([
      db.update(configVersions).set({ live: false }).where(and(
        eq(configVersions.serverId, guild), eq(configVersions.live, true), eq(configVersions.version, basedOn ?? -1),
      )),
      db.update(configVersions).set({ live: true }).where(and(eq(configVersions.serverId, guild), eq(configVersions.version, version))),
    ])
  }
  catch {
    return false
  }
  const live = await liveConfig(db, guild)
  return live?.version === version
}

// Makes a version live whatever is live now. Only for when the bot is known to run that version and the
// record has to follow it.
export async function forceLive(db: BatchDatabase, guild: string, version: number): Promise<void> {
  await db.batch([
    db.update(configVersions).set({ live: false }).where(and(eq(configVersions.serverId, guild), eq(configVersions.live, true))),
    db.update(configVersions).set({ live: true }).where(and(eq(configVersions.serverId, guild), eq(configVersions.version, version))),
  ])
}

export type DiscordSave
  = | { outcome: 'created', version: number }
    | { outcome: 'conflict', live: number | null }

// Stores a version the bot has already applied after /config set. It becomes live only if the bot was
// running the live version, or a website version newer than live that the bot has applied but the site
// has not yet marked live (a website save between its push and makeLive). Otherwise someone saved on the
// website meanwhile, nothing is written, and the bot goes back to the live version. A retry with the
// same request ID returns the first answer, even when the two arrive together.
export async function recordDiscordVersion(
  db: BatchDatabase,
  guild: string,
  save: { files: ConfigFiles, source: 'discord' | 'expiry', savedBy: string | null, key?: string | null, basedOn: number | null, requestId: string },
  now: Date,
): Promise<DiscordSave> {
  const earlier = await versionForRequest(db, guild, save.requestId)
  if (earlier !== null) return { outcome: 'created', version: earlier }

  const live = await liveConfig(db, guild)
  const liveVersion = live?.version ?? null
  if (liveVersion !== save.basedOn && !await isPendingWebsiteVersion(db, guild, save.basedOn, liveVersion)) {
    return { outcome: 'conflict', live: liveVersion }
  }

  const version = await nextVersion(db, guild)
  try {
    // If the live version changed after the read above, the unset matches nothing, the insert breaks the
    // one-live index, and the batch writes nothing.
    await db.batch([
      db.update(configVersions).set({ live: false }).where(and(
        eq(configVersions.serverId, guild), eq(configVersions.live, true), eq(configVersions.version, liveVersion ?? -1),
      )),
      db.insert(configVersions).values({
        serverId: guild,
        version,
        files: save.files,
        hash: await bundleHash(save.files),
        savedFrom: save.source,
        savedBy: save.savedBy,
        changedKey: save.key ?? null,
        savedAt: now,
        validation: 'valid',
        live: true,
        requestId: save.requestId,
      }),
    ])
  }
  catch {
    // A retry of this same request may have won the race.
    const won = await versionForRequest(db, guild, save.requestId)
    if (won !== null) return { outcome: 'created', version: won }
    const current = await liveConfig(db, guild)
    return { outcome: 'conflict', live: current?.version ?? null }
  }
  return { outcome: 'created', version }
}

async function versionForRequest(db: BatchDatabase, guild: string, requestId: string): Promise<number | null> {
  const [row] = await db.select({ version: configVersions.version }).from(configVersions)
    .where(and(eq(configVersions.serverId, guild), eq(configVersions.requestId, requestId)))
  return row?.version ?? null
}

// A website version newer than live and not live: stored and pushed, waiting for makeLive. The bot only
// names it as `basedOn` if it applied it.
async function isPendingWebsiteVersion(db: BatchDatabase, guild: string, version: number | null, liveVersion: number | null): Promise<boolean> {
  if (version === null || (liveVersion !== null && version <= liveVersion)) return false
  const row = await configVersion(db, guild, version)
  return row !== null && row.savedFrom === 'website' && !row.live
}

export interface HealthReport {
  gatewayConnected: boolean
  lastBatchAt: Date | null
  lastReviewAt: Date | null
  configVersion: number | null
  // Optional in the report: runtimes from before O1 don't send them.
  configLoadedAt?: Date | null
  lastBackupAt?: Date | null
  backupsReported?: boolean
  measuredAt: Date
}

export async function recordHealth(db: BatchDatabase, guild: string, report: HealthReport, now: Date): Promise<void> {
  const row = { ...report, receivedAt: now }
  await db.insert(serverHealth).values({ serverId: guild, ...row })
    .onConflictDoUpdate({ target: serverHealth.serverId, set: row })
}

// The member count the runtime reads from Discord, for the daily plan-limit check.
export async function recordMemberCount(db: BatchDatabase, guild: string, members: number, at: Date): Promise<void> {
  await db.update(servers).set({ approximateMemberCount: members, memberCountReadAt: at }).where(eq(servers.id, guild))
}
