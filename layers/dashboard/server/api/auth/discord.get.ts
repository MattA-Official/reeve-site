// Starts Discord sign-in: remembers a random state in a short-lived sealed cookie, then sends the person
// to Discord to approve.
import { createError, defineEventHandler, getQuery, sendRedirect } from 'nuxt/server'
import { requireDashboard, signInSession } from '../../utils/dashboard-session'
import { authorizeUrl, newState, safeReturnPath } from '../../utils/discord-auth'

export default defineEventHandler(async (event) => {
  const config = requireDashboard(event)
  const { clientId, redirectUri } = config.discord
  if (!clientId || !redirectUri) throw createError({ status: 503, statusText: 'Sign-in is not set up' })

  const state = newState()
  const session = await signInSession(event)
  await session.update({ state, returnTo: safeReturnPath(getQuery(event).returnTo) })
  return sendRedirect(event, authorizeUrl({ clientId, redirectUri, state }), 302)
})
