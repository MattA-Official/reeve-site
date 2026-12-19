// The History section's rows: each saved version with what changed since the one before it (board:
// Site-Citation-Dashboard-Config, History).
import type { configVersionsWithFiles } from '../../../../server/utils/config-store'
import { changes, type Change } from '../../app/utils/config-form'

export const SHOWN = 20
// A version that rewrote most of a file lists its first changes and a count of the rest.
const MAX_CHANGES = 40

export interface HistoryRow {
  version: number
  savedFrom: 'website' | 'discord' | 'expiry'
  savedBy: string | null
  changedKey: string | null
  savedAt: string
  live: boolean
  // Null for the oldest version listed when the one before it isn't loaded.
  changes: Change[] | null
  more: number
}

export function historyRows(rows: Awaited<ReturnType<typeof configVersionsWithFiles>>): HistoryRow[] {
  return rows.slice(0, SHOWN).map((row, index) => {
    const before = rows[index + 1]
    const all = before || row.version === 1 ? diff(before?.files ?? {}, row.files) : null
    return {
      version: row.version,
      savedFrom: row.savedFrom,
      savedBy: row.savedBy,
      changedKey: row.changedKey,
      savedAt: row.savedAt.toISOString(),
      live: row.live,
      changes: all ? all.slice(0, MAX_CHANGES) : null,
      more: all ? Math.max(0, all.length - MAX_CHANGES) : 0,
    }
  })
}

function diff(before: Record<string, string>, after: Record<string, string>): Change[] {
  const names = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
  return names.flatMap(name => changes(name, before[name] ?? '', after[name] ?? ''))
}
