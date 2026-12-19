import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { eq as sqlEq } from 'drizzle-orm'
import { adminAudit, configVersions, healthAlerts, servers, serverHealth } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import { recordHealth } from '../../server/utils/config-store'
import { healthRows, markSent, operatorHealth, pendingNotices, problemsOf, runHealthCheck } from '../../server/utils/health-check'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const created = new Date('2027-01-01T12:00:00Z')
const now = new Date('2027-01-04T12:00:00Z')
const minutes = (n: number) => new Date(now.getTime() - n * 60_000)
const later = (n: number) => new Date(now.getTime() + n * 60_000)
const guild = '123456789012345678'
const other = '223456789012345678'

let db: BatchDatabase

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await db.insert(servers).values([
    { id: guild, name: 'The Reading Room', state: 'active', createdAt: created, updatedAt: created },
    { id: other, name: 'Quiet Corner', state: 'trial', createdAt: created, updatedAt: created },
  ])
})

const report = (at: Date, extra: Partial<Parameters<typeof recordHealth>[2]> = {}) =>
  ({ gatewayConnected: true, lastBatchAt: null, lastReviewAt: null, configVersion: null, measuredAt: at, ...extra })

async function healthy(id: string, at = minutes(1)) {
  await recordHealth(db, id, report(at, { lastBackupAt: minutes(60), backupsReported: true }), at)
}

const problems = async () => Object.fromEntries((await healthRows(db, now)).map(row => [row.id, problemsOf(row, now)]))

describe('finding problems', () => {
  it('sees nothing wrong with a bot that reports, is connected and backed up', async () => {
    await healthy(guild)
    await healthy(other)
    expect(await problems()).toEqual({ [guild]: [], [other]: [] })
  })

  it('counts a bot that never reported, or stopped reporting, as silent', async () => {
    await healthy(guild, minutes(80))
    expect(await problems()).toEqual({ [guild]: ['silent'], [other]: ['silent'] })
  })

  it('gives a new server time to report, and an hourly report time to arrive', async () => {
    await healthy(other, minutes(70))
    await db.update(servers).set({ createdAt: minutes(5) }).where(eqId(guild))
    expect(await problems()).toEqual({ [guild]: [], [other]: [] })
  })

  it('ignores a report from before a recent save', async () => {
    await recordHealth(db, guild, report(minutes(50), { configVersion: 1 }), minutes(50))
    await healthy(other)
    await db.insert(configVersions).values({ serverId: guild, version: 2, hash: 'b', savedFrom: 'website', savedAt: minutes(45), validation: 'valid', live: true })
    expect((await problems())[guild]).toEqual([])
  })

  it('sees a lost Discord connection, and a bot behind its live config once the grace has passed', async () => {
    await recordHealth(db, guild, report(minutes(1), { gatewayConnected: false, configVersion: 1 }), minutes(1))
    await healthy(other)
    await db.insert(configVersions).values([
      { serverId: guild, version: 2, hash: 'b', savedFrom: 'website', savedAt: minutes(30), validation: 'valid', live: true },
      { serverId: other, version: 1, hash: 'a', savedFrom: 'website', savedAt: minutes(2), validation: 'valid', live: true },
    ])
    expect(await problems()).toEqual({ [guild]: ['gateway', 'config'], [other]: [] })
  })

  it('checks backups only once the runtime reports them', async () => {
    await recordHealth(db, guild, report(minutes(1)), minutes(1))
    await recordHealth(db, other, report(minutes(1), { lastBackupAt: null, backupsReported: true }), minutes(1))
    expect(await problems()).toEqual({ [guild]: [], [other]: ['backup'] })
    await recordHealth(db, other, report(minutes(1), { lastBackupAt: minutes(27 * 60), backupsReported: true }), minutes(1))
    expect((await problems())[other]).toEqual(['backup'])
  })

  it('leaves out suspended servers and those with no paid time left', async () => {
    await db.update(servers).set({ suspendedAt: created }).where(eqId(guild))
    await db.update(servers).set({ state: 'cancelled' }).where(eqId(other))
    expect(await problems()).toEqual({ [guild]: [], [other]: [] })
    await db.update(servers).set({ state: 'deleted' }).where(eqId(other))
    expect(Object.keys(await problems())).toEqual([guild])
  })
})

describe('alerting', () => {
  it('opens one alert per problem, tells once, and tells again when it clears', async () => {
    await healthy(other)
    const first = await runHealthCheck(db, now)
    expect(first).toMatchObject({ watched: 2, started: 1, cleared: 0 })
    expect(first.notices.map(n => [n.serverId, n.kind, n.problem])).toEqual([[guild, 'start', 'silent']])
    await markSent(db, first.notices, now)

    // Still silent: nothing new.
    const second = await runHealthCheck(db, later(5))
    expect(second).toMatchObject({ started: 0, cleared: 0, notices: [] })

    await recordHealth(db, guild, report(later(9), { lastBackupAt: minutes(60), backupsReported: true }), later(9))
    await recordHealth(db, other, report(later(9), { lastBackupAt: minutes(60), backupsReported: true }), later(9))
    const third = await runHealthCheck(db, later(10))
    expect(third).toMatchObject({ started: 0, cleared: 1 })
    expect(third.notices.map(n => n.kind)).toEqual(['clear'])
    await markSent(db, third.notices, later(10))
    expect(await pendingNotices(db, later(10))).toEqual([])
    expect((await db.select().from(healthAlerts))[0]).toMatchObject({ clearedAt: later(10), startSentAt: now, clearSentAt: later(10) })
  })

  it('opens one alert per problem even when two checks run at once', async () => {
    await healthy(other)
    await Promise.all([runHealthCheck(db, now), runHealthCheck(db, now)])
    expect((await db.select().from(healthAlerts)).filter(row => row.clearedAt === null)).toHaveLength(1)
    expect(await pendingNotices(db, now)).toHaveLength(1)
  })

  it('sends one line for a problem that cleared before anyone was told', async () => {
    await healthy(other)
    await runHealthCheck(db, now)
    await healthy(guild, later(4))
    const outcome = await runHealthCheck(db, later(5))
    expect(outcome.notices.map(n => n.kind)).toEqual(['brief'])
    await markSent(db, outcome.notices, later(5))
    expect(await pendingNotices(db, later(5))).toEqual([])
  })

  it('keeps unsent notices for a day, then stops offering them', async () => {
    await healthy(other)
    await runHealthCheck(db, now)
    expect(await pendingNotices(db, later(23 * 60))).toHaveLength(1)
    expect(await pendingNotices(db, later(25 * 60))).toEqual([])
  })
})

describe('the operator view', () => {
  it('is logged, and lists reports and open problems without content', async () => {
    await healthy(other)
    await runHealthCheck(db, now)
    const rows = await operatorHealth(db, { operatorId: '323456789012345678', reason: 'view health', now })
    expect(rows.map(row => [row.name, row.problems.map(p => p.problem), row.now])).toEqual([
      ['Quiet Corner', [], []],
      ['The Reading Room', ['silent'], ['silent']],
    ])
    expect(Object.keys(rows[0]!.health!).sort()).toEqual(['backupsReported', 'configLoadedAt', 'configVersion', 'gatewayConnected', 'lastBackupAt', 'measuredAt', 'receivedAt'])
    expect((await db.select().from(adminAudit)).map(row => [row.action, row.serverId])).toEqual([['health', null]])
  })

  it('says which servers may turn learned triage on', async () => {
    await db.update(servers).set({ triageAllowed: true }).where(eqId(other))
    const rows = await operatorHealth(db, { operatorId: '323456789012345678', reason: 'view health', now })
    expect(rows.map(row => [row.id, row.triageAllowed])).toEqual([[other, true], [guild, false]])
  })
})

describe('reports', () => {
  it('stores the backup and config load times', async () => {
    await recordHealth(db, guild, report(now, { configLoadedAt: minutes(3), lastBackupAt: minutes(60), backupsReported: true }), now)
    expect((await db.select().from(serverHealth))[0]).toMatchObject({ configLoadedAt: minutes(3), lastBackupAt: minutes(60), backupsReported: true })
  })
})

function eqId(id: string) {
  return sqlEq(servers.id, id)
}
