// Opens Stripe's customer portal (D3) for the person who pays, to change their card and see invoices.
// Answers with the portal's address; the page goes there.
import { createError, defineEventHandler, getRouterParam } from 'nuxt/server'
import { db } from 'hub:db'
import { accounts } from 'hub:db:schema'
import { eq } from 'drizzle-orm'
import { portalUrl } from '../../../../../../../server/utils/billing'
import { stripeConfig } from '../../../../../../../server/utils/stripe-config'
import { guildParam } from '../../../../utils/config-routes'
import { billingFailure, requirePayer, requireStripe, siteOrigin } from '../../../../utils/billing-routes'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const call = requireStripe()
  const { account } = await requirePayer(event, guild)
  const [row] = await db.select({ customer: accounts.stripeCustomerId }).from(accounts).where(eq(accounts.id, account.userId))
  if (!row?.customer) throw createError({ status: 409, statusText: 'Nothing paid yet', data: { error: 'no_subscription' } })
  try {
    return { url: await portalUrl(call, row.customer, `${siteOrigin()}/dashboard/billing?server=${guild}`, stripeConfig().portalConfiguration) }
  }
  catch (error) {
    billingFailure(error)
  }
})
