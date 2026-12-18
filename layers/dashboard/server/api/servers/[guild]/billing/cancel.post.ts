// Cancels a server's plan at the end of the paid period, or keeps it ({ cancel: false }) if that is taken
// back before then (D3). The webhook writes the change.
import { createError, defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { liveSubscription, setCancelAtPeriodEnd } from '../../../../../../../server/utils/billing'
import { guildParam } from '../../../../utils/config-routes'
import { billingFailure, requirePayer, requireStripe } from '../../../../utils/billing-routes'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const call = requireStripe()
  await requirePayer(event, guild)
  const body = await readBody(event).catch(() => null) as { cancel?: unknown } | null
  if (typeof body?.cancel !== 'boolean') throw createError({ status: 400, statusText: 'Say whether to cancel' })
  const current = await liveSubscription(db, guild)
  if (!current) throw createError({ status: 409, statusText: 'No plan to cancel', data: { error: 'no_subscription' } })
  try {
    await setCancelAtPeriodEnd(call, current.subscription, body.cancel)
  }
  catch (error) {
    billingFailure(error)
  }
  setResponseStatus(event, 202)
  return { cancelAtPeriodEnd: body.cancel, endsAt: current.subscription.currentPeriodEnd }
})
