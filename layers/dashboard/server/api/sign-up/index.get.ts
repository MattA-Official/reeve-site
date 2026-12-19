// What the sign-up page offers (D5): the servers the person owns or has Manage Server in, marking those
// Reeve already has and those that would start without a free trial (they had a plan before), the plans
// on sale, whether payment is open in this deploy, and, while it isn't, whether the free stand-in may be
// used (never on production).
import { defineEventHandler } from 'nuxt/server'
import { inArray } from 'drizzle-orm'
import { db } from 'hub:db'
import { subscriptions } from 'hub:db:schema'
import { planSettings } from '../../../../../server/utils/meter-settings'
import { DRAFT_PLANS, plansOnSale } from '../../../../../server/utils/plans'
import { signUpPlans, serversWithReeve } from '../../../../../server/utils/sign-up'
import { billingStripe, freeStandInAllowed } from '../../../../../server/utils/stripe-config'
import { manageableNow, requireAccount } from '../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event)
  const guilds = await manageableNow(event, account)
  const ids = guilds.map(guild => guild.id)
  const withReeve = await serversWithReeve(db, ids)
  const paidBefore = new Set(ids.length
    ? (await db.select({ id: subscriptions.serverId }).from(subscriptions).where(inArray(subscriptions.serverId, ids))).map(row => row.id)
    : [])
  // With payment open, the plans Stripe checkout sells: the ones the database has on sale.
  const call = billingStripe()
  const plans = call
    ? (await plansOnSale(db)).map(plan => ({ key: plan.key, memberLimit: plan.memberLimit >= Number.MAX_SAFE_INTEGER ? null : plan.memberLimit, monthlyUnits: plan.monthlyUnits, monthlyPricePence: plan.monthlyPricePence }))
    : signUpPlans(planSettings() ?? DRAFT_PLANS)
  return {
    servers: guilds.map(guild => ({ id: guild.id, name: guild.name, hasReeve: withReeve.has(guild.id), removed: withReeve.get(guild.id) === 'removed', trial: !paidBefore.has(guild.id) })),
    plans,
    paymentOpen: call !== null,
    standIn: call === null && freeStandInAllowed(),
  }
})
