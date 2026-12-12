// Give a server extra screened messages, as a pack lasting 12 months (C7).
import { createError, defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { grantMessages, MAX_GRANT_UNITS } from '../../../../../../../server/utils/operator-store'
import { guildParam } from '../../../../utils/config-routes'
import { requireOperator } from '../../../../utils/dashboard-session'
import { actionBy, knownServer, reasonFrom, refuseIfGone } from '../../../../utils/operator-routes'

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const guild = guildParam(getRouterParam(event, 'guild'))
  const body = await readBody(event).catch(() => null) as { units?: unknown } | null
  const reason = reasonFrom(body)
  const units = body?.units
  if (!Number.isInteger(units) || (units as number) < 1 || (units as number) > MAX_GRANT_UNITS) throw createError({ status: 400, statusText: 'units' })
  refuseIfGone((await knownServer(guild)).state, true)
  const pack = await grantMessages(db, guild, units as number, actionBy(userId, reason))
  setResponseStatus(event, 201)
  return { pack }
})
