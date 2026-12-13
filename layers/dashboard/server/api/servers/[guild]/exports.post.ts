// Ask for an export of a server's data (D4). The runtime builds it (R11). One at a time.
import { createError, defineEventHandler, getRouterParam, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { requestOwnerExport } from '../../../../../../server/utils/owner-data'
import { guildParam } from '../../../utils/config-routes'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const { account } = await requireManager(event, guild, 'admin')
  const answer = await requestOwnerExport(db, guild, account.userId, new Date())
  if ('refused' in answer) {
    if (answer.refused === 'gone') throw createError({ status: 404, statusText: 'Not found' })
    setResponseStatus(event, 409)
    return { error: answer.refused }
  }
  setResponseStatus(event, 201)
  return { export: answer.queued }
})
