// Resume a server (C7): start its bot again and let leases be issued.
import { defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { setSuspended } from '../../../../../../../server/utils/operator-store'
import { callRuntime, controlLink } from '../../../../../../../server/utils/runtime'
import { guildParam, runtimeFailure } from '../../../../utils/config-routes'
import { requireOperator } from '../../../../utils/dashboard-session'
import { actionBy, knownServer, reasonFrom } from '../../../../utils/operator-routes'

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const guild = guildParam(getRouterParam(event, 'guild'))
  const reason = reasonFrom(await readBody(event).catch(() => null))
  await knownServer(guild)
  const link = controlLink(event)
  // The runtime first: if it can't be reached, nothing is recorded and the operator tries again.
  await callRuntime(() => link.resume(guild)).catch(runtimeFailure)
  const changed = await setSuspended(db, guild, false, actionBy(userId, reason))
  setResponseStatus(event, changed ? 200 : 409)
  return { resumeed: changed }
})
