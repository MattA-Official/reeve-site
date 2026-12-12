// Signs out by discarding the sealed cookie. The Discord token in it stops being usable from this site;
// it expires on Discord's side by itself.
import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { endDashboardSession, requireDashboard } from '../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  requireDashboard(event)
  await endDashboardSession(event)
  setResponseStatus(event, 204)
  return null
})
