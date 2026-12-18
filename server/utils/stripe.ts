// A small client for Stripe's API (hosted build plan B2, B3), on fetch so it runs in a Worker without
// Stripe's SDK. It speaks the handful of calls billing needs, pinned to one API version so a change to the
// account's default version can't change the shapes we read.
//
// Card details never pass through here: people give them to Stripe on Stripe's own pages (Checkout and the
// customer portal), and Reeve only ever sees a card's brand, last four digits and expiry.

// Pinned on 18 Dec 2026. Since 2025-03-31.basil a subscription's period is on its items, not on the
// subscription; since 2026-09-30.endive Checkout refuses `payment_method_types` (we never send it).
export const STRIPE_API_VERSION = '2026-12-16.endive'
const API = 'https://api.stripe.com'

export type StripeParams = Record<string, unknown>

export class StripeError extends Error {
  constructor(readonly status: number, readonly type: string | null, readonly code: string | null, message: string) {
    super(message)
  }
}

// Stripe takes form-encoded bodies with nested keys: metadata[guild]=1, line_items[0][price]=price_1.
// Undefined and null values are left out; booleans and numbers are written as text.
export function formEncode(params: StripeParams): URLSearchParams {
  const form = new URLSearchParams()
  const add = (key: string, value: unknown) => {
    if (value === undefined || value === null) return
    if (Array.isArray(value)) value.forEach((each, index) => add(`${key}[${index}]`, each))
    else if (typeof value === 'object') for (const [name, each] of Object.entries(value)) add(`${key}[${name}]`, each)
    else form.append(key, String(value))
  }
  for (const [key, value] of Object.entries(params)) add(key, value)
  return form
}

export interface StripeRequest {
  method: 'GET' | 'POST' | 'DELETE'
  path: string
  params?: StripeParams
  // Makes a retried POST safe: Stripe answers a repeat with the first result for 24 hours.
  idempotencyKey?: string
}

export type StripeCall = <T>(request: StripeRequest) => Promise<T>

// The one place a secret key is used. Test keys only, unless this is the production deploy.
export function stripeClient(secretKey: string, fetchImpl: typeof fetch = fetch): StripeCall {
  return async <T>({ method, path, params, idempotencyKey }: StripeRequest): Promise<T> => {
    const form = params ? formEncode(params) : null
    const url = method === 'POST' || !form || ![...form.keys()].length ? `${API}${path}` : `${API}${path}?${form}`
    const headers: Record<string, string> = {
      'authorization': `Bearer ${secretKey}`,
      'stripe-version': STRIPE_API_VERSION,
    }
    if (method === 'POST') headers['content-type'] = 'application/x-www-form-urlencoded'
    if (idempotencyKey) headers['idempotency-key'] = idempotencyKey
    const response = await fetchImpl(url, { method, headers, body: method === 'POST' && form ? form.toString() : undefined })
    const body = await response.json().catch(() => null) as { error?: { type?: string, code?: string, message?: string } } | null
    if (!response.ok) {
      // Stripe's message can name the object, never a secret; the key is not echoed back.
      throw new StripeError(response.status, body?.error?.type ?? null, body?.error?.code ?? null, body?.error?.message ?? `Stripe answered ${response.status}`)
    }
    return body as T
  }
}

// Whether a key may be used in this deploy: live keys only in production, so staging can never charge a card.
export function keyAllowed(secretKey: string, environment: string): boolean {
  if (secretKey.startsWith('sk_test_') || secretKey.startsWith('rk_test_')) return true
  if (secretKey.startsWith('sk_live_') || secretKey.startsWith('rk_live_')) return environment === 'production'
  return false
}

// The parts of Stripe's objects that billing reads. Stripe sends more; nothing else is relied on.
export interface StripePrice {
  id: string
  lookup_key: string | null
  unit_amount: number | null
  currency: string
  active: boolean
  recurring: { interval: string, interval_count: number } | null
}

export interface StripeSubscription {
  id: string
  customer: string
  status: string
  cancel_at_period_end: boolean
  cancel_at: number | null
  trial_end: number | null
  metadata: Record<string, string>
  default_payment_method: string | StripePaymentMethod | null
  items: { data: { id: string, price: StripePrice, current_period_start: number, current_period_end: number }[] }
}

export interface StripeCheckoutSession {
  id: string
  mode: 'payment' | 'setup' | 'subscription'
  status: 'open' | 'complete' | 'expired' | null
  payment_status: 'paid' | 'unpaid' | 'no_payment_required'
  customer: string | null
  customer_details: { email: string | null } | null
  subscription: string | null
  payment_intent: string | null
  client_reference_id: string | null
  metadata: Record<string, string> | null
  amount_total: number | null
  currency: string | null
  url: string | null
}

export interface StripePaymentMethod {
  id: string
  type: string
  card?: { brand: string, last4: string, exp_month: number, exp_year: number }
}

export interface StripeInvoice {
  id: string
  status: string | null
  created: number
  amount_paid: number
  amount_due: number
  total: number
  currency: string
  hosted_invoice_url: string | null
  metadata: Record<string, string> | null
  billing_reason: string | null
  // Since 2025-03-31.basil, where an invoice came from.
  parent?: { subscription_details?: { subscription: string | null } | null } | null
  lines?: { data: { description: string | null }[] }
}

export interface StripeEvent {
  id: string
  type: string
  created: number
  livemode: boolean
  data: { object: Record<string, unknown> & { id?: string } }
}

export interface StripeList<T> {
  data: T[]
  has_more: boolean
}

// The subscription an invoice belongs to, if any.
export function invoiceSubscription(invoice: StripeInvoice): string | null {
  return invoice.parent?.subscription_details?.subscription ?? null
}
