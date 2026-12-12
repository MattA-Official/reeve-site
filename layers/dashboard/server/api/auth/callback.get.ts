// Where Discord sends the person back. Checks the state, swaps the code for a token, reads who they are
// and which servers they manage, records the sign-in and seals the session. Logs nothing about the person.
import { createError, defineEventHandler, getQuery, sendRedirect } from 'nuxt/server'
import { db } from 'hub:db'
import { recordSignIn } from '../../utils/account-store'
import { dashboardSession, endSignIn, requireDashboard, signInSession } from '../../utils/dashboard-session'
import type { DiscordGuild, DiscordToken, DiscordUser } from '../../utils/discord-auth'
import { displayName, exchangeCode, parseAllowedUsers, revokeToken, fetchGuilds, fetchUser, manageableGuilds, safeReturnPath, statesMatch } from '../../utils/discord-auth'

export default defineEventHandler(async (event) => {
  const config = requireDashboard(event)
  const { clientId, clientSecret, redirectUri } = config.discord
  if (!clientId || !clientSecret || !redirectUri) throw createError({ status: 503, statusText: 'Sign-in is not set up' })

  const signIn = await signInSession(event)
  const { state: expected, returnTo } = signIn.data
  await endSignIn(event)

  const query = getQuery(event)
  const back = safeReturnPath(returnTo)
  const failed = (reason: string) => sendRedirect(event, `${back}${back.includes('?') ? '&' : '?'}signIn=${reason}`, 302)

  // The state must be the one this browser was given, or the request didn't start here.
  if (!statesMatch(expected, query.state)) return failed('expired')
  // The person pressed Cancel on Discord.
  if (query.error || typeof query.code !== 'string') return failed('cancelled')

  const now = Date.now()
  let token: DiscordToken
  let user: DiscordUser
  let guilds: DiscordGuild[]
  try {
    token = await exchangeCode({ clientId, clientSecret, redirectUri, code: query.code, now })
    ;[user, guilds] = await Promise.all([fetchUser(token.accessToken), fetchGuilds(token.accessToken)])
  }
  catch {
    return failed('discord')
  }

  // Only listed people may sign in for now. Anyone else is turned away before anything about them is
  // stored, and the token Discord just gave is handed back.
  if (!parseAllowedUsers(config.dashboard.allowedUsers).has(user.id)) {
    await revokeToken({ clientId, clientSecret, token: token.accessToken })
    return failed('closed')
  }

  await recordSignIn(db, user.id, manageableGuilds(guilds), new Date(now))

  // A fresh session on every sign-in, so nothing from before carries over.
  const session = await dashboardSession(event)
  await session.clear()
  await session.update({
    userId: user.id,
    name: displayName(user),
    avatar: user.avatar ?? null,
    accessToken: token.accessToken,
    tokenExpiresAt: Math.min(token.expiresAt, now + 7 * 24 * 60 * 60 * 1000),
    signedInAt: now,
  })
  return sendRedirect(event, back, 302)
})
