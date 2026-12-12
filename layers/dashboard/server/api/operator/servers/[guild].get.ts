// One server's plan, usage, health and history for an operator (C7). Counts and states only.
import { createError, defineEventHandler, getRouterParam } from 'nuxt/server'
import { db } from 'hub:db'
import { serverOverview } from '../../../../../../server/utils/operator-store'
import { guildParam } from '../../../utils/config-routes'
import { requireOperator } from '../../../utils/dashboard-session'
import { actionBy } from '../../../utils/operator-routes'

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const guild = guildParam(getRouterParam(event, 'guild'))
  const overview = await serverOverview(db, guild, actionBy(userId, 'view'))
  if (!overview) throw createError({ status: 404, statusText: 'Not found' })
  return overview
})
