// Extends a server's free trial (C7) by moving the trial end on its Stripe subscription. The webhook writes
// the change, as it does every subscription change. Logged in admin_audit with the reason, once Stripe
// has taken it.
import { createError, defineEventHandler, getRouterParam, readBody } from 'nuxt/server'
import { db } from 'hub:db'
import { extendTrial, liveSubscription, MAX_TRIAL_EXTENSION_DAYS } from '../../../../../../../server/utils/billing'
import { audit } from '../../../../../../../server/utils/operator-store'
import { billingFailure, requireStripe } from '../../../../utils/billing-routes'
import { guildParam } from '../../../../utils/config-routes'
import { requireOperator } from '../../../../utils/dashboard-session'
import { actionBy, knownServer, reasonFrom } from '../../../../utils/operator-routes'

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const guild = guildParam(getRouterParam(event, 'guild'))
  const body = await readBody(event).catch(() => null) as { days?: unknown } | null
  const reason = reasonFrom(body)
  const days = body?.days
  if (!Number.isInteger(days) || (days as number) < 1 || (days as number) > MAX_TRIAL_EXTENSION_DAYS) throw createError({ status: 400, statusText: `Give 1 to ${MAX_TRIAL_EXTENSION_DAYS} days` })
  const call = requireStripe()
  await knownServer(guild)
  const current = await liveSubscription(db, guild)
  if (!current || current.subscription.status !== 'trialing') throw createError({ status: 409, statusText: 'Not in a trial', data: { error: 'not_trialing' } })
  let trialEndsAt: Date
  try {
    trialEndsAt = await extendTrial(call, current.subscription, days as number)
  }
  catch (error) {
    billingFailure(error)
  }
  await audit(db, `trial extend ${days} days`, guild, actionBy(userId, reason))
  return { trialEndsAt }
})
