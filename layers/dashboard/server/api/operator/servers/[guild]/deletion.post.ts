// Start the 30 days before a server is deleted (C7). Only once nothing is paid for: a paid server must be
// cancelled in Stripe first. The daily lifecycle task removes it when the 30 days are up.
import { defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { requestDeletion } from '../../../../../../../server/utils/operator-store'
import { guildParam } from '../../../../utils/config-routes'
import { requireOperator } from '../../../../utils/dashboard-session'
import { actionBy, knownServer, reasonFrom } from '../../../../utils/operator-routes'

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const guild = guildParam(getRouterParam(event, 'guild'))
  const reason = reasonFrom(await readBody(event).catch(() => null))
  await knownServer(guild)
  const answer = await requestDeletion(db, guild, actionBy(userId, reason))
  setResponseStatus(event, answer === 'started' ? 202 : 409)
  return { deletion: answer }
})
