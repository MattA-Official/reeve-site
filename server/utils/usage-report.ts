// Reads a runtime's hourly usage report (C5, extended for learned triage in S7). Counts only, never content.
import { USAGE_SOURCES } from '../db/schema/control'
import type { RuntimeCounts, UsageRow } from './meter'

const HOUR_MS = 60 * 60 * 1000
const OLDEST_MS = 7 * 24 * HOUR_MS
const COUNTS = ['gateUnits', 'fullUnits', 'editUnits', 'triageCount'] as const
const RUNTIME_COUNTS = ['embedCalls', 'embeddedMessages', 'checks', 'checkInputTokens'] as const
// The runtime's Anthropic route: 0 when absent, for runtimes from before it.
const CLAUDE_COUNTS = ['claudeCalls', 'claudeInputTokens', 'claudeOutputTokens'] as const
const isCount = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0

export type UsageReport = { hour: Date, rows: UsageRow[], runtime: RuntimeCounts | null } | { problem: string }

export function parseUsageReport(body: unknown, now: number): UsageReport {
  const input = body as { hour?: unknown, rows?: unknown, runtimeCounts?: unknown } | null
  const hour = typeof input?.hour === 'string' ? new Date(input.hour) : null
  if (!hour || Number.isNaN(hour.getTime()) || hour.getTime() % HOUR_MS !== 0 || hour.getTime() > now || now - hour.getTime() > OLDEST_MS) {
    return { problem: 'hour' }
  }
  if (!Array.isArray(input?.rows) || input.rows.length > USAGE_SOURCES.length) return { problem: 'rows' }
  const rows: UsageRow[] = []
  const seen = new Set<string>()
  for (const raw of input.rows as (Record<string, unknown> | null)[]) {
    const source = raw?.source
    if (!raw || typeof source !== 'string' || !(USAGE_SOURCES as readonly string[]).includes(source) || seen.has(source)) return { problem: 'source' }
    seen.add(source)
    // Learned triage's counts: 0 when absent, for bots from before them.
    const screenedMessages = raw.screenedMessages ?? 0
    const triageChecks = raw.triageChecks ?? 0
    if (!COUNTS.every(key => isCount(raw[key])) || !isCount(screenedMessages) || !isCount(triageChecks)
      || (triageChecks as number) > (screenedMessages as number)) {
      return { problem: 'counts' }
    }
    rows.push({
      source: source as UsageRow['source'],
      gateUnits: raw.gateUnits as number,
      fullUnits: raw.fullUnits as number,
      editUnits: raw.editUnits as number,
      triageCount: raw.triageCount as number,
      screenedMessages: screenedMessages as number,
      triageChecks: triageChecks as number,
    })
  }
  // The runtime's own Workers AI counts for the hour, when sent: all four, whole and not negative.
  let runtime: RuntimeCounts | null = null
  if (input.runtimeCounts !== undefined) {
    const raw = input.runtimeCounts as Record<string, unknown> | null
    if (!raw || typeof raw !== 'object' || !RUNTIME_COUNTS.every(key => isCount(raw[key]))) return { problem: 'runtimeCounts' }
    const claude = Object.fromEntries(CLAUDE_COUNTS.map(key => [key, raw[key] ?? 0]))
    if (!CLAUDE_COUNTS.every(key => isCount(claude[key]))) return { problem: 'runtimeCounts' }
    runtime = {
      embedCalls: raw.embedCalls as number,
      embeddedMessages: raw.embeddedMessages as number,
      checks: raw.checks as number,
      checkInputTokens: raw.checkInputTokens as number,
      claudeCalls: claude.claudeCalls as number,
      claudeInputTokens: claude.claudeInputTokens as number,
      claudeOutputTokens: claude.claudeOutputTokens as number,
    }
  }
  return { hour, rows, runtime }
}
