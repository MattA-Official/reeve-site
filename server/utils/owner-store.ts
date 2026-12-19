// What the owner dashboard shows (hosted build plan D1): the servers a person manages, and one server's
// plan, this period's screened messages and its health. Counts, states and times only, never moderation
// content.
import { and, desc, eq, gt, gte, inArray, lt, sql } from 'drizzle-orm'
import { entitlements, messagePacks, plans, serverHealth, serverManagers, servers, subscriptions, usageHourly, usagePeriods } from '../db/schema/control'
import type { BatchDatabase } from './config-store'
import { latestSubscription } from './lifecycle'
import { currentPeriod } from './meter'

// The servers the person was last seen to manage, from the cache written at sign-in. Only for listing
// names: anything about one server asks Discord again (requireManager).
export async function managedServers(db: BatchDatabase, accountId: string) {
  const rows = await db.select({ id: servers.id, name: servers.name, state: servers.state, approximateMemberCount: servers.approximateMemberCount })
    .from(serverManagers)
    .innerJoin(servers, eq(servers.id, serverManagers.serverId))
    .where(and(eq(serverManagers.accountId, accountId), sql`${servers.state} <> 'deleted'`))
    .orderBy(servers.name)
  if (!rows.length) return []
  // The plan of each server's latest subscription.
  const subs = await db.select({ serverId: subscriptions.serverId, key: plans.key, updatedAt: subscriptions.updatedAt, id: subscriptions.id })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .where(inArray(subscriptions.serverId, rows.map(row => row.id)))
    .orderBy(desc(subscriptions.updatedAt), desc(subscriptions.id))
  const planOf = new Map<string, string>()
  for (const sub of subs) if (!planOf.has(sub.serverId)) planOf.set(sub.serverId, sub.key)
  return rows.map(row => ({ ...row, plan: planOf.get(row.id) ?? null }))
}

export async function ownerOverview(db: BatchDatabase, guild: string, now: Date) {
  const [server] = await db.select().from(servers).where(eq(servers.id, guild))
  if (!server) return null
  const subscription = await latestSubscription(db, guild)
  const [entitlement] = await db.select().from(entitlements).where(eq(entitlements.serverId, guild))
  const period = await currentPeriod(db, guild, now)
  const [balance] = await db.select().from(usagePeriods)
    .where(and(eq(usagePeriods.serverId, guild), eq(usagePeriods.periodStart, period.start)))
  const [used] = await db.select({
    screened: sql<number>`coalesce(sum(${usageHourly.screenedMessages}), 0)`,
    checks: sql<number>`coalesce(sum(${usageHourly.triageChecks}), 0)`,
  }).from(usageHourly)
    .where(and(eq(usageHourly.serverId, guild), gte(usageHourly.hour, period.start), lt(usageHourly.hour, period.end)))
  const [packs] = await db.select({ left: sql<number>`coalesce(sum(${messagePacks.unitsLeft}), 0)` })
    .from(messagePacks)
    .where(and(eq(messagePacks.serverId, guild), gt(messagePacks.expiresAt, now)))
  const [health] = await db.select().from(serverHealth).where(eq(serverHealth.serverId, guild))
  return {
    server: { id: server.id, name: server.name, state: server.state, approximateMemberCount: server.approximateMemberCount },
    plan: subscription && {
      key: subscription.plan.key,
      memberLimit: subscription.plan.memberLimit,
      monthlyPricePence: subscription.plan.monthlyPricePence,
      status: subscription.subscription.status,
      trialEndsAt: subscription.subscription.trialEndsAt,
      currentPeriodEnd: subscription.subscription.currentPeriodEnd,
      cancelAtPeriodEnd: subscription.subscription.cancelAtPeriodEnd,
    },
    graceEndsAt: entitlement?.graceEndsAt ?? null,
    limitedFrom: entitlement?.limitedFrom ?? null,
    period: {
      start: period.start,
      end: period.end,
      allowance: balance?.allowance ?? entitlement?.monthlyAllowance ?? 0,
      allowanceUsed: balance?.allowanceUsed ?? 0,
      // What learned triage did this period: messages screened, and how many of them had the closer check.
      screening: { screened: Number(used?.screened ?? 0), checks: Number(used?.checks ?? 0) },
    },
    packsLeft: Number(packs?.left ?? 0),
    health: health
      ? { gatewayConnected: health.gatewayConnected, lastBatchAt: health.lastBatchAt, lastReviewAt: health.lastReviewAt, measuredAt: health.measuredAt }
      : null,
  }
}

export type OwnerOverview = NonNullable<Awaited<ReturnType<typeof ownerOverview>>>
