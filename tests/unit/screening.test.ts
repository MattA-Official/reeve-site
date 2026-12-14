import { describe, expect, it } from 'vitest'
import { everyDay, ledgerCsv, nearLimit, spanFrom, spanRange } from '../../server/utils/screening'

const now = new Date('2026-12-14T21:00:00Z')

describe('the span', () => {
  it('takes 1, 7 or 31 days only', () => {
    expect(spanFrom('7')).toBe(7)
    expect(spanFrom('31')).toBe(31)
    expect(spanFrom('30')).toBeNull()
    expect(spanFrom(['7'])).toBeNull()
    expect(spanFrom('7.0')).toBeNull()
  })

  it('counts today as the last day', () => {
    expect(spanRange(1, now)).toEqual({ from: '2026-12-14', to: '2026-12-14' })
    expect(spanRange(31, now)).toEqual({ from: '2026-11-14', to: '2026-12-14' })
  })
})

describe('days', () => {
  it('lists every day newest first, with missing days as off', () => {
    const shadow = { day: '2026-12-13', mode: 'shadow' as const, messages: 10, escalated: 2, checked: 2, failed: 0, flagged: 1, safeguarding: 0 }
    const rows = everyDay([shadow], '2026-12-12', '2026-12-14')
    expect(rows.map(row => [row.day, row.mode])).toEqual([['2026-12-14', 'off'], ['2026-12-13', 'shadow'], ['2026-12-12', 'off']])
    expect(rows[1]).toEqual(shadow)
  })
})

describe('the allowance card', () => {
  it('shows from 80% used', () => {
    expect(nearLimit({ total: 250_000, left: 50_001 })).toBeNull()
    expect(nearLimit({ total: 250_000, left: 50_000 })).toEqual({ used: 200_000, total: 250_000 })
    expect(nearLimit(undefined)).toBeNull()
  })
})

describe('the CSV', () => {
  it('has a header row and one line per row', () => {
    expect(ledgerCsv([{ at: '2026-12-14T21:04:00.000Z', source: 'allowance', screened: 212, checks: 19, leaseId: 'a91f3c' }, { at: '2026-12-14T21:03:00.000Z', source: 'byok', screened: 3, checks: 0, leaseId: null }]))
      .toBe('minute_utc,paid_from,screened,checks,lease\r\n2026-12-14T21:04:00.000Z,allowance,212,19,a91f3c\r\n2026-12-14T21:03:00.000Z,byok,3,0,\r\n')
  })

  it('quotes anything unexpected', () => {
    expect(ledgerCsv([{ at: '=1+1', source: 'pack', screened: 1, checks: 0, leaseId: 'a,"b' }]).split('\r\n')[1]).toBe('"=1+1",pack,1,0,"a,""b"')
  })
})
