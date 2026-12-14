// The Screening tab's view of learned triage (Warden ADR 0040): the runtime's daily counts and usage rows,
// shaped for the page. Counts only. Board: Site-Citation-Dashboard-Screening.
import type { Limit } from './meter'
import type { ScreeningDay, ScreeningLedgerRow } from './runtime'

export const SCREENING_SPANS = [1, 7, 31] as const
export type ScreeningSpan = typeof SCREENING_SPANS[number]

// Admins are told once screening has used this share of what the period allows (Matt, 14 December).
export const NEAR_LIMIT_SHARE = 0.8

const DAY_MS = 24 * 60 * 60 * 1000

const isoDay = (date: Date) => date.toISOString().slice(0, 10)

export function spanFrom(value: unknown): ScreeningSpan | null {
  const number = typeof value === 'string' && /^\d{1,2}$/.test(value) ? Number(value) : NaN
  return (SCREENING_SPANS as readonly number[]).includes(number) ? number as ScreeningSpan : null
}

// The last `span` whole UTC days, today included.
export function spanRange(span: ScreeningSpan, now: Date): { from: string, to: string } {
  return { from: isoDay(new Date(now.getTime() - (span - 1) * DAY_MS)), to: isoDay(now) }
}

export interface DayRow extends Omit<ScreeningDay, 'mode'> {
  mode: 'off' | 'shadow' | 'on'
}

// Every day in the range, newest first. A day the runtime has nothing for was a day screening was off.
export function everyDay(days: ScreeningDay[], from: string, to: string): DayRow[] {
  const byDay = new Map(days.map(day => [day.day, day]))
  const rows: DayRow[] = []
  for (let time = Date.parse(`${to}T00:00:00Z`); time >= Date.parse(`${from}T00:00:00Z`); time -= DAY_MS) {
    const day = isoDay(new Date(time))
    rows.push(byDay.get(day) ?? { day, mode: 'off', messages: 0, escalated: 0, checked: 0, failed: 0, flagged: 0, safeguarding: 0 })
  }
  return rows
}

// What the allowance card needs, once at least 80% of the period's limit is used. Null before then, and
// when there is no limit (nothing to spend, or the server screens with its own key).
export function nearLimit(limit: Limit | undefined): { used: number, total: number } | null {
  if (!limit || limit.total <= 0) return null
  const used = limit.total - limit.left
  return used / limit.total >= NEAR_LIMIT_SHARE ? { used, total: limit.total } : null
}

// The usage rows as CSV, the same columns as the table. Every value is a number, a known word or an ID, so
// nothing needs quoting, but a cell is quoted anyway if that ever changes.
export function ledgerCsv(rows: ScreeningLedgerRow[]): string {
  const cell = (value: string | number) => {
    const text = String(value)
    return /^[\w:.-]*$/.test(text) ? text : `"${text.replace(/"/g, '""')}"`
  }
  const lines = [['minute_utc', 'paid_from', 'screened', 'checks', 'lease'].join(',')]
  for (const row of rows) lines.push([row.at, row.source, row.screened, row.checks, row.leaseId ?? ''].map(cell).join(','))
  return `${lines.join('\r\n')}\r\n`
}
