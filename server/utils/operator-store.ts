// Operator admin (hosted build plan C7): find a server, see its plan, usage and health, grant messages,
// suspend and resume it, and start an export or a deletion. Every action, looking included, writes an
// admin_audit row, in the same batch as the change it records. Nothing here reads moderation content:
// counts, states and times only.
import { and, desc, eq, gte, isNull, like, or, sql } from 'drizzle-orm'
import {
  adminAudit, entitlements, exports, lifecycleEvents, messagePacks, servers, serverHealth, subscriptions, usageHourly, usagePeriods, usageRuntimeCounts,
} from '../db/schema/control'
import type { BatchDatabase } from './config-store'
import { canMove, latestSubscription, moveServer } from './lifecycle'
import { currentPeriod } from './meter'

const DAY_MS = 24 * 60 * 60 * 1000
// Operator grants last as long as bought packs.
export const GRANT_DAYS = 365
export const MAX_GRANT_UNITS = 10_000_000

export interface OperatorAction {
  operatorId: string
  reason: string
  now: Date
}

export function audit(db: BatchDatabase, action: string, serverId: string | null, by: OperatorAction) {
  return db.insert(adminAudit).values({ operatorId: by.operatorId, action, serverId, reason: by.reason, at: by.now })
}

// By guild ID, or by a part of the cached name. At most 25 rows.
export async function findServers(db: BatchDatabase, query: string, by: OperatorAction) {
  const text = query.trim()
  const pattern = `%${text.replace(/[\\%_]/g, match => `\\${match}`)}%`
  const rows = await db.select({ id: servers.id, name: servers.name, state: servers.state, suspendedAt: servers.suspendedAt })
    .from(servers)
    .where(or(eq(servers.id, text), like(servers.name, sql`${pattern} ESCAPE '\\'`)))
    .orderBy(servers.name)
    .limit(25)
  await audit(db, 'search', null, by)
  return rows
}

// Everything an operator sees about one server. Null if there is no such server.
export async function serverOverview(db: BatchDatabase, guild: string, by: OperatorAction) {
  const [server] = await db.select().from(servers).where(eq(servers.id, guild))
  if (!server) return null
  const subscription = await latestSubscription(db, guild)
  const [entitlement] = await db.select().from(entitlements).where(eq(entitlements.serverId, guild))
  const period = await currentPeriod(db, guild, by.now)
  const [balance] = await db.select().from(usagePeriods)
    .where(and(eq(usagePeriods.serverId, guild), eq(usagePeriods.periodStart, period.start)))
  const packs = await db.select().from(messagePacks).where(eq(messagePacks.serverId, guild)).orderBy(desc(messagePacks.boughtAt))
  const usage = await db.select({
    source: usageHourly.source,
    gateUnits: sql<number>`sum(${usageHourly.gateUnits})`,
    fullUnits: sql<number>`sum(${usageHourly.fullUnits})`,
    editUnits: sql<number>`sum(${usageHourly.editUnits})`,
    triageCount: sql<number>`sum(${usageHourly.triageCount})`,
    screenedMessages: sql<number>`sum(${usageHourly.screenedMessages})`,
    triageChecks: sql<number>`sum(${usageHourly.triageChecks})`,
  }).from(usageHourly)
    .where(and(eq(usageHourly.serverId, guild), gte(usageHourly.hour, new Date(by.now.getTime() - 30 * DAY_MS))))
    .groupBy(usageHourly.source)
  // The runtime's own Workers AI counts over the same 30 days, to compare with the bot's (S7).
  const [runtimeCounts] = await db.select({
    hours: sql<number>`count(*)`,
    embedCalls: sql<number>`coalesce(sum(${usageRuntimeCounts.embedCalls}), 0)`,
    embeddedMessages: sql<number>`coalesce(sum(${usageRuntimeCounts.embeddedMessages}), 0)`,
    checks: sql<number>`coalesce(sum(${usageRuntimeCounts.checks}), 0)`,
    checkInputTokens: sql<number>`coalesce(sum(${usageRuntimeCounts.checkInputTokens}), 0)`,
    claudeCalls: sql<number>`coalesce(sum(${usageRuntimeCounts.claudeCalls}), 0)`,
    claudeInputTokens: sql<number>`coalesce(sum(${usageRuntimeCounts.claudeInputTokens}), 0)`,
    claudeOutputTokens: sql<number>`coalesce(sum(${usageRuntimeCounts.claudeOutputTokens}), 0)`,
  }).from(usageRuntimeCounts)
    .where(and(eq(usageRuntimeCounts.serverId, guild), gte(usageRuntimeCounts.hour, new Date(by.now.getTime() - 30 * DAY_MS))))
  const [health] = await db.select().from(serverHealth).where(eq(serverHealth.serverId, guild))
  const history = await db.select().from(lifecycleEvents).where(eq(lifecycleEvents.serverId, guild))
    .orderBy(desc(lifecycleEvents.at), desc(lifecycleEvents.id)).limit(20)
  const exportRows = await db.select({ id: exports.id, state: exports.state, requestedAt: exports.requestedAt, expiresAt: exports.expiresAt })
    .from(exports).where(eq(exports.serverId, guild)).orderBy(desc(exports.requestedAt)).limit(5)
  await audit(db, 'view', guild, by)
  return {
    server: {
      id: server.id,
      name: server.name,
      state: server.state,
      suspendedAt: server.suspendedAt,
      triageAllowed: server.triageAllowed,
      approximateMemberCount: server.approximateMemberCount,
      memberCountReadAt: server.memberCountReadAt,
      createdAt: server.createdAt,
    },
    plan: subscription && {
      key: subscription.plan.key,
      memberLimit: subscription.plan.memberLimit,
      monthlyUnits: subscription.plan.monthlyUnits,
      status: subscription.subscription.status,
      trialEndsAt: subscription.subscription.trialEndsAt,
      currentPeriodEnd: subscription.subscription.currentPeriodEnd,
      cancelAtPeriodEnd: subscription.subscription.cancelAtPeriodEnd,
    },
    entitlement: entitlement ?? null,
    period: { start: period.start, end: period.end, ended: period.ended, balance: balance ?? null },
    packs: packs.map(pack => ({ id: pack.id, unitsBought: pack.unitsBought, unitsLeft: pack.unitsLeft, boughtAt: pack.boughtAt, expiresAt: pack.expiresAt, granted: pack.stripePaymentId === null })),
    usageLast30Days: usage,
    runtimeCountsLast30Days: runtimeCounts ?? null,
    health: health ?? null,
    history,
    exports: exportRows,
  }
}

// Gives a server extra screened messages, as a pack that lasts as long as a bought one.
export async function grantMessages(db: BatchDatabase, guild: string, units: number, by: OperatorAction): Promise<number> {
  const [, inserted] = await db.batch([
    audit(db, `grant ${units}`, guild, by),
    db.insert(messagePacks).values({
      serverId: guild,
      unitsBought: units,
      unitsLeft: units,
      boughtAt: by.now,
      expiresAt: new Date(by.now.getTime() + GRANT_DAYS * DAY_MS),
      stripePaymentId: null,
    }).returning({ id: messagePacks.id }),
  ])
  return inserted[0]!.id
}

// Marks a server suspended or not. False if it already was (or wasn't): nothing is written.
export async function setSuspended(db: BatchDatabase, guild: string, suspended: boolean, by: OperatorAction): Promise<boolean> {
  const [changed] = await db.batch([
    db.update(servers).set({ suspendedAt: suspended ? by.now : null, updatedAt: by.now })
      .where(and(eq(servers.id, guild), suspended ? isNull(servers.suspendedAt) : sql`${servers.suspendedAt} IS NOT NULL`))
      .returning({ id: servers.id }),
    db.insert(adminAudit).select(db.select({
      id: sql`NULL`.as('id'),
      operatorId: sql`${by.operatorId}`.as('operator_id'),
      action: sql`${suspended ? 'suspend' : 'resume'}`.as('action'),
      serverId: servers.id,
      reason: sql`${by.reason}`.as('reason'),
      at: sql`${Math.floor(by.now.getTime() / 1000)}`.as('at'),
    }).from(servers).where(and(eq(servers.id, guild), sql`changes() > 0`))),
  ])
  return changed.length > 0
}

// Lets the owner turn learned triage on, or stops letting them. False if it already was (or wasn't): nothing
// is written. Stopping doesn't change the bot's config: a server already screening carries on until its
// owner or an admin turns screening off.
export async function setTriageAllowed(db: BatchDatabase, guild: string, allowed: boolean, by: OperatorAction): Promise<boolean> {
  const [changed] = await db.batch([
    db.update(servers).set({ triageAllowed: allowed, updatedAt: by.now })
      .where(and(eq(servers.id, guild), eq(servers.triageAllowed, !allowed)))
      .returning({ id: servers.id }),
    db.insert(adminAudit).select(db.select({
      id: sql`NULL`.as('id'),
      operatorId: sql`${by.operatorId}`.as('operator_id'),
      action: sql`${allowed ? 'triage allow' : 'triage disallow'}`.as('action'),
      serverId: servers.id,
      reason: sql`${by.reason}`.as('reason'),
      at: sql`${Math.floor(by.now.getTime() / 1000)}`.as('at'),
    }).from(servers).where(and(eq(servers.id, guild), sql`changes() > 0`))),
  ])
  return changed.length > 0
}

// Queues an export for the runtime to build (R11). Null if one is already queued or running.
export async function queueExport(db: BatchDatabase, guild: string, by: OperatorAction): Promise<number | null> {
  const [open] = await db.select({ id: exports.id }).from(exports)
    .where(and(eq(exports.serverId, guild), or(eq(exports.state, 'queued'), eq(exports.state, 'running'))))
  if (open) return null
  const [, inserted] = await db.batch([
    audit(db, 'export', guild, by),
    db.insert(exports).values({ serverId: guild, requestedBy: null, state: 'queued', requestedAt: by.now }).returning({ id: exports.id }),
  ])
  return inserted[0]!.id
}

export type DeletionAnswer = 'started' | 'cancel_first' | 'paid_time_left' | 'already'

// The end of the time a server has paid for: its latest subscription's period end. Null without one.
export async function paidUntil(db: BatchDatabase, guild: string): Promise<Date | null> {
  const [row] = await db.select({ end: subscriptions.currentPeriodEnd }).from(subscriptions)
    .where(eq(subscriptions.serverId, guild))
    .orderBy(desc(subscriptions.updatedAt), desc(subscriptions.id))
    .limit(1)
  return row?.end ?? null
}

// Whether the lifecycle keeps a server's bot stopped, whatever an operator does: once deletion has started,
// and once a cancelled server's paid time has run out. Lifting an operator's suspension then only clears
// the flag.
export async function lifecycleStops(db: BatchDatabase, guild: string, state: string, now: Date): Promise<boolean> {
  if (state === 'pending_deletion' || state === 'deleted') return true
  if (state !== 'cancelled') return false
  const end = await paidUntil(db, guild)
  return end === null || end.getTime() <= now.getTime()
}

// Starts the 30 days before deletion. Only for a server with nothing to pay for: a cancelled one whose
// paid time has run out, or one that never got a plan. Anything paid must be cancelled in Stripe first, so nobody is billed for a server
// being deleted.
export async function requestDeletion(db: BatchDatabase, guild: string, by: OperatorAction): Promise<DeletionAnswer> {
  const [server] = await db.select({ state: servers.state }).from(servers).where(eq(servers.id, guild))
  if (!server || server.state === 'pending_deletion' || server.state === 'deleted') return 'already'
  if (!canMove(server.state, 'pending_deletion')) return 'cancel_first'
  // A server is marked cancelled as soon as it is set to cancel at the period's end, so the owner may
  // still have paid time left. Deletion waits until it has run out.
  if (server.state === 'cancelled') {
    const end = await paidUntil(db, guild)
    if (end && end.getTime() > by.now.getTime()) return 'paid_time_left'
  }
  // The lifecycle event records the operator and reason too, so the audit row following separately is
  // belt and braces rather than the only record.
  const moved = await moveServer(db, guild, server.state, 'pending_deletion', by.reason, { type: 'operator', id: by.operatorId }, by.now)
  if (!moved) return 'already'
  await audit(db, 'delete', guild, by)
  return 'started'
}
