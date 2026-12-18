// Buys a top-up (D3): starts a one-off Stripe Checkout and answers with its address. The webhook adds the
// pack once Stripe says it is paid.
import { createError, defineEventHandler, getRouterParam, readBody } from 'nuxt/server'
import { db } from 'hub:db'
import { DRAFT_PACKS, liveSubscription, startPackCheckout } from '../../../../../../../server/utils/billing'
import { guildParam } from '../../../../utils/config-routes'
import { billingFailure, requirePayer, requireStripe, siteOrigin } from '../../../../utils/billing-routes'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const call = requireStripe()
  const { account } = await requirePayer(event, guild)
  const body = await readBody(event).catch(() => null) as { pack?: unknown } | null
  const pack = DRAFT_PACKS.find(candidate => candidate.key === body?.pack)
  if (!pack) throw createError({ status: 400, statusText: 'Choose a pack', data: { error: 'unknown_pack' } })
  // A pack tops up a plan, so a server needs one that is still running.
  if (!await liveSubscription(db, guild)) throw createError({ status: 409, statusText: 'No plan to top up', data: { error: 'no_subscription' } })
  const back = `${siteOrigin()}/dashboard/billing?server=${guild}`
  try {
    return await startPackCheckout(call, db, { guild, accountId: account.userId, pack, urls: { success: `${back}&paid=pack`, cancel: back } })
  }
  catch (error) {
    billingFailure(error)
  }
})
