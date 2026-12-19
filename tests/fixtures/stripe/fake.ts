// A stand-in for Stripe's API in tests: it keeps prices, customers, checkout sessions and subscriptions in
// memory and answers the calls billing makes, in the shapes Stripe's API version 2026-12-16.endive uses
// (a subscription's period on its items; an invoice's subscription under parent.subscription_details).
// Every call is recorded so a test can check what was sent.
import type { StripeCall, StripeCheckoutSession, StripeEvent, StripeInvoice, StripePrice, StripeRequest, StripeSubscription } from '../../../server/utils/stripe'
import { StripeError } from '../../../server/utils/stripe'
import { DRAFT_PACKS, packLookupKey, planLookupKey } from '../../../server/utils/billing'
import { DRAFT_PLANS } from '../../../server/utils/plans'

const DAY = 24 * 60 * 60

// The parameters billing sends, as far as the fake reads them.
interface Params {
  mode?: StripeCheckoutSession['mode']
  customer?: string
  client_reference_id?: string
  metadata?: Record<string, string>
  lookup_keys?: string[]
  line_items?: { price: string }[]
  items?: { id: string, price: string }[]
  subscription_data?: { trial_period_days?: number, metadata: Record<string, string> }
  cancel_at_period_end?: boolean
  trial_end?: number
  status?: string
  expires_at?: number
}

export class FakeStripe {
  calls: StripeRequest[] = []
  prices = new Map<string, StripePrice>()
  subscriptions = new Map<string, StripeSubscription>()
  sessions = new Map<string, StripeCheckoutSession>()
  invoices: StripeInvoice[] = []
  // What each checkout session was created with.
  sent = new Map<string, Params>()
  customers = new Map<string, { id: string, metadata: Record<string, string>, invoice_settings: { default_payment_method: unknown } }>()
  private next = 1
  // Seconds since the epoch; tests move it.
  clock = Math.floor(new Date('2027-01-04T12:00:00Z').getTime() / 1000)

  constructor() {
    for (const plan of DRAFT_PLANS) this.addPrice(planLookupKey(plan.key), plan.monthlyPricePence, true)
    for (const pack of DRAFT_PACKS) this.addPrice(packLookupKey(pack.key), pack.pricePence, false)
  }

  id(prefix: string) {
    return `${prefix}_test${this.next++}`
  }

  addPrice(lookupKey: string, pence: number, monthly: boolean): StripePrice {
    const price = { id: this.id('price'), lookup_key: lookupKey, unit_amount: pence, currency: 'gbp', active: true, recurring: monthly ? { interval: 'month', interval_count: 1 } : null }
    this.prices.set(price.id, price)
    return price
  }

  priceFor(lookupKey: string): StripePrice {
    return [...this.prices.values()].find(price => price.lookup_key === lookupKey && price.active)!
  }

  call: StripeCall = async <T>(request: StripeRequest): Promise<T> => {
    this.calls.push(request)
    return this.answer(request) as T
  }

  private answer({ method, path, params = {} }: StripeRequest): unknown {
    const p = params as Params
    if (method === 'GET' && path === '/v1/prices') {
      const keys = p.lookup_keys ?? []
      return { data: [...this.prices.values()].filter(price => price.active && keys.includes(price.lookup_key ?? '')), has_more: false }
    }
    if (method === 'POST' && path === '/v1/customers') {
      const customer = { id: this.id('cus'), metadata: p.metadata ?? {}, invoice_settings: { default_payment_method: null } }
      this.customers.set(customer.id, customer)
      return customer
    }
    let match = /^\/v1\/customers\/(\w+)$/.exec(path)
    if (method === 'GET' && match) return this.customers.get(match[1]!) ?? this.missing()
    if (method === 'DELETE' && match) {
      if (!this.customers.delete(match[1]!)) return this.missing()
      return { id: match[1], deleted: true }
    }
    if (method === 'POST' && path === '/v1/checkout/sessions') {
      // Stripe refuses an expiry under 30 minutes from when it creates the session.
      if (p.expires_at !== undefined && p.expires_at < this.clock + 30 * 60) throw new StripeError(400, 'invalid_request_error', 'parameter_invalid_integer', 'expires_at must be at least 30 minutes away')
      const session: StripeCheckoutSession = {
        id: this.id('cs'),
        mode: p.mode!,
        status: 'open',
        payment_status: 'unpaid',
        customer: p.customer ?? null,
        customer_details: null,
        subscription: null,
        payment_intent: null,
        client_reference_id: p.client_reference_id ?? null,
        metadata: p.metadata ?? {},
        amount_total: this.prices.get(p.line_items![0]!.price)?.unit_amount ?? null,
        currency: 'gbp',
        url: 'https://checkout.stripe.com/c/pay/cs_test',
      }
      this.sent.set(session.id, p)
      this.sessions.set(session.id, session)
      return session
    }
    if (method === 'GET' && path === '/v1/checkout/sessions') {
      return { data: [...this.sessions.values()].filter(session => session.customer === p.customer && (!p.status || session.status === p.status)), has_more: false }
    }
    match = /^\/v1\/checkout\/sessions\/(\w+)\/expire$/.exec(path)
    if (method === 'POST' && match) {
      const session = this.sessions.get(match[1]!) ?? this.missing()
      if (session.status !== 'open') throw new StripeError(400, 'invalid_request_error', null, 'Only open sessions can be expired')
      session.status = 'expired'
      session.url = null
      return session
    }
    match = /^\/v1\/checkout\/sessions\/(\w+)$/.exec(path)
    if (method === 'GET' && match) return this.sessions.get(match[1]!) ?? this.missing()
    match = /^\/v1\/subscriptions\/(\w+)$/.exec(path)
    if (match) {
      const subscription = this.subscriptions.get(match[1]!)
      if (!subscription) return this.missing()
      if (method === 'GET') return subscription
      if (method === 'DELETE') {
        if (subscription.status === 'canceled') throw new StripeError(400, 'invalid_request_error', null, 'Already cancelled')
        subscription.status = 'canceled'
        return subscription
      }
      if (p.cancel_at_period_end !== undefined) subscription.cancel_at_period_end = p.cancel_at_period_end
      if (p.items) {
        const item = subscription.items.data.find(each => each.id === p.items![0]!.id)!
        item.price = this.prices.get(p.items[0]!.price)!
      }
      if (p.metadata) subscription.metadata = p.metadata
      if (p.trial_end) {
        subscription.trial_end = p.trial_end
        subscription.items.data[0]!.current_period_end = p.trial_end
      }
      return subscription
    }
    if (method === 'GET' && path === '/v1/invoices') return { data: this.invoices.filter(invoice => (invoice as StripeInvoice & { customer?: string }).customer === p.customer), has_more: false }
    if (method === 'POST' && path === '/v1/billing_portal/sessions') return { id: this.id('bps'), url: 'https://billing.stripe.com/p/session/test' }
    throw new Error(`FakeStripe has no answer for ${method} ${path}`)
  }

  private missing(): never {
    throw new StripeError(404, 'invalid_request_error', 'resource_missing', 'No such object')
  }

  // What Stripe does when the person finishes a checkout: for a plan, makes the subscription (trialling
  // when the session asked for a trial); for a pack, takes the payment.
  complete(sessionId: string, email = 'owner@example.test'): StripeCheckoutSession {
    const session = this.sessions.get(sessionId)!
    const params = this.sent.get(sessionId)!
    if (session.status !== 'open') throw new Error(`FakeStripe: checkout ${sessionId} is ${session.status}`)
    session.status = 'complete'
    session.customer_details = { email }
    if (session.mode === 'subscription') {
      const trialDays = params.subscription_data?.trial_period_days
      const subscription = this.subscription({ customer: session.customer!, lookupKey: this.prices.get(params.line_items![0]!.price)!.lookup_key!, metadata: params.subscription_data!.metadata, trialDays })
      session.subscription = subscription.id
      session.payment_status = trialDays ? 'no_payment_required' : 'paid'
    }
    else {
      session.payment_status = 'paid'
      session.payment_intent = this.id('pi')
    }
    return session
  }

  subscription(input: { customer: string, lookupKey: string, metadata: Record<string, string>, trialDays?: number, status?: string }): StripeSubscription {
    const start = this.clock
    const end = input.trialDays ? start + input.trialDays * DAY : start + 31 * DAY
    const subscription: StripeSubscription = {
      id: this.id('sub'),
      customer: input.customer,
      status: input.status ?? (input.trialDays ? 'trialing' : 'active'),
      cancel_at_period_end: false,
      cancel_at: null,
      trial_end: input.trialDays ? end : null,
      metadata: input.metadata,
      default_payment_method: null,
      items: { data: [{ id: this.id('si'), price: this.priceFor(input.lookupKey), current_period_start: start, current_period_end: end }] },
    }
    this.subscriptions.set(subscription.id, subscription)
    return subscription
  }

  // An event as Stripe would send it, with a snapshot of the object at the time.
  event(type: string, object: object): StripeEvent {
    return { id: this.id('evt'), type, created: this.clock, livemode: false, data: { object: structuredClone(object) as StripeEvent['data']['object'] } }
  }
}
