// Erasing a dashboard account: the person's Discord ID, their sign-in times, which servers they manage,
// and their customer at Stripe. On request (an operator acts on it: /api/operator/accounts/<id>/erasure),
// and, once a period is chosen, for accounts nobody has signed in to for that long (eraseIdleAccounts).
//
// Refused while the account pays for a plan that is still running: deleting the Stripe customer would
// cancel it at once, mid-period, without the notice the cancel flow gives. Cancel first, then erase.
// What stays: the servers' own records (their subscriptions, lifecycle events and audit rows), which
// belong to the community, not the person, with the person taken out of them: lifecycle events lose the
// Discord ID of who acted, and ended subscriptions the deleted customer's ID. Stripe keeps its own invoice
// records as the law requires.
import { eq, lt } from 'drizzle-orm'
import { accounts, lifecycleEvents, servers, subscriptions } from '../db/schema/control'
import type { BatchDatabase } from './config-store'
import { liveSubscription } from './billing'
import type { StripeCall } from './stripe'
import { StripeError } from './stripe'

type BatchItem = Parameters<BatchDatabase['batch']>[0][number]

export type ErasureOutcome = 'erased' | 'no_account' | 'live_plan' | 'stripe_unavailable'

// The plans this account pays for that are still running, which stop it being erased: each server's name
// and, for one set to end, the day it does.
export async function runningPlans(db: BatchDatabase, accountId: string): Promise<{ id: string, name: string, endsOn: Date | null }[]> {
  const owned = await db.select({ id: servers.id, name: servers.name }).from(servers).where(eq(servers.ownerAccountId, accountId))
  const running = []
  for (const server of owned) {
    const live = await liveSubscription(db, server.id)
    if (live) running.push({ ...server, endsOn: live.subscription.cancelAtPeriodEnd ? live.subscription.currentPeriodEnd : null })
  }
  return running
}

// `alsoWrite` goes in the same batch as the erasure, so a record of it (the operator's audit row) can't be
// lost without the erasure being lost too.
export async function eraseAccount(db: BatchDatabase, call: StripeCall | null, accountId: string, alsoWrite: (db: BatchDatabase) => BatchItem[] = () => []): Promise<ErasureOutcome> {
  const [account] = await db.select().from(accounts).where(eq(accounts.id, accountId))
  if (!account) return 'no_account'
  if ((await runningPlans(db, accountId)).length) return 'live_plan'
  if (account.stripeCustomerId) {
    // Without Stripe set up here the customer can't be deleted, so nothing is: erasing half would lose
    // the only link to the customer that is left.
    if (!call) return 'stripe_unavailable'
    try {
      await call({ method: 'DELETE', path: `/v1/customers/${account.stripeCustomerId}` })
    }
    catch (error) {
      // Already gone at Stripe (deleted there by hand, or a retry after the row delete failed).
      if (!(error instanceof StripeError && error.status === 404)) throw error
    }
  }
  const writes: BatchItem[] = [
    db.update(lifecycleEvents).set({ actorId: null }).where(eq(lifecycleEvents.actorId, accountId)),
    // Only ended ones can be left: a running one refused the erasure above.
    ...(account.stripeCustomerId ? [db.update(subscriptions).set({ stripeCustomerId: '' }).where(eq(subscriptions.stripeCustomerId, account.stripeCustomerId))] : []),
    // Cascades to server_managers; servers.owner_account_id and exports.requested_by are set to null.
    db.delete(accounts).where(eq(accounts.id, accountId)),
    ...alsoWrite(db),
  ]
  await db.batch(writes as [BatchItem, ...BatchItem[]])
  return 'erased'
}

// Erases accounts last signed in to before `months` ago. Off (0) until the period is chosen. Accounts
// that can't be erased yet (a running plan, Stripe not set up) are left for a later run. Counts only.
export async function eraseIdleAccounts(db: BatchDatabase, call: StripeCall | null, months: number, now: Date): Promise<{ erased: number, kept: number }> {
  if (!Number.isInteger(months) || months <= 0) return { erased: 0, kept: 0 }
  const before = new Date(now)
  before.setUTCMonth(before.getUTCMonth() - months)
  const idle = await db.select({ id: accounts.id }).from(accounts).where(lt(accounts.lastSeenAt, before))
  let erased = 0
  let kept = 0
  for (const account of idle) {
    try {
      if (await eraseAccount(db, call, account.id) === 'erased') erased++
      else kept++
    }
    catch {
      // Tried again tomorrow; the ID is not logged.
      kept++
    }
  }
  return { erased, kept }
}
