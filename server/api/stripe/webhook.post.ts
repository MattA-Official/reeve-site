// Stripe's webhook endpoint (hosted build plan B3). Checks the signature on the raw body before anything
// else, then hands the event to stripe-webhook.ts, the only writer of subscriptions and packs. Answers 200
// for an event already handled or one Reeve doesn't use, and 500 when handling failed, so Stripe retries.
import { db } from 'hub:db'
import type { StripeEvent } from '../../utils/stripe'
import { verifyStripeSignature } from '../../utils/stripe-signature'
import { handleStripeEvent, UnknownSubscription } from '../../utils/stripe-webhook'

// Stripe's events are a few kilobytes; anything far bigger is refused before it is hashed.
const MAX_BODY_BYTES = 256 * 1024

export default defineEventHandler(async (event) => {
  const config = stripeConfig()
  const call = billingStripe()
  // Not set up here: as if the route weren't there.
  if (!call || !config.webhookSecret) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  if (Number(getRequestHeader(event, 'content-length') ?? 0) > MAX_BODY_BYTES) throw createError({ statusCode: 413, statusMessage: 'Too large' })
  const raw = (await readRawBody(event, 'utf8')) ?? ''
  if (raw.length > MAX_BODY_BYTES) throw createError({ statusCode: 413, statusMessage: 'Too large' })
  if (!await verifyStripeSignature(raw, getRequestHeader(event, 'stripe-signature'), String(config.webhookSecret), Date.now())) {
    throw createError({ statusCode: 400, statusMessage: 'Bad signature' })
  }

  let stripeEvent: StripeEvent
  try {
    stripeEvent = JSON.parse(raw) as StripeEvent
  }
  catch {
    throw createError({ statusCode: 400, statusMessage: 'Send JSON' })
  }
  if (typeof stripeEvent?.id !== 'string' || typeof stripeEvent.type !== 'string' || !stripeEvent.data?.object) {
    throw createError({ statusCode: 400, statusMessage: 'Not an event' })
  }

  try {
    const outcome = await handleStripeEvent(db, call, stripeEvent, meterSettings(), new Date())
    return { received: true, outcome }
  }
  catch (error) {
    // The event ID and type only: Stripe's dashboard has the rest, and nothing about the payer is logged.
    const reason = error instanceof UnknownSubscription ? error.reason : 'error'
    console.error('stripe webhook: not handled', { event: stripeEvent.id, type: stripeEvent.type, reason })
    throw createError({ statusCode: 500, statusMessage: 'Not handled' })
  }
})
