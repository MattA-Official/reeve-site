// Back from Stripe Checkout (D5): checks with Stripe that the checkout was this person's, for this server,
// and finished, then tells the runtime about the server and answers with the link that adds the bot.
// The subscription is written the way the webhook writes it, read from Stripe (syncSubscription), so the
// server is on its trial before the bot joins, even if the webhook hasn't arrived yet. The webhook then
// writes the same row again.
import { db } from 'hub:db'
import { createError, defineEventHandler, readBody } from 'nuxt/server'
import { finishedPlanCheckout } from '../../../../../server/utils/billing'
import { meterSettings } from '../../../../../server/utils/meter-settings'
import { syncSubscription } from '../../../../../server/utils/stripe-webhook'
import { billingFailure, requireStripe } from '../../utils/billing-routes'
import { guildParam } from '../../utils/config-routes'
import { manageableNow, requireAccount } from '../../utils/dashboard-session'
import { provisionAndLink } from '../../utils/provision'

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event)
  const call = requireStripe()
  const body = await readBody(event).catch(() => null) as { guild?: unknown, session?: unknown } | null
  const guildId = guildParam(body?.guild)
  if (typeof body?.session !== 'string') throw createError({ status: 400, statusText: 'No checkout to finish. Start again from sign-up' })
  const guild = (await manageableNow(event, account)).find(candidate => candidate.id === guildId)
  if (!guild) throw createError({ status: 403, statusText: 'You do not manage this server' })
  try {
    const session = await finishedPlanCheckout(call, body.session, { guild: guild.id, accountId: account.userId })
    await syncSubscription(db, call, session.subscription, meterSettings(), new Date())
  }
  catch (error) {
    billingFailure(error)
  }
  return { installUrl: await provisionAndLink(event, guild.id, account.userId) }
})
