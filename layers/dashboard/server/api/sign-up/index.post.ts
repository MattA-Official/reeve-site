// Sign a server up (D5): checks with Discord that the person manages it and writes it as `onboarding`.
// - With payment open: answers with a Stripe Checkout address. The card is taken there, the trial starts,
//   and the runtime is told about the server only once Stripe confirms (sign-up/complete).
// - Without (no Stripe key in this deploy): the stand-in from before payment was built. The runtime is told
//   at once and the answer is the link that adds the bot. Never on production, which refuses instead.
import { createError, defineEventHandler, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { liveSubscription, startPlanCheckout } from '../../../../../server/utils/billing'
import { planSettings } from '../../../../../server/utils/meter-settings'
import { DRAFT_PLANS, plansOnSale } from '../../../../../server/utils/plans'
import { registerServer } from '../../../../../server/utils/sign-up'
import { billingStripe, freeStandInAllowed } from '../../../../../server/utils/stripe-config'
import { billingFailure, siteOrigin } from '../../utils/billing-routes'
import { guildParam } from '../../utils/config-routes'
import { manageableNow, requireAccount } from '../../utils/dashboard-session'
import { discordClientId, provisionAndLink } from '../../utils/provision'

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event)
  const body = await readBody(event).catch(() => null) as { guild?: unknown, plan?: unknown } | null
  const guildId = guildParam(body?.guild)
  const call = billingStripe()
  if (!call && !freeStandInAllowed()) throw createError({ status: 503, statusText: 'Payment is not open', data: { error: 'payment_closed' } })
  // With payment open, only a plan the database has on sale can be bought; the stand-in checks config.
  const onSale = call ? await plansOnSale(db) : []
  const keys = call ? onSale.map(plan => plan.key) : (planSettings() ?? DRAFT_PLANS).map(plan => plan.key)
  if (typeof body?.plan !== 'string' || !keys.includes(body.plan)) throw createError({ status: 400, statusText: 'Choose a plan' })
  const guild = (await manageableNow(event, account)).find(candidate => candidate.id === guildId)
  if (!guild) throw createError({ status: 403, statusText: 'You do not manage this server' })
  discordClientId()
  const answer = await registerServer(db, guild, account.userId, new Date())
  if (answer === 'taken' || answer === 'removed') {
    setResponseStatus(event, 409)
    return { error: answer }
  }

  if (!call) {
    const url = await provisionAndLink(event, guild.id, account.userId)
    setResponseStatus(event, answer === 'registered' ? 201 : 200)
    return { installUrl: url }
  }

  // Already paying (a second tab, or back from Stripe twice): nothing more to buy, so straight to adding it.
  if (await liveSubscription(db, guild.id)) {
    return { installUrl: await provisionAndLink(event, guild.id, account.userId) }
  }
  const plan = onSale.find(candidate => candidate.key === body.plan)!
  const back = `${siteOrigin()}/dashboard/add?server=${guild.id}`
  try {
    const checkout = await startPlanCheckout(call, db, {
      guild: guild.id,
      accountId: account.userId,
      plan,
      // Stripe fills in {CHECKOUT_SESSION_ID} itself.
      urls: { success: `${back}&checkout={CHECKOUT_SESSION_ID}`, cancel: `${back}&plan=${plan.key}&cancelled=1` },
      now: new Date(),
    })
    return { checkoutUrl: checkout.url }
  }
  catch (error) {
    billingFailure(error)
  }
})
