// Suspend a server (C7): stop its bot and issue no more leases. Its data and state are kept.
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
  const server = await knownServer(guild)
  if (server.suspendedAt) {
    setResponseStatus(event, 409)
    return { suspended: false }
  }
  const link = controlLink(event)
  // The runtime first: if it can't be reached, nothing is recorded and the operator tries again.
  await callRuntime(() => link.suspend(guild)).catch(runtimeFailure)
  const changed = await setSuspended(db, guild, true, actionBy(userId, reason))
  setResponseStatus(event, changed ? 200 : 409)
  return { suspended: changed }
})
