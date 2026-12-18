// Shared steps for the dashboard's billing routes (hosted build plan B2, D3).
import { createError, useRuntimeConfig } from 'nuxt/server'
import type { RequestEvent } from 'nuxt/schema'
import { db } from 'hub:db'
import { BillingError, payerOf } from '../../../../server/utils/billing'
import type { StripeCall } from '../../../../server/utils/stripe'
import { StripeError } from '../../../../server/utils/stripe'
import { billingStripe } from '../../../../server/utils/stripe-config'
import { requireManager } from './dashboard-session'

// The Stripe client, or 503 while payment isn't open in this deploy.
export function requireStripe(): StripeCall {
  const call = billingStripe()
  if (!call) throw createError({ status: 503, statusText: 'Payment is not open', data: { error: 'payment_closed' } })
  return call
}

// The site's own address, for Stripe to send people back to. Taken from the configured Discord redirect,
// never from the request's Host header, which a caller chooses.
export function siteOrigin(): string {
  const redirectUri = (useRuntimeConfig().discord as { redirectUri?: string } | undefined)?.redirectUri
  if (!redirectUri) throw createError({ status: 503, statusText: 'Sign-in is not set up' })
  return new URL(redirectUri).origin
}

// The person who pays for the server, checked with Discord that they still manage it. Billing is theirs
// alone: the card and receipts are their own, not the server's other managers'.
export async function requirePayer(event: RequestEvent, guild: string) {
  const { account, guild: manageable } = await requireManager(event, guild)
  if (await payerOf(db, guild) !== account.userId) throw createError({ status: 403, statusText: 'Only the person who pays can change billing', data: { error: 'not_payer' } })
  return { account, guild: manageable }
}

// For anyone reading the raw answer. The page words each reason from the locale file.
const BILLING_REFUSALS: Record<BillingError['reason'], string> = {
  price_missing: 'This plan or pack is not on sale yet',
  price_mismatch: 'The price in Stripe differs from the price shown, so nothing was charged',
  no_subscription: 'No plan to change',
  not_payer: 'Only the person who pays can change billing',
  same_plan: 'Already on this plan',
  ended: 'This plan has ended',
  unknown_plan: 'Choose a plan',
  unknown_pack: 'Choose a pack',
  session_mismatch: 'This checkout is for another server or person',
  session_open: 'This checkout is not finished',
}

// Billing and Stripe errors as answers the page words from the locale file. Stripe's own message is never
// passed on: it is written for developers.
export function billingFailure(error: unknown): never {
  if (error instanceof BillingError) {
    const status = { price_missing: 503, price_mismatch: 503, no_subscription: 409, not_payer: 403, same_plan: 409, ended: 409, unknown_plan: 400, unknown_pack: 400, session_mismatch: 400, session_open: 409 }[error.reason]
    throw createError({ status, statusText: BILLING_REFUSALS[error.reason], data: { error: error.reason } })
  }
  if (error instanceof StripeError) {
    console.error('billing: Stripe refused a call', { status: error.status, type: error.type, code: error.code })
    throw createError({ status: 502, statusText: 'Stripe did not respond. Nothing has changed', data: { error: 'stripe' } })
  }
  throw error
}
