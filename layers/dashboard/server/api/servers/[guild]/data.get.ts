// A server's Data tab: its exports, how long the message log keeps messages, and whether removal has started
// (D4). Owner or Administrator, as for the configuration, since an export holds the server's records.
import { createError, defineEventHandler, getRouterParam } from 'nuxt/server'
import { db } from 'hub:db'
import { ownerData } from '../../../../../../server/utils/owner-data'
import { guildParam } from '../../../utils/config-routes'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  await requireManager(event, guild, 'admin')
  const data = await ownerData(db, guild)
  if (!data) throw createError({ status: 404, statusText: 'Not found' })
  return data
})
