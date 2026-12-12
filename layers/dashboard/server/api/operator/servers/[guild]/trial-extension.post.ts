// Extending a trial changes the trial end on the Stripe subscription, and only the Stripe webhook writes
// subscriptions here. Until billing (B1–B3) exists, this answers 501 so nobody thinks it worked.
import { createError, defineEventHandler } from 'nuxt/server'
import { requireOperator } from '../../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  await requireOperator(event)
  throw createError({ status: 501, statusText: 'Trials are extended through Stripe, which is not connected yet' })
})
