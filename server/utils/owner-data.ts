// The owner dashboard's Data tab (hosted build plan D4): a server's exports, how long its message log
// keeps messages, and removing Reeve. States and times only, never moderation content.
import { and, desc, eq, or } from 'drizzle-orm'
import { exports, servers } from '../db/schema/control'
import type { BatchDatabase } from './config-store'
import { liveConfig } from './config-store'
import { DELETION_DAYS, enteredAt, moveServer } from './lifecycle'
import { paidUntil } from './operator-store'

const DAY_MS = 24 * 60 * 60 * 1000
// After removal starts, an export can be asked for in its first 14 days.
export const EXPORT_DAYS_AFTER_REMOVAL = 14
// Warden's default for logging.message_store_days (warden-config model.rs).
export const DEFAULT_MESSAGE_STORE_DAYS = 14

// The value one file sets for logging.message_store_days, or undefined. A line reader, not a TOML parser:
// the bot has already validated the file. It reads the key under a [logging] table, as a dotted key
// (logging.message_store_days = 21) and in an inline table (logging = { message_store_days = 21 }).
function storeDaysIn(toml: string | undefined): number | undefined {
  let table = ''
  let found: number | undefined
  for (const raw of (toml ?? '').split('\n')) {
    const line = raw.replace(/#.*$/, '').trim()
    const header = /^\[([^\]]+)\]$/.exec(line)
    if (header) {
      table = header[1]!.replace(/\s/g, '')
      continue
    }
    const value = (table === 'logging' && /^message_store_days\s*=\s*(\d+)$/.exec(line))
      || (table === '' && /^logging\s*\.\s*message_store_days\s*=\s*(\d+)$/.exec(line))
      || (table === '' && /^logging\s*=\s*\{.*\bmessage_store_days\s*=\s*(\d+)/.exec(line))
    if (value) found = Number(value[1])
  }
  return found
}

// logging.message_store_days as the bot sees it: warden.local.toml over warden.toml, else Warden's default.
export function messageStoreDays(wardenToml: string | undefined, localToml?: string): number {
  return storeDaysIn(localToml) ?? storeDaysIn(wardenToml) ?? DEFAULT_MESSAGE_STORE_DAYS
}

export interface OwnerData {
  state: string
  messageStoreDays: number
  exports: { id: number, state: string, requestedAt: Date, expiresAt: Date | null }[]
  // Set once removal has started: when the data is deleted, and until when an export can be asked for.
  removal: { deletesOn: Date, exportsUntil: Date } | null
}

export async function removalDates(db: BatchDatabase, guild: string, state: string) {
  if (state !== 'pending_deletion') return null
  const since = await enteredAt(db, guild, 'pending_deletion')
  if (!since) return null
  return {
    deletesOn: new Date(since.getTime() + DELETION_DAYS * DAY_MS),
    exportsUntil: new Date(since.getTime() + EXPORT_DAYS_AFTER_REMOVAL * DAY_MS),
  }
}

export async function ownerData(db: BatchDatabase, guild: string): Promise<OwnerData | null> {
  const [server] = await db.select({ state: servers.state }).from(servers).where(eq(servers.id, guild))
  if (!server || server.state === 'deleted') return null
  const live = await liveConfig(db, guild)
  const rows = await db.select({ id: exports.id, state: exports.state, requestedAt: exports.requestedAt, expiresAt: exports.expiresAt })
    .from(exports).where(eq(exports.serverId, guild)).orderBy(desc(exports.requestedAt), desc(exports.id)).limit(5)
  return {
    state: server.state,
    messageStoreDays: messageStoreDays(live?.files['warden.toml'], live?.files['warden.local.toml']),
    exports: rows,
    removal: await removalDates(db, guild, server.state),
  }
}

export type ExportAnswer = { queued: number } | { refused: 'open' | 'closed' | 'gone' }

// Queues an export for the runtime to build (R11), asked for by a manager of the server.
export async function requestOwnerExport(db: BatchDatabase, guild: string, accountId: string, now: Date): Promise<ExportAnswer> {
  const [server] = await db.select({ state: servers.state }).from(servers).where(eq(servers.id, guild))
  if (!server || server.state === 'deleted') return { refused: 'gone' }
  const removal = await removalDates(db, guild, server.state)
  if (removal && removal.exportsUntil.getTime() <= now.getTime()) return { refused: 'closed' }
  const [open] = await db.select({ id: exports.id }).from(exports)
    .where(and(eq(exports.serverId, guild), or(eq(exports.state, 'queued'), eq(exports.state, 'running'))))
  if (open) return { refused: 'open' }
  const [row] = await db.insert(exports).values({ serverId: guild, requestedBy: accountId, state: 'queued', requestedAt: now }).returning({ id: exports.id })
  return { queued: row!.id }
}

export type RemovalAnswer = { started: Date } | { refused: 'cancel_first' | 'already' } | { refused: 'paid_time_left', until: Date }

// Starts the 30 days before a server's data is deleted, for a server with nothing to pay for. A server with a
// plan cancels it in Billing first; once the paid time ends, the lifecycle starts removal by itself.
// `stop` stops the server's bot (the runtime's suspend). It runs before anything is written, so a bot that
// can't be stopped leaves the server as it was.
export async function requestRemoval(db: BatchDatabase, guild: string, accountId: string, now: Date, stop: () => Promise<unknown>): Promise<RemovalAnswer> {
  const [server] = await db.select({ state: servers.state }).from(servers).where(eq(servers.id, guild))
  if (!server || server.state === 'pending_deletion' || server.state === 'deleted') return { refused: 'already' }
  if (server.state === 'cancelled') {
    const until = await paidUntil(db, guild)
    if (until && until.getTime() > now.getTime()) return { refused: 'paid_time_left', until }
  }
  else if (server.state !== 'onboarding') return { refused: 'cancel_first' }
  await stop()
  const moved = await moveServer(db, guild, server.state, 'pending_deletion', 'removed by a manager on the website', { type: 'owner', id: accountId }, now)
  if (!moved) return { refused: 'already' }
  return { started: new Date(now.getTime() + DELETION_DAYS * DAY_MS) }
}
