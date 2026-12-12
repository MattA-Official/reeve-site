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
    savedAt: configVersions.savedAt,
    live: configVersions.live,
  }).from(configVersions).where(eq(configVersions.serverId, guild)).orderBy(desc(configVersions.version)).limit(limit)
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
// applied it (makeLive).
export async function addWebsiteVersion(db: BatchDatabase, guild: string, files: ConfigFiles, savedBy: string, now: Date): Promise<number> {
  const version = await nextVersion(db, guild)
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
  return version
}

export async function makeLive(db: BatchDatabase, guild: string, version: number): Promise<void> {
  await db.batch([
    db.update(configVersions).set({ live: false }).where(and(eq(configVersions.serverId, guild), eq(configVersions.live, true))),
    db.update(configVersions).set({ live: true }).where(and(eq(configVersions.serverId, guild), eq(configVersions.version, version))),
  ])
}

export type DiscordSave
  = | { outcome: 'created', version: number }
    | { outcome: 'conflict', live: number | null }

// Stores a version the bot has already applied after /config set. It becomes live only if the version it
// was based on is still live; otherwise someone saved on the website meanwhile, nothing is written, and
// the bot goes back to the live version. A retry with the same request ID returns the first answer.
export async function recordDiscordVersion(
  db: BatchDatabase,
  guild: string,
  save: { files: ConfigFiles, savedBy: string, basedOn: number | null, requestId: string },
  now: Date,
): Promise<DiscordSave> {
  const [earlier] = await db.select({ version: configVersions.version }).from(configVersions)
    .where(and(eq(configVersions.serverId, guild), eq(configVersions.requestId, save.requestId)))
  if (earlier) return { outcome: 'created', version: earlier.version }

  const live = await liveConfig(db, guild)
  if ((live?.version ?? null) !== save.basedOn) return { outcome: 'conflict', live: live?.version ?? null }

  const version = await nextVersion(db, guild)
  try {
    // If the live version changed after the read above, the unset matches nothing, the insert breaks the
    // one-live index, and the batch writes nothing.
    await db.batch([
      db.update(configVersions).set({ live: false }).where(and(
        eq(configVersions.serverId, guild), eq(configVersions.live, true), eq(configVersions.version, save.basedOn ?? -1),
      )),
      db.insert(configVersions).values({
        serverId: guild,
        version,
        files: save.files,
        hash: await bundleHash(save.files),
        savedFrom: 'discord',
        savedBy: save.savedBy,
        savedAt: now,
        validation: 'valid',
        live: true,
        requestId: save.requestId,
      }),
    ])
  }
  catch {
    const current = await liveConfig(db, guild)
    return { outcome: 'conflict', live: current?.version ?? null }
  }
  return { outcome: 'created', version }
}

export interface HealthReport {
  gatewayConnected: boolean
  lastBatchAt: Date | null
  lastReviewAt: Date | null
  configVersion: number | null
  measuredAt: Date
}

export async function recordHealth(db: BatchDatabase, guild: string, report: HealthReport, now: Date): Promise<void> {
  const row = { ...report, receivedAt: now }
  await db.insert(serverHealth).values({ serverId: guild, ...row })
    .onConflictDoUpdate({ target: serverHealth.serverId, set: row })
}
