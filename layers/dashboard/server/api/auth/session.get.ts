// Who is signed in, for the dashboard's pages. Never returns the token.
import { defineEventHandler } from 'nuxt/server'
import { currentSession, requireDashboard } from '../../utils/dashboard-session'
import { isSignedIn } from '../../utils/discord-auth'

export default defineEventHandler(async (event) => {
  requireDashboard(event)
  const session = await currentSession(event)
  if (!isSignedIn(session, Date.now())) return { signedIn: false as const }
  const { userId, name, avatar } = session
  return { signedIn: true as const, user: { id: userId, name, avatar } }
})
