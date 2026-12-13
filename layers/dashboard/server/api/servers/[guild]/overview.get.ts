// One server's plan, this period's screened messages and its health, for a manager of the server (D1).
import { createError, defineEventHandler, getRouterParam } from 'nuxt/server'
import { db } from 'hub:db'
import { ownerOverview } from '../../../../../../server/utils/owner-store'
import { guildParam } from '../../../utils/config-routes'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  await requireManager(event, guild)
  const overview = await ownerOverview(db, guild, new Date())
  if (!overview) throw createError({ status: 404, statusText: 'Not found' })
  return overview
})
