// Billing with Stripe (hosted build plan B1, B2): what is on sale, and the Stripe calls that start a
// checkout, change or cancel a plan, open the customer portal and read a server's invoices. Nothing here
// writes a subscription or a pack: the webhook (stripe-webhook.ts) is the only writer of those.
//
// Prices are found in Stripe by lookup key, so no price ID is copied into config. Before anyone is sent to
// pay, the price Stripe holds is checked against the price the page showed; if they differ, nobody is
// charged an amount they weren't shown.
import { and, desc, eq, isNull } from 'drizzle-orm'
import { accounts, messagePacks, plans, servers, subscriptions } from '../db/schema/control'
import type { BatchDatabase } from './config-store'
import type { PlanRow } from './plans'
import type { StripeCall, StripeCheckoutSession, StripeInvoice, StripeList, StripePaymentMethod, StripePrice, StripeSubscription } from './stripe'
import { invoiceSubscription, StripeError } from './stripe'

export const TRIAL_DAYS = 30
// How long a top-up lasts.
export const PACK_MONTHS = 12
export const CURRENCY = 'gbp'

export interface PackSettings {
  key: string
  units: number
  pricePence: number
}

// The drafts from the hosted plan (warden docs/project/hosted-plan.md, "Draft plans and packs"), raised by
// about 20% on 13 Dec 2026 with the plans.
export const DRAFT_PACKS: readonly PackSettings[] = [
  { key: 'small', units: 100_000, pricePence: 300 },
  { key: 'medium', units: 500_000, pricePence: 1_300 },
  { key: 'large', units: 2_000_000, pricePence: 4_800 },
]

// Stripe lookup keys. A new price for the same thing moves the key to it (transfer_lookup_key), so the
// key always names what is on sale now.
export const planLookupKey = (plan: string) => `reeve_plan_${plan}_monthly`
export const packLookupKey = (pack: string) => `reeve_pack_${pack}`

export function planKeyFromLookup(lookupKey: string | null | undefined): string | null {
  const match = /^reeve_plan_([a-z0-9_-]+)_monthly$/.exec(lookupKey ?? '')
  return match?.[1] ?? null
}

export class BillingError extends Error {
  constructor(readonly reason: 'price_missing' | 'price_mismatch' | 'no_subscription' | 'not_payer' | 'same_plan' | 'ended' | 'unknown_plan' | 'unknown_pack' | 'session_mismatch' | 'session_open') {
    super(reason)
  }
}

// The active prices with these lookup keys.
export async function pricesByLookupKey(call: StripeCall, keys: string[]): Promise<Map<string, StripePrice>> {
  const list = await call<StripeList<StripePrice>>({ method: 'GET', path: '/v1/prices', params: { lookup_keys: keys, active: true, limit: 100 } })
  return new Map(list.data.filter(price => price.lookup_key).map(price => [price.lookup_key as string, price]))
}

// The price for a lookup key, checked against what Reeve shows: same amount in pence, pounds, and monthly
// for a plan or one-off for a pack.
export async function checkedPrice(call: StripeCall, lookupKey: string, pence: number, kind: 'monthly' | 'one_off'): Promise<StripePrice> {
  const price = (await pricesByLookupKey(call, [lookupKey])).get(lookupKey)
  if (!price) throw new BillingError('price_missing')
  const recurringMonthly = price.recurring?.interval === 'month' && price.recurring.interval_count === 1
  const shapeOk = kind === 'monthly' ? recurringMonthly : price.recurring === null
  if (price.unit_amount !== pence || price.currency !== CURRENCY || !shapeOk) throw new BillingError('price_mismatch')
  return price
}

// The Stripe customer for the person paying, made the first time they pay. One customer per Discord
// account, so the portal shows all of their servers' subscriptions together.
export async function ensureCustomer(call: StripeCall, db: BatchDatabase, accountId: string): Promise<string> {
  const [account] = await db.select({ customer: accounts.stripeCustomerId }).from(accounts).where(eq(accounts.id, accountId))
  if (account?.customer) return account.customer
  // The idempotency key makes a double click within a day give one customer, not two.
  const customer = await call<{ id: string }>({
    method: 'POST',
    path: '/v1/customers',
    // Nothing about the person: Reeve keeps the link (accounts.stripe_customer_id), Stripe needs none.
    idempotencyKey: `reeve-customer-${accountId}`,
  })
  await db.update(accounts).set({ stripeCustomerId: customer.id }).where(and(eq(accounts.id, accountId), isNull(accounts.stripeCustomerId)))
  const [saved] = await db.select({ customer: accounts.stripeCustomerId }).from(accounts).where(eq(accounts.id, accountId))
  return saved?.customer ?? customer.id
}

// A server gets one free trial. A server that had a subscription before pays from the start.
export async function trialAllowed(db: BatchDatabase, guild: string): Promise<boolean> {
  const [earlier] = await db.select({ id: subscriptions.id }).from(subscriptions).where(eq(subscriptions.serverId, guild)).limit(1)
  return !earlier
}

// The subscription a server pays with now, if it has one that hasn't ended.
export async function liveSubscription(db: BatchDatabase, guild: string) {
  const [row] = await db.select({ subscription: subscriptions, plan: plans }).from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .where(eq(subscriptions.serverId, guild))
    .orderBy(desc(subscriptions.updatedAt), desc(subscriptions.id))
    .limit(1)
  if (!row || ENDED_STATUSES.has(row.subscription.status)) return null
  return row
}

export const ENDED_STATUSES: ReadonlySet<string> = new Set(['canceled', 'incomplete_expired'])

// Who may change a server's billing: the account that signed it up and pays for it. Others who manage the
// server see the plan but not the card or invoices, which are that person's.
export async function payerOf(db: BatchDatabase, guild: string): Promise<string | null> {
  const [server] = await db.select({ owner: servers.ownerAccountId }).from(servers).where(eq(servers.id, guild))
  return server?.owner ?? null
}

interface CheckoutUrls {
  success: string
  cancel: string
}

// Starts a sign-up: Stripe's own page takes the card, and the first payment comes after the trial. The
// guild and account ride on the subscription, so the webhook knows which server it pays for.
// How long a sign-up checkout stays open. With earlier ones closed first, a short life keeps two finished
// checkouts (two tabs, or leaving and starting again) for one server unlikely; the webhook cancels a
// second subscription if it happens anyway (stripe-webhook.ts). Stripe's shortest is 30 minutes from when
// it creates the session, and `now` is read before the calls that come first, so five minutes' margin.
export const CHECKOUT_MINUTES = 35

// Closes this customer's open sign-up checkouts for the server, so only the newest can be finished.
async function expireOpenPlanCheckouts(call: StripeCall, customer: string, guild: string): Promise<void> {
  const open = await call<StripeList<StripeCheckoutSession>>({ method: 'GET', path: '/v1/checkout/sessions', params: { customer, status: 'open', limit: 100 } })
  for (const session of open.data) {
    if (session.mode !== 'subscription' || session.metadata?.guild !== guild) continue
    try {
      await call({ method: 'POST', path: `/v1/checkout/sessions/${session.id}/expire` })
    }
    catch (error) {
      // Finished or expired since the list was read: nothing left to close.
      if (!(error instanceof StripeError && error.status === 400)) throw error
    }
  }
}

export async function startPlanCheckout(call: StripeCall, db: BatchDatabase, input: { guild: string, accountId: string, plan: PlanRow, urls: CheckoutUrls, now: Date }): Promise<{ url: string, id: string }> {
  const price = await checkedPrice(call, planLookupKey(input.plan.key), input.plan.monthlyPricePence, 'monthly')
  const customer = await ensureCustomer(call, db, input.accountId)
  await expireOpenPlanCheckouts(call, customer, input.guild)
  const trial = await trialAllowed(db, input.guild)
  // The account rides on the session only, so the way back can check the checkout is theirs. The
  // subscription needs only the server.
  const subscriptionMetadata = { guild: input.guild, plan: input.plan.key }
  const metadata = { kind: 'plan', ...subscriptionMetadata, account: input.accountId }
  const session = await call<StripeCheckoutSession>({
    method: 'POST',
    path: '/v1/checkout/sessions',
    params: {
      mode: 'subscription',
      customer,
      client_reference_id: input.guild,
      line_items: [{ price: price.id, quantity: 1 }],
      // Card up front, even with a trial (hosted-plan.md, "Trial").
      payment_method_collection: 'always',
      subscription_data: {
        trial_period_days: trial ? TRIAL_DAYS : undefined,
        metadata: subscriptionMetadata,
      },
      metadata,
      expires_at: Math.floor(input.now.getTime() / 1000) + CHECKOUT_MINUTES * 60,
      success_url: input.urls.success,
      cancel_url: input.urls.cancel,
    },
  })
  if (!session.url) throw new BillingError('session_open')
  return { url: session.url, id: session.id }
}

// Buys a top-up: a one-off payment on Stripe's page, with an invoice so it shows among the receipts.
export async function startPackCheckout(call: StripeCall, db: BatchDatabase, input: { guild: string, accountId: string, pack: PackSettings, urls: CheckoutUrls }): Promise<{ url: string, id: string }> {
  const price = await checkedPrice(call, packLookupKey(input.pack.key), input.pack.pricePence, 'one_off')
  const customer = await ensureCustomer(call, db, input.accountId)
  const packMetadata = { kind: 'pack', guild: input.guild, pack: input.pack.key, units: String(input.pack.units) }
  const metadata = { ...packMetadata, account: input.accountId }
  const session = await call<StripeCheckoutSession>({
    method: 'POST',
    path: '/v1/checkout/sessions',
    params: {
      mode: 'payment',
      customer,
      client_reference_id: input.guild,
      line_items: [{ price: price.id, quantity: 1 }],
      metadata,
      payment_intent_data: { metadata: packMetadata },
      invoice_creation: { enabled: true, invoice_data: { metadata: { kind: 'pack', guild: input.guild } } },
      success_url: input.urls.success,
      cancel_url: input.urls.cancel,
    },
  })
  if (!session.url) throw new BillingError('session_open')
  return { url: session.url, id: session.id }
}

// A sign-up checkout the person came back from: theirs, for this server, and finished (card taken).
export async function finishedPlanCheckout(call: StripeCall, sessionId: string, expect: { guild: string, accountId: string }): Promise<StripeCheckoutSession & { subscription: string }> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) throw new BillingError('session_mismatch')
  const session = await call<StripeCheckoutSession>({ method: 'GET', path: `/v1/checkout/sessions/${sessionId}` })
  if (session.mode !== 'subscription' || session.metadata?.guild !== expect.guild || session.metadata?.account !== expect.accountId) throw new BillingError('session_mismatch')
  if (session.status !== 'complete' || !session.subscription) throw new BillingError('session_open')
  return { ...session, subscription: session.subscription }
}

// Moves the subscription to another plan. Stripe prorates the difference on the next invoice; during a
// trial nothing is charged. The webhook writes the change.
export async function changePlan(call: StripeCall, current: { stripeSubscriptionId: string }, plan: PlanRow): Promise<void> {
  const price = await checkedPrice(call, planLookupKey(plan.key), plan.monthlyPricePence, 'monthly')
  const subscription = await call<StripeSubscription>({ method: 'GET', path: `/v1/subscriptions/${current.stripeSubscriptionId}` })
  if (ENDED_STATUSES.has(subscription.status)) throw new BillingError('ended')
  const item = subscription.items.data[0]
  if (!item) throw new BillingError('no_subscription')
  if (item.price.id === price.id) throw new BillingError('same_plan')
  await call({
    method: 'POST',
    path: `/v1/subscriptions/${subscription.id}`,
    params: {
      items: [{ id: item.id, price: price.id }],
      proration_behavior: 'create_prorations',
      metadata: { ...subscription.metadata, plan: plan.key },
    },
  })
}

// Cancels at the end of the paid period, or takes the cancellation back. The webhook writes the change.
export async function setCancelAtPeriodEnd(call: StripeCall, current: { stripeSubscriptionId: string }, cancel: boolean): Promise<void> {
  await call({ method: 'POST', path: `/v1/subscriptions/${current.stripeSubscriptionId}`, params: { cancel_at_period_end: cancel } })
}

// Stripe's customer portal, for the card and invoices.
export async function portalUrl(call: StripeCall, customer: string, returnUrl: string, configuration?: string): Promise<string> {
  const session = await call<{ url: string }>({
    method: 'POST',
    path: '/v1/billing_portal/sessions',
    params: { customer, return_url: returnUrl, configuration: configuration || undefined },
  })
  return session.url
}

export interface CardSummary {
  brand: string
  last4: string
  expMonth: number
  expYear: number
}

export interface InvoiceLine {
  id: string
  at: Date
  kind: 'plan' | 'pack' | 'other'
  amountPence: number
  status: 'paid' | 'open' | 'void' | 'uncollectible' | 'draft'
  receiptUrl: string | null
}

function cardOf(method: string | StripePaymentMethod | null | undefined): CardSummary | null {
  if (!method || typeof method === 'string' || !method.card) return null
  return { brand: method.card.brand, last4: method.card.last4, expMonth: method.card.exp_month, expYear: method.card.exp_year }
}

// The card a subscription is paid with, and this server's invoices (its plan's and its top-ups'), newest
// first. Read from Stripe each time: Reeve keeps no copy of either.
export async function billingDetails(call: StripeCall, input: { guild: string, customer: string, subscriptionId: string | null }): Promise<{ card: CardSummary | null, invoices: InvoiceLine[] }> {
  const [subscription, customer, invoices] = await Promise.all([
    input.subscriptionId
      ? call<StripeSubscription>({ method: 'GET', path: `/v1/subscriptions/${input.subscriptionId}`, params: { expand: ['default_payment_method'] } })
      : Promise.resolve(null),
    call<{ invoice_settings?: { default_payment_method: string | StripePaymentMethod | null } }>({ method: 'GET', path: `/v1/customers/${input.customer}`, params: { expand: ['invoice_settings.default_payment_method'] } }),
    call<StripeList<StripeInvoice>>({ method: 'GET', path: '/v1/invoices', params: { customer: input.customer, limit: 50 } }),
  ])
  const card = cardOf(subscription?.default_payment_method) ?? cardOf(customer.invoice_settings?.default_payment_method)
  const lines: InvoiceLine[] = []
  for (const invoice of invoices.data) {
    const subscriptionId = invoiceSubscription(invoice)
    const isPlan = subscriptionId !== null && subscriptionId === input.subscriptionId
    const isPack = invoice.metadata?.kind === 'pack' && invoice.metadata.guild === input.guild
    if (!isPlan && !isPack) continue
    if (invoice.status === 'draft') continue
    lines.push({
      id: invoice.id,
      at: new Date(invoice.created * 1000),
      kind: isPlan ? 'plan' : 'pack',
      amountPence: invoice.status === 'paid' ? invoice.amount_paid : invoice.total,
      status: (invoice.status ?? 'open') as InvoiceLine['status'],
      receiptUrl: invoice.hosted_invoice_url,
    })
  }
  return { card, invoices: lines }
}

// Packs bought for a server that still have messages left, oldest first, as the meter spends them.
export async function packsLeft(db: BatchDatabase, guild: string, now: Date) {
  const rows = await db.select().from(messagePacks).where(eq(messagePacks.serverId, guild)).orderBy(messagePacks.boughtAt)
  return rows.filter(row => row.expiresAt > now && row.unitsLeft > 0)
    .map(row => ({ unitsBought: row.unitsBought, unitsLeft: row.unitsLeft, expiresAt: row.expiresAt }))
}

// The most an operator may add to a trial at once.
export const MAX_TRIAL_EXTENSION_DAYS = 30

// Moves a trialling subscription's trial end later by `days`. Nothing is charged. The webhook writes it.
export async function extendTrial(call: StripeCall, current: { stripeSubscriptionId: string }, days: number): Promise<Date> {
  const subscription = await call<StripeSubscription>({ method: 'GET', path: `/v1/subscriptions/${current.stripeSubscriptionId}` })
  if (subscription.status !== 'trialing' || !subscription.trial_end) throw new BillingError('no_subscription')
  const trialEnd = subscription.trial_end + days * 24 * 60 * 60
  await call({ method: 'POST', path: `/v1/subscriptions/${subscription.id}`, params: { trial_end: trialEnd, proration_behavior: 'none' } })
  return new Date(trialEnd * 1000)
}
