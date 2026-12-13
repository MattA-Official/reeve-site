// Find a server by guild ID or part of its name (C7).
import { createError, defineEventHandler, getQuery } from 'nuxt/server'
import { db } from 'hub:db'
import { findServers } from '../../../../../server/utils/operator-store'
import { requireOperator } from '../../utils/dashboard-session'
import { actionBy } from '../../utils/operator-routes'

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const query = getQuery(event).q
  if (typeof query !== 'string' || query.trim().length < 2 || query.length > 100) throw createError({ status: 400, statusText: 'q' })
  return { servers: await findServers(db, query, actionBy(userId, `search: ${query.trim()}`)) }
})
