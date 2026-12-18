import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'
import { beforeEach, describe, expect, it } from 'vitest'
import { accounts, adminAudit, lifecycleEvents, messagePacks, plans, servers, subscriptions, webhookEvents } from '../../server/db/schema/control'
import type { BatchDatabase } from '../../server/utils/config-store'
import {
  billingDetails,
  BillingError,
  changePlan,
  DRAFT_PACKS,
  ensureCustomer,
  extendTrial,
  finishedPlanCheckout,
  planKeyFromLookup,
  setCancelAtPeriodEnd,
  startPackCheckout,
  startPlanCheckout,
} from '../../server/utils/billing'
import { DRAFT_PLANS, syncPlans } from '../../server/utils/plans'
import { handleStripeEvent, HANDLED_EVENTS, pruneWebhookEvents, syncSubscription, UnknownSubscription } from '../../server/utils/stripe-webhook'
import { FakeStripe } from '../fixtures/stripe/fake'

const migrationsDir = resolve(__dirname, '../../server/db/migrations/sqlite')
const now = new Date('2027-01-04T12:00:00Z')
const guild = '123456789012345678'
const owner = '366652352125599744'
const meter = { leaseUnits: 10_000, paygPencePer100k: 300 }
const urls = { success: 'https://reeve.invalid/dashboard/add?server=1&checkout={CHECKOUT_SESSION_ID}', cancel: 'https://reeve.invalid/dashboard/add?server=1' }

let db: BatchDatabase
let stripe: FakeStripe

beforeEach(async () => {
  const client = createClient({ url: ':memory:' })
  await client.execute('PRAGMA foreign_keys = ON')
  for (const file of readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(resolve(migrationsDir, file), 'utf8').split('--> statement-breakpoint')) await client.execute(statement)
  }
  db = drizzle(client) as unknown as BatchDatabase
  await syncPlans(db, DRAFT_PLANS, now)
  await db.insert(accounts).values({ id: owner, createdAt: now, lastSeenAt: now })
  await db.insert(servers).values({ id: guild, name: 'The Reading Room', state: 'onboarding', ownerAccountId: owner, createdAt: now, updatedAt: now })
  stripe = new FakeStripe()
})

const plan = async (key: string) => (await db.select().from(plans).where(eq(plans.key, key)))[0]!
const state = async () => (await db.select({ state: servers.state }).from(servers).where(eq(servers.id, guild)))[0]!.state
const subscriptionRows = () => db.select().from(subscriptions)
const deliver = (type: string, object: object, at = now) => handleStripeEvent(db, stripe.call, stripe.event(type, object), meter, at)

// Signs the server up the way the page does, and has Stripe finish the checkout and send its event.
async function signUp(key = 'small') {
  const checkout = await startPlanCheckout(stripe.call, db, { guild, accountId: owner, plan: await plan(key), urls, now })
  const session = stripe.complete(checkout.id)
  await deliver('checkout.session.completed', session)
  return stripe.subscriptions.get(session.subscription!)!
}

describe('the catalogue', () => {
  it('reads plan keys back from lookup keys', () => {
    expect(planKeyFromLookup('reeve_plan_medium_monthly')).toBe('medium')
    expect(planKeyFromLookup('reeve_pack_small')).toBeNull()
    expect(planKeyFromLookup(null)).toBeNull()
  })

  it('lists each event the handler uses', () => {
    expect(HANDLED_EVENTS).toContain('checkout.session.completed')
    expect(HANDLED_EVENTS).toContain('invoice.payment_failed')
  })
})

describe('starting a checkout', () => {
  it('makes one Stripe customer per account and reuses it', async () => {
    const first = await ensureCustomer(stripe.call, db, owner)
    const second = await ensureCustomer(stripe.call, db, owner)
    expect(second).toBe(first)
    expect(stripe.calls.filter(call => call.path === '/v1/customers')).toHaveLength(1)
    expect(stripe.calls[0]).toMatchObject({ idempotencyKey: `reeve-customer-${owner}` })
    expect(stripe.calls[0]!.params).toBeUndefined()
    expect((await db.select().from(accounts))[0]!.stripeCustomerId).toBe(first)
  })

  it('asks for a card up front, a 30-day trial, and puts the server on the subscription', async () => {
    const checkout = await startPlanCheckout(stripe.call, db, { guild, accountId: owner, plan: await plan('medium'), urls, now })
    const sent = stripe.calls.find(call => call.method === 'POST' && call.path === '/v1/checkout/sessions')!.params as Record<string, unknown>
    expect(sent).toMatchObject({
      mode: 'subscription',
      payment_method_collection: 'always',
      client_reference_id: guild,
      line_items: [{ price: stripe.priceFor('reeve_plan_medium_monthly').id, quantity: 1 }],
      subscription_data: { trial_period_days: 30, metadata: { guild, plan: 'medium' } },
      metadata: { kind: 'plan', guild, plan: 'medium', account: owner },
      success_url: urls.success,
    })
    expect(sent.payment_method_types).toBeUndefined()
    expect(sent.expires_at).toBe(Math.floor(now.getTime() / 1000) + 35 * 60)
    expect(checkout.url).toMatch(/^https:\/\/checkout\.stripe\.com\//)
  })

  it('leaves Stripe at least 30 minutes for the checkout, even when the calls before it take a while', async () => {
    // The fake's clock moves on, as Stripe's would while the price, customer and old checkouts are read.
    stripe.clock += 4 * 60
    await expect(startPlanCheckout(stripe.call, db, { guild, accountId: owner, plan: await plan('small'), urls, now })).resolves.toMatchObject({ url: expect.any(String) })
  })

  it('closes the server\'s earlier open checkouts, so only the newest can be finished', async () => {
    const first = await startPlanCheckout(stripe.call, db, { guild, accountId: owner, plan: await plan('small'), urls, now })
    const pack = await startPackCheckout(stripe.call, db, { guild, accountId: owner, pack: DRAFT_PACKS[0]!, urls })
    const second = await startPlanCheckout(stripe.call, db, { guild, accountId: owner, plan: await plan('medium'), urls, now })
    expect(stripe.sessions.get(first.id)!.status).toBe('expired')
    expect(stripe.sessions.get(second.id)!.status).toBe('open')
    // A top-up isn't a sign-up, so it stays open.
    expect(stripe.sessions.get(pack.id)!.status).toBe('open')
  })

  it('gives no second trial to a server that had a plan before', async () => {
    await signUp()
    await startPlanCheckout(stripe.call, db, { guild, accountId: owner, plan: await plan('small'), urls, now })
    const sent = stripe.calls.filter(call => call.method === 'POST' && call.path === '/v1/checkout/sessions').at(-1)!.params as Record<string, unknown>
    expect((sent.subscription_data as { trial_period_days?: number }).trial_period_days).toBeUndefined()
  })

  it('refuses when the price in Stripe is not the one Reeve shows', async () => {
    stripe.priceFor('reeve_plan_small_monthly').unit_amount = 999
    await expect(startPlanCheckout(stripe.call, db, { guild, accountId: owner, plan: await plan('small'), urls, now })).rejects.toMatchObject({ reason: 'price_mismatch' })
    stripe.priceFor('reeve_plan_small_monthly').active = false
    await expect(startPlanCheckout(stripe.call, db, { guild, accountId: owner, plan: await plan('small'), urls, now })).rejects.toMatchObject({ reason: 'price_missing' })
    expect(stripe.calls.some(call => call.method === 'POST' && call.path === '/v1/checkout/sessions')).toBe(false)
  })

  it('sells a pack as a one-off payment with an invoice for the receipts', async () => {
    await startPackCheckout(stripe.call, db, { guild, accountId: owner, pack: DRAFT_PACKS[1]!, urls })
    const sent = stripe.calls.find(call => call.method === 'POST' && call.path === '/v1/checkout/sessions')!.params as Record<string, unknown>
    expect(sent).toMatchObject({
      mode: 'payment',
      metadata: { kind: 'pack', guild, pack: 'medium', units: '500000', account: owner },
      payment_intent_data: { metadata: { kind: 'pack', guild, pack: 'medium', units: '500000' } },
      invoice_creation: { enabled: true, invoice_data: { metadata: { kind: 'pack', guild } } },
    })
  })

  it('accepts only a finished checkout for this person and server on the way back', async () => {
    const checkout = await startPlanCheckout(stripe.call, db, { guild, accountId: owner, plan: await plan('small'), urls, now })
    await expect(finishedPlanCheckout(stripe.call, checkout.id, { guild, accountId: owner })).rejects.toMatchObject({ reason: 'session_open' })
    stripe.complete(checkout.id)
    await expect(finishedPlanCheckout(stripe.call, checkout.id, { guild, accountId: '111111111111111111' })).rejects.toMatchObject({ reason: 'session_mismatch' })
    await expect(finishedPlanCheckout(stripe.call, checkout.id, { guild: '222222222222222222', accountId: owner })).rejects.toMatchObject({ reason: 'session_mismatch' })
    await expect(finishedPlanCheckout(stripe.call, '../v1/customers', { guild, accountId: owner })).rejects.toBeInstanceOf(BillingError)
    await expect(finishedPlanCheckout(stripe.call, checkout.id, { guild, accountId: owner })).resolves.toMatchObject({ status: 'complete' })
  })
})

describe('the webhook', () => {
  it('starts the trial when the checkout completes, and keeps no copy of the email Stripe collected', async () => {
    const subscription = await signUp()
    expect(await state()).toBe('trial')
    const [row] = await subscriptionRows()
    expect(row).toMatchObject({ serverId: guild, stripeSubscriptionId: subscription.id, status: 'trialing', planId: (await plan('small')).id })
    expect(row!.currentPeriodEnd!.getTime()).toBe(subscription.items.data[0]!.current_period_end * 1000)
    expect((await db.select().from(accounts))[0]!.email).toBeNull()
  })

  it('changes nothing when Stripe sends the same event again', async () => {
    const subscription = await signUp()
    const event = stripe.event('customer.subscription.updated', subscription)
    expect(await handleStripeEvent(db, stripe.call, event, meter, now)).toBe('handled')
    const events = await db.select().from(lifecycleEvents)
    expect(await handleStripeEvent(db, stripe.call, event, meter, now)).toBe('duplicate')
    expect(await db.select().from(lifecycleEvents)).toEqual(events)
    expect((await db.select().from(webhookEvents)).every(row => row.processedAt)).toBe(true)
  })

  it('follows the subscription as it is now, not the event snapshot, so late events change nothing', async () => {
    const subscription = await signUp()
    const stale = stripe.event('customer.subscription.updated', subscription)
    subscription.status = 'active'
    await deliver('invoice.paid', { id: 'in_1', parent: { subscription_details: { subscription: subscription.id } } })
    expect(await state()).toBe('active')
    // The trialling snapshot arrives late.
    await handleStripeEvent(db, stripe.call, stale, meter, now)
    expect(await state()).toBe('active')
  })

  it('walks failed payment, recovery, plan change, cancel and taking the cancel back', async () => {
    const subscription = await signUp()
    subscription.status = 'active'
    await deliver('customer.subscription.updated', subscription)
    expect(await state()).toBe('active')

    subscription.status = 'past_due'
    await deliver('invoice.payment_failed', { id: 'in_2', parent: { subscription_details: { subscription: subscription.id } } })
    expect(await state()).toBe('past_due')
    subscription.status = 'active'
    await deliver('invoice.paid', { id: 'in_3', parent: { subscription_details: { subscription: subscription.id } } })
    expect(await state()).toBe('active')

    await changePlan(stripe.call, { stripeSubscriptionId: subscription.id }, await plan('large'))
    await deliver('customer.subscription.updated', subscription)
    expect((await subscriptionRows())[0]!.planId).toBe((await plan('large')).id)

    await setCancelAtPeriodEnd(stripe.call, { stripeSubscriptionId: subscription.id }, true)
    await deliver('customer.subscription.updated', subscription)
    expect(await state()).toBe('cancelled')
    await setCancelAtPeriodEnd(stripe.call, { stripeSubscriptionId: subscription.id }, false)
    await deliver('customer.subscription.updated', subscription)
    expect(await state()).toBe('active')

    subscription.status = 'canceled'
    await deliver('customer.subscription.deleted', subscription)
    expect(await state()).toBe('cancelled')
  })

  it('lets a trial be cancelled and taken back', async () => {
    const subscription = await signUp()
    await setCancelAtPeriodEnd(stripe.call, { stripeSubscriptionId: subscription.id }, true)
    await deliver('customer.subscription.updated', subscription)
    expect(await state()).toBe('cancelled')
    await setCancelAtPeriodEnd(stripe.call, { stripeSubscriptionId: subscription.id }, false)
    await deliver('customer.subscription.updated', subscription)
    expect(await state()).toBe('trial')
  })

  it('extends a trial for an operator, and only a trial', async () => {
    const subscription = await signUp()
    const before = subscription.trial_end!
    const ends = await extendTrial(stripe.call, { stripeSubscriptionId: subscription.id }, 7)
    expect(ends.getTime()).toBe((before + 7 * 24 * 60 * 60) * 1000)
    expect(stripe.calls.at(-1)).toMatchObject({ method: 'POST', params: { trial_end: before + 7 * 24 * 60 * 60, proration_behavior: 'none' } })
    await deliver('customer.subscription.updated', subscription)
    expect((await subscriptionRows())[0]!.trialEndsAt!.getTime()).toBe(ends.getTime())
    subscription.status = 'active'
    await expect(extendTrial(stripe.call, { stripeSubscriptionId: subscription.id }, 7)).rejects.toMatchObject({ reason: 'no_subscription' })
  })

  it('refuses a plan change to the same plan', async () => {
    const subscription = await signUp()
    await expect(changePlan(stripe.call, { stripeSubscriptionId: subscription.id }, await plan('small'))).rejects.toMatchObject({ reason: 'same_plan' })
  })

  it('does not let a late event about an ended subscription replace the running one', async () => {
    const old = await signUp()
    old.status = 'canceled'
    await deliver('customer.subscription.deleted', old)
    const renewed = stripe.subscription({ customer: old.customer, lookupKey: 'reeve_plan_small_monthly', metadata: { guild }, status: 'active' })
    await deliver('customer.subscription.created', renewed, new Date(now.getTime() + 1000))
    expect(await state()).toBe('active')
    await deliver('customer.subscription.updated', old, new Date(now.getTime() + 2000))
    expect(await state()).toBe('active')
  })

  it('adds a paid pack once, however often Stripe tells us', async () => {
    await signUp()
    const checkout = await startPackCheckout(stripe.call, db, { guild, accountId: owner, pack: DRAFT_PACKS[0]!, urls })
    const session = stripe.complete(checkout.id)
    const event = stripe.event('checkout.session.completed', session)
    await handleStripeEvent(db, stripe.call, event, meter, now)
    await deliver('checkout.session.completed', session)
    const packs = await db.select().from(messagePacks)
    expect(packs).toHaveLength(1)
    expect(packs[0]).toMatchObject({ serverId: guild, unitsBought: 100_000, unitsLeft: 100_000, stripePaymentId: session.payment_intent })
    expect(packs[0]!.expiresAt.getTime()).toBe(new Date('2028-01-04T12:00:00Z').getTime())
  })

  it('does not add a pack whose payment has not come through', async () => {
    const checkout = await startPackCheckout(stripe.call, db, { guild, accountId: owner, pack: DRAFT_PACKS[0]!, urls })
    const session = stripe.sessions.get(checkout.id)!
    session.status = 'complete'
    expect(await deliver('checkout.session.completed', session)).toBe('ignored')
    expect(await db.select().from(messagePacks)).toHaveLength(0)
  })

  it('puts the server on its trial on the way back from Stripe, before the webhook, and the webhook agrees', async () => {
    const checkout = await startPlanCheckout(stripe.call, db, { guild, accountId: owner, plan: await plan('small'), urls, now })
    const session = stripe.complete(checkout.id)
    // What /api/sign-up/complete does.
    const finished = await finishedPlanCheckout(stripe.call, checkout.id, { guild, accountId: owner })
    expect(await syncSubscription(db, stripe.call, finished.subscription, meter, now)).toBe('handled')
    expect(await state()).toBe('trial')
    await deliver('checkout.session.completed', session, new Date(now.getTime() + 1000))
    expect(await subscriptionRows()).toHaveLength(1)
    expect(await state()).toBe('trial')
  })

  it('cancels a second subscription for a server at once, and tells the operators', async () => {
    const first = await signUp()
    // Finished from another tab before the first one closed it.
    const second = stripe.subscription({ customer: first.customer, lookupKey: 'reeve_plan_medium_monthly', metadata: { guild, plan: 'medium' }, trialDays: 30 })
    expect(await deliver('customer.subscription.created', second)).toBe('ignored')
    expect(second.status).toBe('canceled')
    expect(first.status).toBe('trialing')
    expect((await subscriptionRows()).map(row => row.stripeSubscriptionId)).toEqual([first.id])
    const [alert] = await db.select().from(adminAudit)
    expect(alert).toMatchObject({ operatorId: 'stripe', action: 'second subscription cancelled', serverId: guild })
    expect(alert!.reason).toMatch(/nothing was charged/)

    // Stripe's own news of the cancel changes nothing about the plan the server is on.
    await deliver('customer.subscription.deleted', second, new Date(now.getTime() + 1000))
    expect(await state()).toBe('trial')
    const [running] = await db.select().from(subscriptions).where(eq(subscriptions.status, 'trialing'))
    expect(running!.stripeSubscriptionId).toBe(first.id)
  })

  it('asks for a refund in the audit log when the second subscription was charged', async () => {
    const first = await signUp()
    const second = stripe.subscription({ customer: first.customer, lookupKey: 'reeve_plan_small_monthly', metadata: { guild }, status: 'active' })
    await deliver('customer.subscription.created', second)
    expect((await db.select().from(adminAudit))[0]!.reason).toMatch(/refund it in Stripe/)
  })

  it('ignores subscriptions and payments that are not Reeve\'s, so Stripe stops sending them', async () => {
    const other = stripe.subscription({ customer: 'cus_x', lookupKey: 'reeve_plan_small_monthly', metadata: {} })
    expect(await deliver('customer.subscription.created', other)).toBe('ignored')
    expect(await deliver('checkout.session.completed', { id: 'cs_x', mode: 'payment', payment_status: 'paid', metadata: { kind: 'pack' } })).toBe('ignored')
    expect(await deliver('checkout.session.completed', { id: 'cs_y', mode: 'payment', payment_status: 'paid', metadata: { kind: 'gift', guild } })).toBe('ignored')
    expect(await subscriptionRows()).toHaveLength(0)
    expect(await db.select().from(messagePacks)).toHaveLength(0)
  })

  it('leaves an event for an unknown server unprocessed, so Stripe retries and it shows as failed', async () => {
    const subscription = stripe.subscription({ customer: 'cus_x', lookupKey: 'reeve_plan_small_monthly', metadata: { guild: '999999999999999999' } })
    const event = stripe.event('customer.subscription.created', subscription)
    await expect(handleStripeEvent(db, stripe.call, event, meter, now)).rejects.toBeInstanceOf(UnknownSubscription)
    expect((await db.select().from(webhookEvents))[0]!.processedAt).toBeNull()
  })

  it('forgets events after 30 days', async () => {
    await deliver('customer.created', { id: 'cus_1' })
    expect(await pruneWebhookEvents(db, new Date(now.getTime() + 29 * 24 * 60 * 60 * 1000))).toBe(0)
    expect(await pruneWebhookEvents(db, new Date(now.getTime() + 31 * 24 * 60 * 60 * 1000))).toBe(1)
  })

  it('ignores events it does not use, and records them as handled', async () => {
    expect(await deliver('customer.created', { id: 'cus_1' })).toBe('ignored')
    expect((await db.select().from(webhookEvents))[0]!.processedAt).not.toBeNull()
  })
})

describe('billing details', () => {
  it('lists this server\'s plan and pack invoices, not the payer\'s other servers\'', async () => {
    const subscription = await signUp()
    const customer = subscription.customer
    stripe.invoices.push(
      { id: 'in_plan', customer, status: 'paid', created: 1_800_000_000, amount_paid: 1100, amount_due: 0, total: 1100, currency: 'gbp', hosted_invoice_url: 'https://invoice.stripe.com/i/1', metadata: {}, billing_reason: 'subscription_cycle', parent: { subscription_details: { subscription: subscription.id } } } as never,
      { id: 'in_pack', customer, status: 'paid', created: 1_800_000_100, amount_paid: 300, amount_due: 0, total: 300, currency: 'gbp', hosted_invoice_url: 'https://invoice.stripe.com/i/2', metadata: { kind: 'pack', guild }, billing_reason: 'manual', parent: null } as never,
      { id: 'in_other', customer, status: 'paid', created: 1_800_000_200, amount_paid: 2900, amount_due: 0, total: 2900, currency: 'gbp', hosted_invoice_url: null, metadata: {}, billing_reason: 'subscription_cycle', parent: { subscription_details: { subscription: 'sub_other' } } } as never,
    )
    stripe.customers.get(customer)!.invoice_settings.default_payment_method = { id: 'pm_1', type: 'card', card: { brand: 'visa', last4: '4242', exp_month: 4, exp_year: 2030 } }
    const details = await billingDetails(stripe.call, { guild, customer, subscriptionId: subscription.id })
    expect(details.card).toEqual({ brand: 'visa', last4: '4242', expMonth: 4, expYear: 2030 })
    expect(details.invoices.map(invoice => [invoice.id, invoice.kind, invoice.amountPence])).toEqual([['in_plan', 'plan', 1100], ['in_pack', 'pack', 300]])
  })
})
