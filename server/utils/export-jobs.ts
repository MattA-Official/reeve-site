// Building and serving exports (Warden build plan R11 part 2). The dashboard and the operator page queue an
// export (owner-data.ts, operator-store.ts); this task asks the runtime to build each one, which stores the
// zip in R2 for 7 days, and the download route streams it to a manager checked again at that moment. The
// export's contents never pass through D1: only its state, object key and expiry.
import { and, asc, eq, inArray, lte } from 'drizzle-orm'
import { exports, servers } from '../db/schema/control'
import type { BatchDatabase } from './config-store'
import { removalDates } from './owner-data'

// At most this many built per run, so one run stays well inside a scheduled Worker's time.
export const EXPORTS_PER_RUN = 3
// A `running` export not finished this long after it was claimed was lost (the run ended); it is marked failed
// so another can be asked for. While running, a row's `expiresAt` holds that deadline; markReady replaces it.
export const STALE_RUNNING_MS = 60 * 60 * 1000

export interface ExportWritten {
  objectKey: string
  bytes: number
  expiresAt: string
}

// An object key the runtime makes for `guild` (warden hosting/reeve-runtime/src/backup.ts).
const OBJECT_KEY = /^exports\/([1-9]\d{0,19})\/[1-9]\d{0,15}-[0-9a-f]{32}\.zip$/

export function isExportKeyFor(guild: string, key: string): boolean {
  return OBJECT_KEY.exec(key)?.[1] === guild
}

// Ends what has run out: ready exports past their expiry, and running ones that were lost. Answers counts.
export async function tidyExports(db: BatchDatabase, now: Date): Promise<{ expired: number, lost: number }> {
  const expired = await db.update(exports).set({ state: 'expired' })
    .where(and(eq(exports.state, 'ready'), lte(exports.expiresAt, now)))
    .returning({ id: exports.id })
  const lost = await db.update(exports).set({ state: 'failed' })
    .where(and(eq(exports.state, 'running'), lte(exports.expiresAt, now)))
    .returning({ id: exports.id })
  return { expired: expired.length, lost: lost.length }
}

// Takes the oldest queued exports for this run, marking them running until STALE_RUNNING_MS from now. A row
// another run took first is left out, so two runs never build the same export.
export async function claimQueued(db: BatchDatabase, now: Date, limit = EXPORTS_PER_RUN): Promise<{ id: number, serverId: string }[]> {
  const queued = await db.select({ id: exports.id, serverId: exports.serverId }).from(exports)
    .where(eq(exports.state, 'queued')).orderBy(asc(exports.requestedAt), asc(exports.id)).limit(limit)
  if (!queued.length) return []
  const taken = await db.update(exports).set({ state: 'running', expiresAt: new Date(now.getTime() + STALE_RUNNING_MS) })
    .where(and(eq(exports.state, 'queued'), inArray(exports.id, queued.map(row => row.id))))
    .returning({ id: exports.id })
  const ids = new Set(taken.map(row => row.id))
  return queued.filter(row => ids.has(row.id))
}

// Records a built export. Refuses a key that isn't this server's, which would be a runtime fault.
export async function markReady(db: BatchDatabase, id: number, guild: string, written: ExportWritten): Promise<boolean> {
  const expiresAt = new Date(written.expiresAt)
  if (!isExportKeyFor(guild, written.objectKey) || Number.isNaN(expiresAt.getTime())) return false
  const rows = await db.update(exports).set({ state: 'ready', objectKey: written.objectKey, expiresAt })
    .where(and(eq(exports.id, id), eq(exports.serverId, guild), eq(exports.state, 'running')))
    .returning({ id: exports.id })
  return rows.length === 1
}

export async function markFailed(db: BatchDatabase, id: number): Promise<void> {
  await db.update(exports).set({ state: 'failed' }).where(and(eq(exports.id, id), eq(exports.state, 'running')))
}

// The export someone may download now: this server's, ready, not expired, and the server not deleted nor past
// the export days of a removal. Null otherwise.
export async function downloadable(db: BatchDatabase, guild: string, id: number, now: Date): Promise<{ objectKey: string } | null> {
  const [server] = await db.select({ state: servers.state }).from(servers).where(eq(servers.id, guild))
  if (!server || server.state === 'deleted') return null
  const removal = await removalDates(db, guild, server.state)
  if (removal && removal.exportsUntil.getTime() <= now.getTime()) return null
  const [row] = await db.select({ objectKey: exports.objectKey, expiresAt: exports.expiresAt, state: exports.state }).from(exports)
    .where(and(eq(exports.id, id), eq(exports.serverId, guild)))
  if (!row || row.state !== 'ready' || !row.objectKey || !row.expiresAt) return null
  if (row.expiresAt.getTime() <= now.getTime() || !isExportKeyFor(guild, row.objectKey)) return null
  return { objectKey: row.objectKey }
}
