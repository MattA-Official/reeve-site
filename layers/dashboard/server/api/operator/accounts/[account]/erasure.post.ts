// Erases a dashboard account when its person asks (the privacy page: kept "until you ask us to delete
// it"): the account row, which servers it manages, and its customer at Stripe (server/utils/account-erasure.ts).
// Refused while the account pays for a running plan. The audit row keeps the reason, not the account's ID,
// and is written in the same batch as the erasure. Write the reason without the person's ID or details
// (for example "erasure request by email, 19 Dec"): the audit log is kept.
import { createError, defineEventHandler, getRouterParam, readBody } from 'nuxt/server'
import { db } from 'hub:db'
import { eraseAccount } from '../../../../../../../server/utils/account-erasure'
import { audit } from '../../../../../../../server/utils/operator-store'
import { StripeError } from '../../../../../../../server/utils/stripe'
import { requireOperator } from '../../../../utils/dashboard-session'
import { actionBy, reasonFrom } from '../../../../utils/operator-routes'

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const account = getRouterParam(event, 'account') ?? ''
  if (!/^\d{17,20}$/.test(account)) throw createError({ status: 400, statusText: 'Give a Discord user ID' })
  const reason = reasonFrom(await readBody(event).catch(() => null))
  const by = actionBy(userId, reason)
  let outcome
  try {
    outcome = await eraseAccount(db, billingStripe(), account, batch => [audit(batch, 'erase account', null, by)])
  }
  catch (error) {
    if (error instanceof StripeError) throw createError({ status: 502, statusText: 'Stripe did not respond. Nothing has changed', data: { error: 'stripe' } })
    throw error
  }
  if (outcome === 'no_account') throw createError({ status: 404, statusText: 'No such account' })
  if (outcome === 'live_plan') throw createError({ status: 409, statusText: 'This account pays for a running plan. Cancel it first', data: { error: outcome } })
  if (outcome === 'stripe_unavailable') throw createError({ status: 503, statusText: 'Stripe is not set up here, so its customer can\'t be deleted', data: { error: outcome } })
  return { erased: true }
})
