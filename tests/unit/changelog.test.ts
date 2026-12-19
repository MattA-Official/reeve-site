import { describe, expect, it } from 'vitest'
import releaseLog from '../../content/en-GB/changelog/releases.json'
import type { Release } from '../../app/utils/changelog'
import { CHANGE_KINDS, filterReleases, kindsIn } from '../../app/utils/changelog'

const sample: Release[] = [
  { version: '0.9', date: '2026-11-01', changes: [{ kind: 'new', text: 'A' }, { kind: 'fixed', text: 'B' }] },
  { version: '0.6', date: '2026-10-08', changes: [{ kind: 'new', text: 'C' }] },
]

describe('changelog', () => {
  it('offers only the kinds the releases hold, in order', () => {
    expect(kindsIn(sample)).toEqual(['new', 'fixed'])
  })

  it('keeps only the chosen kind and drops releases left empty', () => {
    expect(filterReleases(sample, null)).toBe(sample)
    expect(filterReleases(sample, 'fixed')).toEqual([{ version: '0.9', date: '2026-11-01', changes: [{ kind: 'fixed', text: 'B' }] }])
  })

  it('lists real releases, newest first, with known kinds and no placeholders', () => {
    const releases = releaseLog.releases as Release[]
    expect(releases.length).toBeGreaterThan(0)
    const dates = releases.map(release => release.date)
    expect([...dates].sort().reverse()).toEqual(dates)
    for (const release of releases) {
      expect(release.version).toMatch(/^\d+\.\d+$/)
      expect(release.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(Number.isNaN(Date.parse(release.date))).toBe(false)
      expect(release.changes.length).toBeGreaterThan(0)
      for (const change of release.changes) {
        expect(CHANGE_KINDS).toContain(change.kind)
        expect(change.text).not.toMatch(/\[|\]|!/)
      }
    }
  })
})
