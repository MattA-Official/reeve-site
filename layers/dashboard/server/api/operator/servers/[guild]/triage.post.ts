// Let a server's owner turn learned triage on, or stop letting them (Warden ADR 0040). Body:
// { allowed: boolean, reason }. Stopping doesn't turn off a server already screening.
import { createError, defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { setTriageAllowed } from '../../../../../../../server/utils/operator-store'
import { guildParam } from '../../../../utils/config-routes'
import { requireOperator } from '../../../../utils/dashboard-session'
import { actionBy, knownServer, reasonFrom, refuseIfGone } from '../../../../utils/operator-routes'

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const guild = guildParam(getRouterParam(event, 'guild'))
  const body = await readBody(event).catch(() => null) as { allowed?: unknown } | null
  if (typeof body?.allowed !== 'boolean') throw createError({ status: 400, statusText: 'allowed' })
  const reason = reasonFrom(body)
  const server = await knownServer(guild)
  if (body.allowed) refuseIfGone(server.state, true)
  const changed = await setTriageAllowed(db, guild, body.allowed, actionBy(userId, reason))
  setResponseStatus(event, changed ? 200 : 409)
  return { allowed: body.allowed, changed }
})
