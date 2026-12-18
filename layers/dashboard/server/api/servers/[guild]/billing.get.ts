// A server's billing (D3): its plan, the plans and packs on sale, the packs it has left, and for the person
// who pays, the card on file and the server's receipts, read from Stripe each time. Other managers see the
// plan and packs only.
import { defineEventHandler, getRouterParam } from 'nuxt/server'
import { db } from 'hub:db'
import { accounts } from 'hub:db:schema'
import { eq } from 'drizzle-orm'
import { billingDetails, DRAFT_PACKS, liveSubscription, packsLeft, payerOf } from '../../../../../../server/utils/billing'
import { latestSubscription } from '../../../../../../server/utils/lifecycle'
import { plansOnSale } from '../../../../../../server/utils/plans'
import { billingStripe } from '../../../../../../server/utils/stripe-config'
import { guildParam } from '../../../utils/config-routes'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const { account } = await requireManager(event, guild)
  const now = new Date()
  const call = billingStripe()
  const isPayer = await payerOf(db, guild) === account.userId
  const latest = await latestSubscription(db, guild)
  const live = await liveSubscription(db, guild)
  const onSale = await plansOnSale(db)

  let details: Awaited<ReturnType<typeof billingDetails>> | null = null
  let detailsUnavailable = false
  if (call && isPayer) {
    const [row] = await db.select({ customer: accounts.stripeCustomerId }).from(accounts).where(eq(accounts.id, account.userId))
    if (row?.customer) {
      try {
        details = await billingDetails(call, { guild, customer: row.customer, subscriptionId: latest?.subscription.stripeSubscriptionId ?? null })
      }
      catch {
        // The page still shows the plan; it says the card and receipts couldn't be read just now.
        detailsUnavailable = true
      }
    }
  }

  return {
    paymentOpen: call !== null,
    isPayer,
    plan: latest && {
      key: latest.plan.key,
      monthlyPricePence: latest.plan.monthlyPricePence,
      monthlyUnits: latest.plan.monthlyUnits,
      status: latest.subscription.status,
      live: live !== null,
      trialEndsAt: latest.subscription.trialEndsAt,
      currentPeriodEnd: latest.subscription.currentPeriodEnd,
      cancelAtPeriodEnd: latest.subscription.cancelAtPeriodEnd,
    },
    plans: onSale.map(plan => ({ key: plan.key, memberLimit: plan.memberLimit >= Number.MAX_SAFE_INTEGER ? null : plan.memberLimit, monthlyUnits: plan.monthlyUnits, monthlyPricePence: plan.monthlyPricePence })),
    packs: DRAFT_PACKS,
    packsLeft: await packsLeft(db, guild, now),
    card: details?.card ?? null,
    invoices: details?.invoices ?? [],
    detailsUnavailable,
  }
})
