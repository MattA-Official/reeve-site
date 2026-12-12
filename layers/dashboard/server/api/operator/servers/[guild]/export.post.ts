// Queue an export of a server's data for the runtime to build (C7; R11 builds it).
import { defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { queueExport } from '../../../../../../../server/utils/operator-store'
import { guildParam } from '../../../../utils/config-routes'
import { requireOperator } from '../../../../utils/dashboard-session'
import { actionBy, knownServer, reasonFrom, refuseIfGone } from '../../../../utils/operator-routes'

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const guild = guildParam(getRouterParam(event, 'guild'))
  const reason = reasonFrom(await readBody(event).catch(() => null))
  refuseIfGone((await knownServer(guild)).state, false)
  const id = await queueExport(db, guild, actionBy(userId, reason))
  if (id === null) {
    setResponseStatus(event, 409)
    return { error: 'export_open' }
  }
  setResponseStatus(event, 201)
  return { export: id }
})
