// Operator health (O1): which servers' bots look unwell, from the reports the runtime posts to
// /api/internal/servers/[guild]/health, and the alerts that tell operators when a problem starts and clears.
// Counts, states and times only: nothing here reads moderation content.
import { and, eq, inArray, isNull, isNotNull, or } from 'drizzle-orm'
import { adminAudit, configVersions, healthAlerts, servers, serverHealth, type HealthProblem } from '../db/schema/control'
import type { BatchDatabase } from './config-store'
import { lifecycleStops, type OperatorAction } from './operator-store'

const MINUTE_MS = 60 * 1000
// No report for this long counts as the bot having gone quiet. The runtime reports hourly (warden #287), so
// an hour plus 15 minutes' slack.
export const SILENT_MS = 75 * MINUTE_MS
// Backups run nightly, so a day plus two hours' slack.
export const BACKUP_STALE_MS = 26 * 60 * MINUTE_MS
// A saved config takes a moment to reach the bot. Only a report measured this long after the save counts,
// since reports are hourly and the last one may predate the save.
export const CONFIG_GRACE_MS = 10 * MINUTE_MS
// Notices older than this are not sent late, for example once the webhook is first set.
export const NOTICE_MAX_AGE_MS = 24 * 60 * MINUTE_MS

// States in which the bot should be running, unless an operator suspended it.
const RUNNING_STATES = ['onboarding', 'trial', 'active', 'grace', 'limited', 'past_due', 'cancelled'] as const

export interface HealthRow {
  id: string
  name: string
  state: string
  suspended: boolean
  createdAt: Date
  // False for a server whose bot is meant to be stopped: suspended, or cancelled with no paid time left.
  watched: boolean
  health: {
    gatewayConnected: boolean
    configVersion: number | null
    configLoadedAt: Date | null
    lastBackupAt: Date | null
    backupsReported: boolean
    measuredAt: Date
    receivedAt: Date
  } | null
  live: { version: number, savedAt: Date } | null
}

export interface OpenProblem {
  problem: HealthProblem
  since: Date
}

// Every server the bot could be running for, with its last report and live config version.
export async function healthRows(db: BatchDatabase, now: Date): Promise<HealthRow[]> {
  const rows = await db.select({
    id: servers.id,
    name: servers.name,
    state: servers.state,
    suspendedAt: servers.suspendedAt,
    createdAt: servers.createdAt,
    health: serverHealth,
  }).from(servers)
    .leftJoin(serverHealth, eq(serverHealth.serverId, servers.id))
    .where(inArray(servers.state, [...RUNNING_STATES]))
    .orderBy(servers.name)
  const live = await db.select({ serverId: configVersions.serverId, version: configVersions.version, savedAt: configVersions.savedAt })
    .from(configVersions).where(eq(configVersions.live, true))
  const liveBy = new Map(live.map(row => [row.serverId, { version: row.version, savedAt: row.savedAt }]))
  const result: HealthRow[] = []
  for (const row of rows) {
    const suspended = row.suspendedAt !== null
    const watched = !suspended && !(row.state === 'cancelled' && await lifecycleStops(db, row.id, row.state, now))
    const health = row.health
    result.push({
      id: row.id,
      name: row.name,
      state: row.state,
      suspended,
      createdAt: row.createdAt,
      watched,
      health: health
        ? {
            gatewayConnected: health.gatewayConnected,
            configVersion: health.configVersion,
            configLoadedAt: health.configLoadedAt,
            lastBackupAt: health.lastBackupAt,
            backupsReported: health.backupsReported,
            measuredAt: health.measuredAt,
            receivedAt: health.receivedAt,
          }
        : null,
      live: liveBy.get(row.id) ?? null,
    })
  }
  return result
}

const olderThan = (time: Date, ms: number, now: Date) => now.getTime() - time.getTime() > ms

// What is wrong with one server now. Nothing for a server whose bot is meant to be stopped.
export function problemsOf(row: HealthRow, now: Date): HealthProblem[] {
  if (!row.watched) return []
  const health = row.health
  const silent = health ? olderThan(health.receivedAt, SILENT_MS, now) : olderThan(row.createdAt, SILENT_MS, now)
  const problems: HealthProblem[] = []
  if (silent) problems.push('silent')
  if (health && !silent) {
    if (!health.gatewayConnected) problems.push('gateway')
    if (row.live && health.configVersion !== row.live.version
      && health.measuredAt.getTime() - row.live.savedAt.getTime() > CONFIG_GRACE_MS) problems.push('config')
  }
  if (health?.backupsReported && olderThan(health.lastBackupAt ?? row.createdAt, BACKUP_STALE_MS, now)) problems.push('backup')
  return problems
}

// Problems still open, by server.
export async function openProblems(db: BatchDatabase): Promise<Map<string, OpenProblem[]>> {
  const rows = await db.select({ serverId: healthAlerts.serverId, problem: healthAlerts.problem, since: healthAlerts.startedAt })
    .from(healthAlerts).where(isNull(healthAlerts.clearedAt))
  const byServer = new Map<string, OpenProblem[]>()
  for (const row of rows) byServer.set(row.serverId, [...(byServer.get(row.serverId) ?? []), { problem: row.problem, since: row.since }])
  return byServer
}

export interface Notice {
  alertIds: number[]
  // `start` and `clear`; `brief` for a problem that started and cleared before anyone was told.
  kind: 'start' | 'clear' | 'brief'
  serverId: string
  name: string
  problem: HealthProblem
  startedAt: Date
  clearedAt: Date | null
}

export interface CheckOutcome {
  watched: number
  started: number
  cleared: number
  notices: Notice[]
}

// Opens an alert for each new problem and clears each that has gone, in one batch. Returns the notices
// operators haven't been sent yet, oldest first.
export async function runHealthCheck(db: BatchDatabase, now: Date): Promise<CheckOutcome> {
  const rows = await healthRows(db, now)
  const open = await db.select().from(healthAlerts).where(isNull(healthAlerts.clearedAt))
  const current = new Map(rows.map(row => [row.id, new Set(problemsOf(row, now))]))

  const writes = []
  let cleared = 0
  for (const alert of open) {
    if (current.get(alert.serverId)?.has(alert.problem)) continue
    writes.push(db.update(healthAlerts).set({ clearedAt: now }).where(eq(healthAlerts.id, alert.id)))
    cleared++
  }
  let started = 0
  for (const [serverId, problems] of current) {
    for (const problem of problems) {
      if (open.some(alert => alert.serverId === serverId && alert.problem === problem)) continue
      writes.push(db.insert(healthAlerts).values({ serverId, problem, startedAt: now }).onConflictDoNothing())
      started++
    }
  }
  const [first, ...rest] = writes
  if (first) await db.batch([first, ...rest])

  return { watched: rows.filter(row => row.watched).length, started, cleared, notices: await pendingNotices(db, now) }
}

// Alerts not yet sent: started and unsent, or cleared and the clear unsent. Only from the last day.
export async function pendingNotices(db: BatchDatabase, now: Date): Promise<Notice[]> {
  const since = new Date(now.getTime() - NOTICE_MAX_AGE_MS)
  const rows = await db.select({ alert: healthAlerts, name: servers.name }).from(healthAlerts)
    .innerJoin(servers, eq(servers.id, healthAlerts.serverId))
    .where(or(
      isNull(healthAlerts.startSentAt),
      and(isNotNull(healthAlerts.clearedAt), isNull(healthAlerts.clearSentAt)),
    ))
    .orderBy(healthAlerts.startedAt, healthAlerts.id)
  const notices: Notice[] = []
  for (const { alert, name } of rows) {
    const at = alert.clearedAt ?? alert.startedAt
    if (at.getTime() < since.getTime()) continue
    const kind = alert.startSentAt === null ? (alert.clearedAt ? 'brief' : 'start') : 'clear'
    notices.push({ alertIds: [alert.id], kind, serverId: alert.serverId, name, problem: alert.problem, startedAt: alert.startedAt, clearedAt: alert.clearedAt })
  }
  return notices
}

// Records that these notices reached the operators.
export async function markSent(db: BatchDatabase, notices: Notice[], now: Date): Promise<void> {
  const sent = (kind: Notice['kind']) => kind === 'start'
    ? { startSentAt: now }
    : kind === 'clear' ? { clearSentAt: now } : { startSentAt: now, clearSentAt: now }
  const writes = notices.flatMap(notice => notice.alertIds.map(id => db.update(healthAlerts).set(sent(notice.kind)).where(eq(healthAlerts.id, id))))
  const [first, ...rest] = writes
  if (first) await db.batch([first, ...rest])
}

// The operator health page: every server the bot could run for, its last report and open problems.
// Looking is logged like any other operator action.
export async function operatorHealth(db: BatchDatabase, by: OperatorAction) {
  await db.insert(adminAudit).values({ operatorId: by.operatorId, action: 'health', serverId: null, reason: by.reason, at: by.now })
  const rows = await healthRows(db, by.now)
  const open = await openProblems(db)
  // Few servers are allowed, so this asks for those rather than binding every row's ID.
  const triage = new Set((await db.select({ id: servers.id }).from(servers).where(eq(servers.triageAllowed, true))).map(row => row.id))
  return rows.map(row => ({
    id: row.id,
    name: row.name,
    state: row.state,
    suspended: row.suspended,
    watched: row.watched,
    health: row.health,
    liveVersion: row.live?.version ?? null,
    // Recorded by the last check; `now` is what this look sees, which the next check will record.
    problems: open.get(row.id) ?? [],
    now: problemsOf(row, by.now),
    // Whether the owner may turn learned triage on (Warden ADR 0040).
    triageAllowed: triage.has(row.id),
  }))
}
