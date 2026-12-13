import { describe, expect, it } from 'vitest'
import log from '../../content/en-GB/status/status.json'
import type { Incident, StatusLog } from '../../app/utils/status'
import { allWorking, durationOf, pausedDays, recentIncidents, STATUS_COMPONENTS, STATUS_DAYS, summaryFor } from '../../app/utils/status'

const base: StatusLog = {
  updatedAt: '2027-03-01T12:00:00Z',
  components: { discord: 'working', screening: 'working', review: 'working', website: 'working', payments: 'working' },
  incidents: [],
}
const incident = (start: string, end: string | null, components: Incident['components']): Incident =>
  ({ id: start, start, end, components, title: 'Message screening paused', outcome: end ? 'resolved' : null, body: '' })

describe('the status log', () => {
  it('names every component and a valid state', () => {
    const file = log as unknown as StatusLog
    expect(Object.keys(file.components).sort()).toEqual([...STATUS_COMPONENTS].sort())
    expect(Number.isNaN(Date.parse(file.updatedAt))).toBe(false)
    for (const item of file.incidents) {
      expect(Number.isNaN(Date.parse(item.start))).toBe(false)
      for (const component of item.components) expect(STATUS_COMPONENTS).toContain(component)
      // Bump updatedAt with every change, or the page shows an incident newer than its own date.
      expect(Date.parse(file.updatedAt)).toBeGreaterThanOrEqual(Date.parse(item.end ?? item.start))
    }
  })
})

describe('status sums', () => {
  it('shows 60 working days and no interruptions when nothing happened', () => {
    expect(pausedDays(base, 'screening')).toEqual(Array(STATUS_DAYS).fill(false))
    expect(summaryFor(base, 'screening')).toEqual({ kind: 'none' })
  })

  it('marks the days an incident covered, for the components it names only', () => {
    const log = { ...base, incidents: [incident('2027-02-27T23:30:00Z', '2027-02-28T00:30:00Z', ['screening'])] }
    const days = pausedDays(log, 'screening')
    expect(days.slice(-4)).toEqual([false, true, true, false])
    expect(days.filter(Boolean)).toHaveLength(2)
    expect(pausedDays(log, 'discord').some(Boolean)).toBe(false)
    expect(summaryFor(log, 'screening')).toEqual({ kind: 'once', duration: { unit: 'minutes', n: 60 } })
  })

  it('counts an ongoing incident to the update time, and drops ones older than 60 days', () => {
    const log = { ...base, incidents: [
      incident('2027-03-01T09:00:00Z', null, ['review']),
      incident('2026-12-01T09:00:00Z', '2026-12-01T10:00:00Z', ['review']),
    ] }
    expect(recentIncidents(log).map(item => item.start)).toEqual(['2027-03-01T09:00:00Z'])
    expect(pausedDays(log, 'review').at(-1)).toBe(true)
    expect(durationOf(log.incidents[0]!, Date.parse(log.updatedAt))).toEqual({ unit: 'hours', n: 3 })
  })

  it('counts several pauses', () => {
    const log = { ...base, incidents: [
      incident('2027-02-01T09:00:00Z', '2027-02-01T10:00:00Z', ['website']),
      incident('2027-02-10T09:00:00Z', '2027-02-13T10:00:00Z', ['website']),
    ] }
    expect(summaryFor(log, 'website')).toEqual({ kind: 'many', count: 2 })
    expect(durationOf(log.incidents[1]!, 0)).toEqual({ unit: 'days', n: 3 })
  })

  it('says all systems are working only when every shown component is', () => {
    const log = { ...base, components: { ...base.components, payments: 'paused' as const } }
    expect(allWorking(log, ['discord', 'screening', 'review', 'website'])).toBe(true)
    expect(allWorking(log, STATUS_COMPONENTS)).toBe(false)
  })
})
