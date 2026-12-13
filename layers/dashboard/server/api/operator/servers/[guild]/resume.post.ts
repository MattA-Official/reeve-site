// Resume a server (C7): lift an operator's suspension and let leases be issued. The bot starts again only
// if the lifecycle doesn't keep it stopped (deletion started, or a cancelled server with no paid time left).
import { defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { lifecycleStops, setSuspended } from '../../../../../../../server/utils/operator-store'
import { callRuntime, controlLink } from '../../../../../../../server/utils/runtime'
import { guildParam, runtimeFailure } from '../../../../utils/config-routes'
import { requireOperator } from '../../../../utils/dashboard-session'
import { actionBy, knownServer, reasonFrom } from '../../../../utils/operator-routes'

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const guild = guildParam(getRouterParam(event, 'guild'))
  const reason = reasonFrom(await readBody(event).catch(() => null))
  const server = await knownServer(guild)
  if (!server.suspendedAt) {
    setResponseStatus(event, 409)
    return { resumed: false, botStarted: false }
  }
  const by = actionBy(userId, reason)
  const startBot = !await lifecycleStops(db, guild, server.state, by.now)
  // The runtime first: if it can't be reached, nothing is recorded and the operator tries again.
  if (startBot) {
    const link = controlLink(event)
    await callRuntime(() => link.resume(guild)).catch(runtimeFailure)
  }
  const changed = await setSuspended(db, guild, false, by)
  setResponseStatus(event, changed ? 200 : 409)
  return { resumed: changed, botStarted: changed && startBot }
})
