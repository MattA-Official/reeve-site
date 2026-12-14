import { describe, expect, it } from 'vitest'
import { parseUsageReport } from '../../server/utils/usage-report'

const now = Date.parse('2027-01-04T12:30:00Z')
const hour = '2027-01-04T11:00:00.000Z'
const old = { source: 'allowance', gateUnits: 1, fullUnits: 2, editUnits: 3, triageCount: 4 }

describe('usage reports', () => {
  it('reads rows from older bots with the triage counts at 0', () => {
    expect(parseUsageReport({ hour, rows: [old] }, now)).toEqual({
      hour: new Date(hour),
      rows: [{ ...old, screenedMessages: 0, triageChecks: 0 }],
      runtime: null,
    })
  })

  it('reads learned triage\'s counts and the runtime\'s own, even with no rows', () => {
    const runtimeCounts = { embedCalls: 9, embeddedMessages: 90, checks: 7, checkInputTokens: 5_000 }
    const noClaude = { claudeCalls: 0, claudeInputTokens: 0, claudeOutputTokens: 0 }
    expect(parseUsageReport({ hour, rows: [{ ...old, screenedMessages: 90, triageChecks: 7 }], runtimeCounts }, now))
      .toMatchObject({ rows: [{ screenedMessages: 90, triageChecks: 7 }], runtime: { ...runtimeCounts, ...noClaude } })
    expect(parseUsageReport({ hour, rows: [], runtimeCounts }, now)).toEqual({ hour: new Date(hour), rows: [], runtime: { ...runtimeCounts, ...noClaude } })
    const claude = { claudeCalls: 3, claudeInputTokens: 12_000, claudeOutputTokens: 900 }
    expect(parseUsageReport({ hour, rows: [], runtimeCounts: { ...runtimeCounts, ...claude } }, now)).toMatchObject({ runtime: claude })
    expect(parseUsageReport({ hour, rows: [], runtimeCounts: { ...runtimeCounts, claudeCalls: -1 } }, now)).toEqual({ problem: 'runtimeCounts' })
  })

  it('refuses more checks than messages, bad counts and partial runtime counts', () => {
    expect(parseUsageReport({ hour, rows: [{ ...old, screenedMessages: 5, triageChecks: 6 }] }, now)).toEqual({ problem: 'counts' })
    expect(parseUsageReport({ hour, rows: [{ ...old, screenedMessages: -1 }] }, now)).toEqual({ problem: 'counts' })
    expect(parseUsageReport({ hour, rows: [{ ...old, triageChecks: 1.5, screenedMessages: 2 }] }, now)).toEqual({ problem: 'counts' })
    expect(parseUsageReport({ hour, rows: [], runtimeCounts: { embedCalls: 1 } }, now)).toEqual({ problem: 'runtimeCounts' })
    expect(parseUsageReport({ hour, rows: [], runtimeCounts: null }, now)).toEqual({ problem: 'runtimeCounts' })
    expect(parseUsageReport({ hour, rows: [null] }, now)).toEqual({ problem: 'source' })
  })

  it('refuses hours that are unaligned, in the future or over 7 days old', () => {
    expect(parseUsageReport({ hour: '2027-01-04T11:30:00Z', rows: [] }, now)).toEqual({ problem: 'hour' })
    expect(parseUsageReport({ hour: '2027-01-04T13:00:00Z', rows: [] }, now)).toEqual({ problem: 'hour' })
    expect(parseUsageReport({ hour: '2026-12-27T11:00:00Z', rows: [] }, now)).toEqual({ problem: 'hour' })
  })
})
