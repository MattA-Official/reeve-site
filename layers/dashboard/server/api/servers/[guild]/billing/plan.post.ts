// Changes a server's plan (D3) in Stripe. Stripe prorates the difference; the webhook writes the change and
// moves the server, so the answer is 202 and the page says it may take a moment to show.
import { createError, defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { changePlan, liveSubscription } from '../../../../../../../server/utils/billing'
import { plansOnSale } from '../../../../../../../server/utils/plans'
import { guildParam } from '../../../../utils/config-routes'
import { billingFailure, requirePayer, requireStripe } from '../../../../utils/billing-routes'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const call = requireStripe()
  await requirePayer(event, guild)
  const body = await readBody(event).catch(() => null) as { plan?: unknown } | null
  const plan = (await plansOnSale(db)).find(candidate => candidate.key === body?.plan)
  if (!plan) throw createError({ status: 400, statusText: 'Choose a plan', data: { error: 'unknown_plan' } })
  const current = await liveSubscription(db, guild)
  if (!current) throw createError({ status: 409, statusText: 'No plan to change', data: { error: 'no_subscription' } })
  if (current.plan.key === plan.key) throw createError({ status: 409, statusText: 'Already on this plan', data: { error: 'same_plan' } })
  try {
    await changePlan(call, current.subscription, plan)
  }
  catch (error) {
    billingFailure(error)
  }
  setResponseStatus(event, 202)
  return { plan: plan.key }
})
