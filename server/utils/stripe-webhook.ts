// Stripe's webhooks (hosted build plan B3): the only writer of subscriptions and message packs.
//
// - Verified: the route checks Stripe's signature before this runs (stripe-signature.ts).
// - Idempotent: each event ID is recorded in webhook_events, and one already processed changes nothing.
//   Every write below is also an upsert keyed on Stripe's own IDs, so an event processed twice (a retry
//   after a failure half way) writes the same rows.
// - Order-proof: Stripe doesn't promise order, so a subscription event never trusts its own snapshot. It
//   reads the subscription from Stripe as it is now and writes that, so a late, older event can't undo a
//   newer one.
import { and, desc, eq, isNull, lt } from 'drizzle-orm'
import { adminAudit, messagePacks, plans, servers, subscriptions, webhookEvents } from '../db/schema/control'
import type { BatchDatabase } from './config-store'
import { applySubscription } from './lifecycle'
import type { MeterSettings } from './meter'
import { addMonths } from './meter'
import { ENDED_STATUSES, PACK_MONTHS, planKeyFromLookup } from './billing'
import type { StripeCall, StripeCheckoutSession, StripeEvent, StripeInvoice, StripeSubscription } from './stripe'
import { invoiceSubscription } from './stripe'

export type EventOutcome = 'duplicate' | 'handled' | 'ignored'

// The events Reeve listens for. The endpoint should be set up with exactly these.
export const HANDLED_EVENTS = [
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'invoice.paid',
  'invoice.payment_failed',
] as const

export async function handleStripeEvent(db: BatchDatabase, call: StripeCall, event: StripeEvent, meter: MeterSettings, now: Date): Promise<EventOutcome> {
  await db.insert(webhookEvents).values({ id: event.id, type: event.type, receivedAt: now }).onConflictDoNothing()
  const [seen] = await db.select({ processedAt: webhookEvents.processedAt }).from(webhookEvents).where(eq(webhookEvents.id, event.id))
  if (seen?.processedAt) return 'duplicate'

  const outcome = await dispatch(db, call, event, meter, now)
  // Only once everything above worked. A failure leaves it unprocessed, Stripe retries, and the upserts
  // make the retry safe.
  await db.update(webhookEvents).set({ processedAt: now }).where(and(eq(webhookEvents.id, event.id), isNull(webhookEvents.processedAt)))
  return outcome
}

async function dispatch(db: BatchDatabase, call: StripeCall, event: StripeEvent, meter: MeterSettings, now: Date): Promise<EventOutcome> {
  const object = event.data.object
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = object as unknown as StripeCheckoutSession
      if (session.mode === 'subscription' && session.subscription) {
        return await syncSubscription(db, call, session.subscription, meter, now)
      }
      if (session.mode === 'payment' && session.payment_status === 'paid' && session.metadata?.kind === 'pack') {
        return await grantPack(db, session, now)
      }
      return 'ignored'
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed':
      return await syncSubscription(db, call, String(object.id), meter, now)
    case 'invoice.paid':
    case 'invoice.payment_failed': {
      const subscription = invoiceSubscription(object as unknown as StripeInvoice)
      if (!subscription) return 'ignored'
      return await syncSubscription(db, call, subscription, meter, now)
    }
    default:
      return 'ignored'
  }
}

// The plan a Stripe price stands for: the one on sale with its key, or the newest with it if it has since
// been closed, so a subscription on an old price still has its plan.
async function planForPrice(db: BatchDatabase, lookupKey: string | null): Promise<typeof plans.$inferSelect | null> {
  const key = planKeyFromLookup(lookupKey)
  if (!key) return null
  const [open] = await db.select().from(plans).where(and(eq(plans.key, key), isNull(plans.activeTo))).limit(1)
  if (open) return open
  const [newest] = await db.select().from(plans).where(eq(plans.key, key)).orderBy(desc(plans.activeFrom)).limit(1)
  return newest ?? null
}

export class UnknownSubscription extends Error {
  constructor(readonly reason: 'no_server' | 'no_plan') {
    super(`Stripe subscription not for a known server: ${reason}`)
  }
}

// Who the webhook's own audit rows are by: no person, so not a Discord ID.
export const STRIPE_ACTOR = 'stripe'

// Reads the subscription from Stripe and writes it, then moves the server's lifecycle to match.
//
// - No server in its metadata: not Reeve's (made by hand in Stripe's dashboard, or another product on the
//   account). Ignored, so Stripe doesn't retry it for days and switch the endpoint off.
// - A server or plan Reeve doesn't know: throws, so the event stays unprocessed and the operator sees it in
//   Stripe's list of failed deliveries.
// - A second running subscription for a server that has one (two checkouts finished from two tabs):
//   cancelled in Stripe straight away, not adopted, and written to the operators' audit log.
export async function syncSubscription(db: BatchDatabase, call: StripeCall, subscriptionId: string, meter: MeterSettings, now: Date): Promise<EventOutcome> {
  const subscription = await call<StripeSubscription>({ method: 'GET', path: `/v1/subscriptions/${subscriptionId}` })
  const guild = subscription.metadata?.guild
  if (!guild) return 'ignored'
  const [server] = await db.select({ id: servers.id }).from(servers).where(eq(servers.id, guild))
  if (!server) throw new UnknownSubscription('no_server')
  const item = subscription.items.data[0]
  const plan = await planForPrice(db, item?.price.lookup_key ?? null)
  if (!item || !plan) throw new UnknownSubscription('no_plan')

  const at = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000) : null)
  const row = {
    serverId: guild,
    planId: plan.id,
    stripeCustomerId: subscription.customer,
    status: subscription.status,
    trialEndsAt: at(subscription.trial_end),
    currentPeriodStart: at(item.current_period_start),
    currentPeriodEnd: at(item.current_period_end),
    // A cancellation on a date (cancel_at) ends the subscription as surely as one at the period's end.
    cancelAtPeriodEnd: subscription.cancel_at_period_end || subscription.cancel_at !== null,
    updatedAt: now,
  }
  // The server's newest subscription is the one it is on (lifecycle.ts latestSubscription). A late event
  // about an old, ended subscription must not make it the newest again while another is running.
  const others = await db.select({ id: subscriptions.stripeSubscriptionId, status: subscriptions.status, updatedAt: subscriptions.updatedAt })
    .from(subscriptions).where(eq(subscriptions.serverId, guild))
  const known = others.find(other => other.id === subscription.id)
  const running = others.some(other => other.id !== subscription.id && !ENDED_STATUSES.has(other.status))
  if (running && !known && !ENDED_STATUSES.has(subscription.status)) {
    await refuseSecond(db, call, subscription, guild, now)
    return 'ignored'
  }
  if (ENDED_STATUSES.has(subscription.status) && running) row.updatedAt = known?.updatedAt ?? new Date(0)
  await db.insert(subscriptions).values({ ...row, stripeSubscriptionId: subscription.id })
    .onConflictDoUpdate({ target: subscriptions.stripeSubscriptionId, set: row })
  await applySubscription(db, guild, meter, now)
  return 'handled'
}

// A server has one plan. A second subscription is cancelled at once: in a trial nothing has been charged;
// without one the first payment was taken, so the audit row tells the operator to refund it.
async function refuseSecond(db: BatchDatabase, call: StripeCall, subscription: StripeSubscription, guild: string, now: Date): Promise<void> {
  const charged = subscription.status !== 'trialing'
  await call({ method: 'DELETE', path: `/v1/subscriptions/${subscription.id}` })
  const reason = `Second subscription ${subscription.id} for a server that already has one, cancelled.${charged ? ' Its first payment may have been taken: refund it in Stripe.' : ' It was in its trial, so nothing was charged.'}`
  await db.insert(adminAudit).values({ operatorId: STRIPE_ACTOR, action: 'second subscription cancelled', serverId: guild, reason, at: now })
  console.error('stripe webhook: second subscription cancelled', { guild, subscription: subscription.id, charged })
}

// A top-up that was paid for. The payment's ID is unique in message_packs, so a repeat adds nothing.
// One without a server or a size isn't Reeve's, and is ignored.
async function grantPack(db: BatchDatabase, session: StripeCheckoutSession, now: Date): Promise<EventOutcome> {
  const guild = session.metadata?.guild
  const units = Number(session.metadata?.units)
  const payment = session.payment_intent ?? session.id
  if (!guild || !Number.isInteger(units) || units <= 0) return 'ignored'
  const [server] = await db.select({ id: servers.id }).from(servers).where(eq(servers.id, guild))
  if (!server) throw new UnknownSubscription('no_server')
  await db.insert(messagePacks).values({
    serverId: guild,
    unitsBought: units,
    unitsLeft: units,
    boughtAt: now,
    expiresAt: addMonths(now, PACK_MONTHS),
    stripePaymentId: payment,
  }).onConflictDoNothing()
  return 'handled'
}

// Stripe stops retrying an event after three days, so a record older than this can't stop a repeat.
export const WEBHOOK_EVENT_DAYS = 30

// Forgets handled events after 30 days. Returns how many went.
export async function pruneWebhookEvents(db: BatchDatabase, now: Date): Promise<number> {
  const before = new Date(now.getTime() - WEBHOOK_EVENT_DAYS * 24 * 60 * 60 * 1000)
  const gone = await db.delete(webhookEvents).where(lt(webhookEvents.receivedAt, before)).returning({ id: webhookEvents.id })
  return gone.length
}
