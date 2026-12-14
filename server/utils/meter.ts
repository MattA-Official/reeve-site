// The usage meter (hosted build plan C5, ADR 0035): leases of units handed to each server's bot, and its
// hourly totals. Kept apart from the routes so tests can run it against an in-memory SQLite database.
//
// D1 has no interactive transactions, so a lease is one batch of conditional writes: settle the old lease,
// refund what it didn't spend, spend from allowance, packs and pay as you go, and write the new lease. The
// balances are read first; the table checks (never below zero, never above the allowance or budget) make
// the whole batch fail if another lease spent the same units meanwhile, and the lease is worked out again.
import { and, asc, eq, exists, gt, isNull, sql } from 'drizzle-orm'
import { entitlements, messagePacks, servers, subscriptions, usageHourly, usageLeases, usagePeriods, usageRuntimeCounts } from '../db/schema/control'
import type { BatchItem } from 'drizzle-orm/batch'
import type { ServerState } from '../db/schema/control'
import type { BatchDatabase } from './config-store'

export interface MeterSettings {
  // The most units one lease holds.
  leaseUnits: number
  // The pay-as-you-go price, in pence per 100,000 units.
  paygPencePer100k: number
}

export interface Split {
  allowance: number
  pack: number
  payg: number
  byok: number
}

export type RefusalReason = 'spent' | 'suspended' | 'cancelled' | 'no_plan'

// Every unit the site could still grant this period after the lease, and every unit it could grant in all:
// allowance, unexpired packs and the pay-as-you-go budget. The bot warns admins once as `left` nears zero.
// Left out with the server's own keys, which have no cap.
export interface Limit {
  total: number
  left: number
}

export type LeaseAnswer
  = | { id: string, units: number, split: Split, periodEnd: Date, limit?: Limit }
    | { id: null, units: 0, reason: RefusalReason, retryAfter: Date }

export interface LeaseRequest {
  requestId: string
  settle?: { id: string, unitsReturned: number }
}

// States in which the bot may screen. Past due keeps running through Stripe's retries; cancelled runs to
// the end of the paid period.
const SCREENING_STATES: ReadonlySet<ServerState> = new Set(['trial', 'active', 'grace', 'limited', 'past_due', 'cancelled'])
const STOPPED_STATES: ReadonlySet<ServerState> = new Set(['pending_deletion', 'deleted'])

const ATTEMPTS = 3
const RETRY_LATER_MS = 60 * 60 * 1000

export class MeterBusy extends Error {
  constructor() {
    super('The lease could not be issued; try again')
  }
}

// The period a server's allowance runs for.
// - With a subscription: its billing period. If that period has ended and Stripe's renewal hasn't landed
//   yet, the last period stays in force (`ended`), so its spent balance is never replaced by a fresh one.
// - Without one (a trial without Stripe, or an operator grant): months counted from when the server was
//   added, so a server added on the 31st doesn't get two allowances in two days.
export async function currentPeriod(db: BatchDatabase, guild: string, now: Date): Promise<{ start: Date, end: Date, ended: boolean }> {
  const [subscription] = await db.select({ start: subscriptions.currentPeriodStart, end: subscriptions.currentPeriodEnd })
    .from(subscriptions)
    .where(eq(subscriptions.serverId, guild))
    .orderBy(sql`${subscriptions.updatedAt} DESC`, sql`${subscriptions.id} DESC`)
    .limit(1)
  if (subscription?.start && subscription.end) {
    return { start: subscription.start, end: subscription.end, ended: now >= subscription.end }
  }
  const [server] = await db.select({ createdAt: servers.createdAt }).from(servers).where(eq(servers.id, guild))
  const anchor = server?.createdAt ?? now
  let months = (now.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + now.getUTCMonth() - anchor.getUTCMonth()
  if (addMonths(anchor, months) > now) months--
  return { start: addMonths(anchor, months), end: addMonths(anchor, months + 1), ended: false }
}

// The same day and time `months` later, on the month's last day where it is shorter (31 Jan, 28 Feb).
export function addMonths(date: Date, months: number): Date {
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1, date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(date.getUTCDate(), lastDay))
  return target
}

export function paygLimitUnits(budgetPence: number | null, settings: MeterSettings): number {
  if (!budgetPence || budgetPence <= 0 || settings.paygPencePer100k <= 0) return 0
  return Math.floor((budgetPence * 100_000) / settings.paygPencePer100k)
}

// Creates the period's balance row if it is missing, and brings its allowance and budget in line with the
// entitlement, never below what has already been spent.
export async function syncPeriod(
  db: BatchDatabase,
  guild: string,
  period: { start: Date, end: Date },
  entitlement: { monthlyAllowance: number, paygBudgetPence: number | null },
  settings: MeterSettings,
): Promise<void> {
  const allowance = entitlement.monthlyAllowance
  const paygLimit = paygLimitUnits(entitlement.paygBudgetPence, settings)
  await db.insert(usagePeriods).values({ serverId: guild, periodStart: period.start, periodEnd: period.end, allowance, paygLimit })
    .onConflictDoUpdate({
      target: [usagePeriods.serverId, usagePeriods.periodStart],
      set: {
        allowance: sql`max(${allowance}, ${usagePeriods.allowanceUsed})`,
        paygLimit: sql`max(${paygLimit}, ${usagePeriods.paygUsed})`,
      },
    })
}

export async function issueLease(db: BatchDatabase, guild: string, request: LeaseRequest, settings: MeterSettings, now: Date): Promise<LeaseAnswer> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const earlier = await leaseForRequest(db, guild, request.requestId, now)
    if (earlier) return earlier
    const answer = await tryIssue(db, guild, request, settings, now)
    if (answer) return answer
  }
  throw new MeterBusy()
}

async function leaseForRequest(db: BatchDatabase, guild: string, requestId: string, now: Date): Promise<LeaseAnswer | null> {
  const [row] = await db.select({ lease: usageLeases, periodEnd: usagePeriods.periodEnd })
    .from(usageLeases)
    .leftJoin(usagePeriods, and(eq(usagePeriods.serverId, usageLeases.serverId), eq(usagePeriods.periodStart, usageLeases.periodStart)))
    .where(and(eq(usageLeases.serverId, guild), eq(usageLeases.requestId, requestId)))
  if (!row) return null
  const { lease } = row
  const pack = lease.packSpends.reduce((sum, spend) => sum + spend.units, 0)
  const limit = lease.fromByok > 0 ? undefined : await limitFor(db, guild, lease.periodStart, now)
  return {
    id: lease.id,
    units: lease.unitsIssued,
    split: { allowance: lease.fromAllowance, pack, payg: lease.fromPayg, byok: lease.fromByok },
    periodEnd: row.periodEnd ?? lease.periodStart,
    ...(limit ? { limit } : {}),
  }
}

// What the period could grant, read after the lease's batch. `left` is the allowance and budget still
// unspent plus what unexpired packs hold. `total` is `left` plus what this period has already granted: its
// allowance and budget used, and pack units its leases spent less what they gave back. Units a pack gave
// to an earlier period are in neither, so an old pack never makes a new period look used.
export async function limitFor(db: BatchDatabase, guild: string, periodStart: Date, now: Date): Promise<Limit | undefined> {
  const [balance] = await db.select().from(usagePeriods)
    .where(and(eq(usagePeriods.serverId, guild), eq(usagePeriods.periodStart, periodStart)))
  const packs = await db.select({ left: messagePacks.unitsLeft }).from(messagePacks)
    .where(and(eq(messagePacks.serverId, guild), gt(messagePacks.expiresAt, now)))
  const leases = await db.select().from(usageLeases)
    .where(and(eq(usageLeases.serverId, guild), eq(usageLeases.periodStart, periodStart)))
  const packUsed = leases.reduce((sum, lease) => {
    const spent = lease.packSpends.reduce((each, spend) => each + spend.units, 0)
    const back = lease.unitsReturned === null ? 0 : refundFor(lease, lease.unitsReturned).packs.reduce((each, refund) => each + refund.units, 0)
    return sum + spent - back
  }, 0)
  const left = Math.max(0, (balance ? balance.allowance - balance.allowanceUsed + balance.paygLimit - balance.paygUsed : 0)
    + packs.reduce((sum, each) => sum + each.left, 0))
  const used = (balance ? balance.allowanceUsed + balance.paygUsed : 0) + Math.max(0, packUsed)
  const total = left + used
  if (total <= 0) return undefined
  return { total, left }
}

interface Refund {
  allowance: number
  payg: number
  packs: { packId: number, units: number }[]
  periodStart: Date
}

// Gives back what a lease didn't spend, in reverse order: pay as you go, then packs (last spent first),
// then allowance. Units from the server's own keys need nothing back.
export function refundFor(lease: { fromAllowance: number, fromPayg: number, packSpends: { packId: number, units: number }[], periodStart: Date }, unitsReturned: number): Refund {
  let left = unitsReturned
  const payg = Math.min(left, lease.fromPayg)
  left -= payg
  const packs: { packId: number, units: number }[] = []
  for (const spend of [...lease.packSpends].reverse()) {
    const units = Math.min(left, spend.units)
    if (units > 0) packs.push({ packId: spend.packId, units })
    left -= units
  }
  const allowance = Math.min(left, lease.fromAllowance)
  return { allowance, payg, packs, periodStart: lease.periodStart }
}

// One attempt. Null when the batch lost a race and should be worked out again.
async function tryIssue(db: BatchDatabase, guild: string, request: LeaseRequest, settings: MeterSettings, now: Date): Promise<LeaseAnswer | null> {
  const [server] = await db.select({ state: servers.state, suspendedAt: servers.suspendedAt }).from(servers).where(eq(servers.id, guild))
  const [entitlement] = await db.select().from(entitlements).where(eq(entitlements.serverId, guild))
  const period = await currentPeriod(db, guild, now)
  const later = new Date(now.getTime() + RETRY_LATER_MS)

  // The lease being settled, if it is this server's and still open.
  let refund: Refund | null = null
  let settle: { id: string, unitsReturned: number } | null = null
  if (request.settle) {
    const [old] = await db.select().from(usageLeases)
      .where(and(eq(usageLeases.id, request.settle.id), eq(usageLeases.serverId, guild), isNull(usageLeases.unitsReturned)))
    if (old) {
      const unitsReturned = Math.min(Math.max(0, request.settle.unitsReturned), old.unitsIssued)
      settle = { id: old.id, unitsReturned }
      refund = refundFor(old, unitsReturned)
    }
  }

  const refusal = (reason: RefusalReason, retryAfter: Date) => ({ id: null, units: 0 as const, reason, retryAfter })
  let refused: ReturnType<typeof refusal> | null = null
  if (!server || server.state === 'onboarding' || !entitlement) refused = refusal('no_plan', later)
  else if (STOPPED_STATES.has(server.state) || (server.state === 'cancelled' && period.ended)) refused = refusal('cancelled', later)
  else if (!SCREENING_STATES.has(server.state) || server.suspendedAt) refused = refusal('suspended', later)

  let grant: { split: Split, packSpends: { packId: number, units: number }[] } | null = null
  if (!refused && entitlement) {
    await syncPeriod(db, guild, period, entitlement, settings)
    if (entitlement.bringYourOwnKeys) {
      grant = { split: { allowance: 0, pack: 0, payg: 0, byok: settings.leaseUnits }, packSpends: [] }
    }
    else {
      grant = await planGrant(db, guild, period, refund, settings, now)
      if (grant.split.allowance + grant.split.pack + grant.split.payg === 0) {
        grant = null
        // After a period ends, Stripe's renewal is due any moment: ask again soon.
        refused = refusal('spent', period.ended ? later : period.end)
      }
    }
  }

  const statements = refund && settle ? settleStatements(db, guild, settle, refund, request.requestId, now) : []
  if (!grant) {
    // Nothing granted, but the old lease is still settled.
    if (statements.length > 0) {
      try {
        await db.batch(statements as [typeof statements[number], ...typeof statements])
      }
      catch {
        return null
      }
    }
    return refused
  }

  const id = crypto.randomUUID()
  const { split, packSpends } = grant
  const spend = [
    ...(split.allowance > 0
      ? [db.update(usagePeriods).set({ allowanceUsed: sql`${usagePeriods.allowanceUsed} + ${split.allowance}` })
          .where(and(eq(usagePeriods.serverId, guild), eq(usagePeriods.periodStart, period.start)))]
      : []),
    // A pack that expired since it was read would take units_left below zero, so its check fails the
    // batch rather than the update quietly matching nothing.
    ...packSpends.map(each => db.update(messagePacks)
      .set({ unitsLeft: sql`${messagePacks.unitsLeft} - CASE WHEN ${messagePacks.expiresAt} > ${Math.floor(now.getTime() / 1000)} THEN ${each.units} ELSE ${messagePacks.unitsLeft} + 1 END` })
      .where(eq(messagePacks.id, each.packId))),
    ...(split.payg > 0
      ? [db.update(usagePeriods).set({ paygUsed: sql`${usagePeriods.paygUsed} + ${split.payg}` })
          .where(and(eq(usagePeriods.serverId, guild), eq(usagePeriods.periodStart, period.start)))]
      : []),
  ]
  const units = split.allowance + split.pack + split.payg + split.byok
  try {
    // The lease goes first; a check failing anywhere, or a retry of this request winning the unique
    // index, undoes the whole batch.
    const lease = db.insert(usageLeases).values({
      id,
      serverId: guild,
      unitsIssued: units,
      fromAllowance: split.allowance,
      fromPayg: split.payg,
      fromByok: split.byok,
      packSpends,
      periodStart: period.start,
      requestId: request.requestId,
      issuedAt: now,
    })
    const rest: BatchItem<'sqlite'>[] = [...statements, ...spend]
    await db.batch([lease, ...rest])
  }
  catch {
    // A check failed (another lease spent the units) or a retry of this request won.
    return null
  }
  const limit = split.byok > 0 ? undefined : await limitFor(db, guild, period.start, now)
  return { id, units, split, periodEnd: period.end, ...(limit ? { limit } : {}) }
}

// Works out a lease from the balances, counting what the old lease gives back.
async function planGrant(
  db: BatchDatabase,
  guild: string,
  period: { start: Date, end: Date },
  refund: Refund | null,
  settings: MeterSettings,
  now: Date,
): Promise<{ split: Split, packSpends: { packId: number, units: number }[] }> {
  const [balance] = await db.select().from(usagePeriods)
    .where(and(eq(usagePeriods.serverId, guild), eq(usagePeriods.periodStart, period.start)))
  const samePeriod = refund !== null && refund.periodStart.getTime() === period.start.getTime()
  let wanted = settings.leaseUnits

  const allowanceLeft = balance ? balance.allowance - balance.allowanceUsed + (samePeriod ? refund.allowance : 0) : 0
  const allowance = Math.max(0, Math.min(wanted, allowanceLeft))
  wanted -= allowance

  const packs = await db.select({ id: messagePacks.id, unitsLeft: messagePacks.unitsLeft }).from(messagePacks)
    .where(and(eq(messagePacks.serverId, guild), gt(messagePacks.expiresAt, now)))
    .orderBy(asc(messagePacks.boughtAt), asc(messagePacks.id))
  const packSpends: { packId: number, units: number }[] = []
  for (const pack of packs) {
    if (wanted === 0) break
    const back = refund?.packs.find(each => each.packId === pack.id)?.units ?? 0
    const units = Math.min(wanted, pack.unitsLeft + back)
    if (units > 0) {
      packSpends.push({ packId: pack.id, units })
      wanted -= units
    }
  }

  const paygLeft = balance ? balance.paygLimit - balance.paygUsed + (samePeriod ? refund.payg : 0) : 0
  const payg = Math.max(0, Math.min(wanted, paygLeft))

  const pack = packSpends.reduce((sum, each) => sum + each.units, 0)
  return { split: { allowance, pack, payg, byok: 0 }, packSpends }
}

// Settles the old lease and gives back its unspent units. The refunds run only if this request is the one
// that settled it, so a lease settled twice is refunded once.
function settleStatements(db: BatchDatabase, guild: string, settle: { id: string, unitsReturned: number }, refund: Refund, requestId: string, now: Date) {
  const settledHere = exists(db.select({ one: sql`1` }).from(usageLeases)
    .where(and(eq(usageLeases.id, settle.id), eq(usageLeases.settledBy, requestId))))
  const period = and(eq(usagePeriods.serverId, guild), eq(usagePeriods.periodStart, refund.periodStart), settledHere)
  return [
    db.update(usageLeases).set({ unitsReturned: settle.unitsReturned, settledBy: requestId, settledAt: now })
      .where(and(eq(usageLeases.id, settle.id), eq(usageLeases.serverId, guild), isNull(usageLeases.unitsReturned))),
    ...(refund.allowance > 0 ? [db.update(usagePeriods).set({ allowanceUsed: sql`${usagePeriods.allowanceUsed} - ${refund.allowance}` }).where(period)] : []),
    ...(refund.payg > 0 ? [db.update(usagePeriods).set({ paygUsed: sql`${usagePeriods.paygUsed} - ${refund.payg}` }).where(period)] : []),
    ...refund.packs.map(each => db.update(messagePacks).set({ unitsLeft: sql`${messagePacks.unitsLeft} + ${each.units}` })
      .where(and(eq(messagePacks.id, each.packId), settledHere))),
  ]
}

// Pay as you go is billed from usage_hourly (source payg), not from usage_periods.payg_used: a lease
// settled after its period closed gives its pay-as-you-go units back to that closed period, which only
// matters for the budget check, never for the bill.
export interface UsageRow {
  source: typeof usageHourly.$inferInsert.source
  gateUnits: number
  fullUnits: number
  editUnits: number
  triageCount: number
  screenedMessages: number
  triageChecks: number
}

// The runtime's own Workers AI counts for one hour (S7): reconciliation only, never billing.
export interface RuntimeCounts {
  embedCalls: number
  embeddedMessages: number
  checks: number
  checkInputTokens: number
  claudeCalls: number
  claudeInputTokens: number
  claudeOutputTokens: number
}

// Replaces a server's totals for one hour, one row per source, so a report sent again changes nothing.
// The runtime's counts, when sent, replace that hour's; when not sent, they are left alone.
export async function recordUsage(db: BatchDatabase, guild: string, hour: Date, rows: UsageRow[], runtime: RuntimeCounts | null = null, now = new Date()): Promise<void> {
  const statements: BatchItem<'sqlite'>[] = rows.map((row) => {
    const counts = {
      gateUnits: row.gateUnits,
      fullUnits: row.fullUnits,
      editUnits: row.editUnits,
      triageCount: row.triageCount,
      screenedMessages: row.screenedMessages,
      triageChecks: row.triageChecks,
    }
    return db.insert(usageHourly).values({ serverId: guild, hour, source: row.source, ...counts })
      .onConflictDoUpdate({ target: [usageHourly.serverId, usageHourly.hour, usageHourly.source], set: counts })
  })
  if (runtime) {
    const values = { ...runtime, receivedAt: now }
    statements.push(db.insert(usageRuntimeCounts).values({ serverId: guild, hour, ...values })
      .onConflictDoUpdate({ target: [usageRuntimeCounts.serverId, usageRuntimeCounts.hour], set: values }))
  }
  const [first, ...rest] = statements
  if (first) await db.batch([first, ...rest])
}
