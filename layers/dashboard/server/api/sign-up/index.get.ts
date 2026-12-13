// What the sign-up page offers (D5): the servers the person owns or has Manage Server in, marking those
// Reeve already has, and the plans on sale. Payment isn't open, which the page says.
import { defineEventHandler } from 'nuxt/server'
import { db } from 'hub:db'
import { planSettings } from '../../../../../server/utils/meter-settings'
import { DRAFT_PLANS } from '../../../../../server/utils/plans'
import { signUpPlans, serversWithReeve } from '../../../../../server/utils/sign-up'
import { manageableNow, requireAccount } from '../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event)
  const guilds = await manageableNow(event, account)
  const withReeve = await serversWithReeve(db, guilds.map(guild => guild.id))
  return {
    servers: guilds.map(guild => ({ id: guild.id, name: guild.name, hasReeve: withReeve.has(guild.id), removed: withReeve.get(guild.id) === 'removed' })),
    plans: signUpPlans(planSettings() ?? DRAFT_PLANS),
    paymentOpen: false,
  }
})
