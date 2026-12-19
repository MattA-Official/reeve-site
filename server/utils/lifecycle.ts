// Server lifecycle and entitlements (hosted build plan C6; hosted-plan.md, "Server lifecycle"). Turns a
// server's subscription, member count and grace into its state and what the bot obeys. Kept apart from
// the tasks and routes so tests can run it against an in-memory SQLite database.
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { entitlements, exports, lifecycleEvents, plans, servers, subscriptions } from '../db/schema/control'
import type { ServerState } from '../db/schema/control'
import type { BatchDatabase } from './config-store'
import type { MeterSettings } from './meter'
import { currentPeriod, syncPeriod } from './meter'
import type { PlanRow } from './plans'
import { nextPlanUp, plansOnSale } from './plans'

export const GRACE_DAYS = 30
export const DELETION_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

export type Actor = { type: 'owner' | 'operator', id: string } | { type: 'stripe' | 'system' }

// Every move the lifecycle allows. Onboarding is a server that has added Reeve but has no plan yet.
const MOVES: Record<ServerState, readonly ServerState[]> = {
  onboarding: ['trial', 'active', 'pending_deletion'],
  trial: ['active', 'past_due', 'cancelled'],
  active: ['grace', 'past_due', 'cancelled'],
  grace: ['active', 'limited', 'past_due', 'cancelled'],
  limited: ['active', 'past_due', 'cancelled'],
  // Back to whichever state it was in before the payment failed.
  past_due: ['active', 'grace', 'limited', 'cancelled'],
  // Back to trial or active when a cancellation is taken back before the period ends.
  cancelled: ['active', 'trial', 'pending_deletion'],
  pending_deletion: ['active', 'trial', 'deleted'],
  deleted: [],
}

export function canMove(from: ServerState, to: ServerState): boolean {
  return MOVES[from].includes(to)
}

export class LifecycleError extends Error {
  constructor(readonly from: ServerState, readonly to: ServerState) {
    super(`A server cannot move from ${from} to ${to}`)
  }
}

// Moves a server from one state to another and records why, in one batch. False if the server was no
// longer in `from` (something else moved it first): nothing is written.
export async function moveServer(db: BatchDatabase, guild: string, from: ServerState, to: ServerState, reason: string, actor: Actor, now: Date): Promise<boolean> {
  if (!canMove(from, to)) throw new LifecycleError(from, to)
  const actorId = 'id' in actor ? actor.id : null
  const [moved] = await db.batch([
    db.update(servers).set({ state: to, updatedAt: now }).where(and(eq(servers.id, guild), eq(servers.state, from))).returning({ id: servers.id }),
    // Recorded only if the update above changed a row: changes() reads the statement just before, in the
    // same batch on the same connection.
    db.insert(lifecycleEvents).select(db.select({
      id: sql`NULL`.as('id'),
      serverId: servers.id,
      fromState: sql`${from}`.as('from_state'),
      toState: sql`${to}`.as('to_state'),
      reason: sql`${reason}`.as('reason'),
      actorType: sql`${actor.type}`.as('actor_type'),
      actorId: sql`${actorId}`.as('actor_id'),
      at: sql`${Math.floor(now.getTime() / 1000)}`.as('at'),
    }).from(servers).where(and(eq(servers.id, guild), sql`changes() > 0`))),
  ])
  return moved.length > 0
}

// When the server last entered its current state.
export async function enteredAt(db: BatchDatabase, guild: string, state: ServerState): Promise<Date | null> {
  const [row] = await db.select({ at: lifecycleEvents.at }).from(lifecycleEvents)
    .where(and(eq(lifecycleEvents.serverId, guild), eq(lifecycleEvents.toState, state)))
    .orderBy(desc(lifecycleEvents.at), desc(lifecycleEvents.id))
    .limit(1)
  return row?.at ?? null
}

// When the server's current spell of grace began: its last move into grace from active. A return to grace
// after a failed payment doesn't start a fresh 30 days.
export async function graceStartedAt(db: BatchDatabase, guild: string): Promise<Date | null> {
  const [row] = await db.select({ at: lifecycleEvents.at }).from(lifecycleEvents)
    .where(and(eq(lifecycleEvents.serverId, guild), eq(lifecycleEvents.fromState, 'active'), eq(lifecycleEvents.toState, 'grace')))
    .orderBy(desc(lifecycleEvents.at), desc(lifecycleEvents.id))
    .limit(1)
  return row?.at ?? null
}

export async function graceEndsAt(db: BatchDatabase, guild: string): Promise<Date | null> {
  const start = await graceStartedAt(db, guild)
  return start ? new Date(start.getTime() + GRACE_DAYS * DAY_MS) : null
}

// The state a server was in before it went past due.
async function stateBeforePastDue(db: BatchDatabase, guild: string): Promise<ServerState | null> {
  const [row] = await db.select({ from: lifecycleEvents.fromState }).from(lifecycleEvents)
    .where(and(eq(lifecycleEvents.serverId, guild), eq(lifecycleEvents.toState, 'past_due')))
    .orderBy(desc(lifecycleEvents.at), desc(lifecycleEvents.id))
    .limit(1)
  return row?.from ?? null
}

export async function latestSubscription(db: BatchDatabase, guild: string) {
  const [row] = await db.select({ subscription: subscriptions, plan: plans }).from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .where(eq(subscriptions.serverId, guild))
    .orderBy(desc(subscriptions.updatedAt), desc(subscriptions.id))
    .limit(1)
  return row ?? null
}

// The state Stripe's view of the subscription calls for, or null to leave the state alone. Grace and
// limited are the member-count check's to set, so an active subscription keeps them.
export function stateForSubscription(status: string, cancelAtPeriodEnd: boolean, current: ServerState): ServerState | null {
  if (status === 'canceled' || status === 'incomplete_expired') return current === 'pending_deletion' ? null : 'cancelled'
  if (cancelAtPeriodEnd) return 'cancelled'
  if (status === 'trialing') return current === 'trial' ? null : 'trial'
  if (status === 'past_due' || status === 'unpaid') return 'past_due'
  if (status === 'active') return current === 'grace' || current === 'limited' ? null : 'active'
  return null
}

// What a server's state means for the bot: the monthly allowance and where it came from. In grace the
// server gets the next plan up's allowance; afterwards, its own.
export function allowanceFor(state: ServerState, plan: PlanRow, nextPlan: PlanRow | null): { monthlyAllowance: number, source: 'plan' | 'grace' } {
  if (state === 'grace' && nextPlan) return { monthlyAllowance: nextPlan.monthlyUnits, source: 'grace' }
  return { monthlyAllowance: plan.monthlyUnits, source: 'plan' }
}

// Writes the server's entitlement from its state and plan, keeping the owner's own settings (pay as you
// go, own keys) and an operator's override, and brings this period's balance in line. Removes it when the
// server has no plan or is past its paid period.
export async function refreshEntitlement(db: BatchDatabase, guild: string, meter: MeterSettings, now: Date): Promise<void> {
  const [server] = await db.select().from(servers).where(eq(servers.id, guild))
  const current = await latestSubscription(db, guild)
  const [existing] = await db.select().from(entitlements).where(eq(entitlements.serverId, guild))
  if (!server || !current || server.state === 'onboarding' || server.state === 'pending_deletion' || server.state === 'deleted') {
    if (existing && existing.source !== 'operator') await db.delete(entitlements).where(eq(entitlements.serverId, guild))
    return
  }
  if (existing?.source === 'operator') return

  const onSale = await plansOnSale(db)
  const { monthlyAllowance, source } = allowanceFor(server.state, current.plan, nextPlanUp(onSale, current.plan))
  const graceEnd = server.state === 'grace' ? await graceEndsAt(db, guild) : null
  const limitedFrom = server.state === 'limited' ? (existing?.limitedFrom ?? now) : null
  const row = { monthlyAllowance, source, graceEndsAt: graceEnd, limitedFrom, updatedAt: now }
  await db.insert(entitlements).values({ serverId: guild, ...row })
    .onConflictDoUpdate({ target: entitlements.serverId, set: row })
  await syncPeriod(db, guild, await currentPeriod(db, guild, now), { monthlyAllowance, paygBudgetPence: existing?.paygBudgetPence ?? null }, meter)
}

// Follows Stripe's view of the subscription. The Stripe webhook handler (B3) calls this after it writes
// the subscription row.
export async function applySubscription(db: BatchDatabase, guild: string, meter: MeterSettings, now: Date): Promise<ServerState | null> {
  const [server] = await db.select({ state: servers.state }).from(servers).where(eq(servers.id, guild))
  const current = await latestSubscription(db, guild)
  if (!server || !current) return null
  let to = stateForSubscription(current.subscription.status, current.subscription.cancelAtPeriodEnd, server.state)
  if (server.state === 'past_due' && to === 'active') {
    const before = await stateBeforePastDue(db, guild)
    if (before === 'grace' || before === 'limited') to = before
  }
  let moved: ServerState | null = null
  if (to && to !== server.state && canMove(server.state, to)) {
    if (await moveServer(db, guild, server.state, to, `subscription ${current.subscription.status}`, { type: 'stripe' }, now)) moved = to
  }
  await refreshEntitlement(db, guild, meter, now)
  return moved
}

export interface DailyOutcome {
  moved: { guild: string, from: ServerState, to: ServerState }[]
  // Servers past their 30 days that the runtime should now remove.
  toRemove: string[]
  // Servers whose check threw; tried again the next day.
  failed: number
}

// A member count older than this is not trusted for a plan-limit decision.
export const MEMBER_COUNT_MAX_AGE_DAYS = 7

// The daily check: plan limits from the member count, grace running out, paid periods ending, and the
// 30 days before deletion. One server failing doesn't stop the rest.
export async function dailyCheck(db: BatchDatabase, meter: MeterSettings, now: Date): Promise<DailyOutcome> {
  const outcome: DailyOutcome = { moved: [], toRemove: [], failed: 0 }
  const onSale = await plansOnSale(db)
  const rows = await db.select({ id: servers.id, state: servers.state, members: servers.approximateMemberCount, readAt: servers.memberCountReadAt }).from(servers)

  for (const server of rows) {
    try {
      await checkServer(db, server, onSale, meter, now, outcome)
    }
    catch {
      outcome.failed++
    }
  }
  return outcome
}

async function checkServer(
  db: BatchDatabase,
  server: { id: string, state: ServerState, members: number | null, readAt: Date | null },
  onSale: PlanRow[],
  meter: MeterSettings,
  now: Date,
  outcome: DailyOutcome,
): Promise<void> {
  const move = async (to: ServerState, reason: string) => {
    if (await moveServer(db, server.id, server.state, to, reason, { type: 'system' }, now)) {
      outcome.moved.push({ guild: server.id, from: server.state, to })
      await refreshEntitlement(db, server.id, meter, now)
    }
  }

  if (server.state === 'active' || server.state === 'grace' || server.state === 'limited') {
    const current = await latestSubscription(db, server.id)
    if (!current) return
    if (server.state === 'grace') {
      const end = await graceEndsAt(db, server.id)
      if (end && end <= now) return move('limited', `${GRACE_DAYS} days of grace ended`)
    }
    const fresh = server.members !== null && server.readAt !== null
      && now.getTime() - server.readAt.getTime() <= MEMBER_COUNT_MAX_AGE_DAYS * DAY_MS
    if (!fresh) return
    const over = server.members! > current.plan.memberLimit && nextPlanUp(onSale, current.plan) !== null
    if (server.state === 'active' && over) await move('grace', `member count ${server.members} over the plan limit`)
    else if (server.state !== 'active' && !over) await move('active', `member count ${server.members} within the plan limit`)
  }
  else if (server.state === 'cancelled') {
    const current = await latestSubscription(db, server.id)
    const end = current?.subscription.currentPeriodEnd
    if (!end || end <= now) await move('pending_deletion', 'paid period ended')
  }
  else if (server.state === 'pending_deletion') {
    const since = await enteredAt(db, server.id, 'pending_deletion')
    if (since && now.getTime() - since.getTime() >= DELETION_DAYS * DAY_MS) outcome.toRemove.push(server.id)
  }
}

// Records the deletion once the runtime has destroyed the server's database, key and config.
// Any entitlement goes with it, an operator's included, and its exports end.
export async function markDeleted(db: BatchDatabase, guild: string, now: Date): Promise<boolean> {
  const moved = await moveServer(db, guild, 'pending_deletion', 'deleted', `${DELETION_DAYS} days after removal started`, { type: 'system' }, now)
  if (moved) {
    await db.delete(entitlements).where(eq(entitlements.serverId, guild))
    await endExports(db, guild)
  }
  return moved
}

// Ends a deleted server's exports, so none can be downloaded once its data is gone. The runtime deletes the
// zips themselves when it removes the server (exports/<guild>/).
export async function endExports(db: BatchDatabase, guild: string): Promise<void> {
  await db.update(exports).set({ state: 'expired' })
    .where(and(eq(exports.serverId, guild), inArray(exports.state, ['queued', 'running', 'ready'])))
}
