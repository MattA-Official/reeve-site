// Signs out: discards the sealed cookie and revokes the Discord token in it, so a copy of the cookie
// stops working too.
import { defineEventHandler, setResponseStatus, useRuntimeConfig } from 'nuxt/server'
import { currentSession, endDashboardSession, requireDashboard } from '../../utils/dashboard-session'
import { revokeToken } from '../../utils/discord-auth'

export default defineEventHandler(async (event) => {
  requireDashboard(event)
  const { accessToken } = await currentSession(event)
  const { clientId, clientSecret } = useRuntimeConfig().discord
  if (accessToken && clientId && clientSecret) await revokeToken({ clientId, clientSecret, token: accessToken })
  await endDashboardSession(event)
  setResponseStatus(event, 204)
  return null
})
