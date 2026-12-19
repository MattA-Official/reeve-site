// The dashboard's sealed-cookie sessions, on Nuxt's own session helpers (sealed with a secret derived from
// NUXT_APP_SECRET). Nothing about a session is stored on the server.
//
// Nuxt's session helpers take the web-standard event that only `nuxt/server`'s defineEventHandler gives,
// so every dashboard route imports its helpers from `nuxt/server`, not the h3 auto-imports.
import { clearSession, createError, getCookie, useRuntimeConfig, useSession } from 'nuxt/server'
import type { RequestEvent } from 'nuxt/schema'
import { eq } from 'drizzle-orm'
import { db } from 'hub:db'
import { accounts, servers } from 'hub:db:schema'
import { recordManagerCheck } from './account-store'
import { guildCache } from './guild-cache'
import type { DashboardSession, DiscordGuild, ManageableGuild, SignInState } from './discord-auth'
import { DiscordError, fetchGuilds, isSignedIn, manageableGuilds, parseAllowedUsers, SESSION_COOKIE, SESSION_MAX_AGE, SIGN_IN_COOKIE, SIGN_IN_MAX_AGE } from './discord-auth'

const sessionConfig = { name: SESSION_COOKIE, maxAge: SESSION_MAX_AGE }
// The sign-in cookie must come back on Discord's redirect, a top-level navigation from another site, so it
// is SameSite=Lax (the default), which allows exactly that and nothing else cross-site.
const signInConfig = { name: SIGN_IN_COOKIE, maxAge: SIGN_IN_MAX_AGE }

// Every dashboard route answers 404 while the dashboard is off, as if it weren't there.
export function requireDashboard(_event: RequestEvent) {
  const config = useRuntimeConfig()
  if (!config.dashboard.enabled) throw createError({ status: 404, statusText: 'Not found' })
  return config
}

export function dashboardSession(event: RequestEvent) {
  return useSession<DashboardSession>(event, sessionConfig)
}

// The signed-in session, read without creating one: Nuxt's helpers seal a new cookie when there is none,
// and a visitor who never signs in should never be given one.
export async function currentSession(event: RequestEvent): Promise<DashboardSession> {
  if (!getCookie(event, SESSION_COOKIE)) return {}
  return (await dashboardSession(event)).data
}

export function signInSession(event: RequestEvent) {
  return useSession<SignInState>(event, signInConfig)
}

export function endSignIn(event: RequestEvent) {
  return clearSession(event, signInConfig)
}

export function endDashboardSession(event: RequestEvent) {
  return clearSession(event, sessionConfig)
}

// The signed-in person, or 401. A session whose Discord token has run out counts as signed out.
export async function requireAccount(event: RequestEvent): Promise<Required<DashboardSession>> {
  requireDashboard(event)
  const session = await currentSession(event)
  if (!isSignedIn(session, Date.now())) {
    if (session.userId) await endDashboardSession(event)
    throw createError({ status: 401, statusText: 'Sign in with Discord' })
  }
  // An erased account's cookie still opens until it expires; the account row is gone, so it signs out.
  const [account] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.id, session.userId))
  if (!account) {
    await endDashboardSession(event)
    throw createError({ status: 401, statusText: 'Sign in with Discord' })
  }
  return session
}

// The servers the person owns or has Manage Server in. Reads (GET) may use the list Discord gave in the last
// minute; anything that changes something asks Discord now. A refused token ends the session.
export async function manageableNow(event: RequestEvent, account: Required<DashboardSession>): Promise<ManageableGuild[]> {
  return manageableGuilds((await guildsOf(event, account, false)).guilds)
}

// `fresh` forces a new answer from Discord on a GET too: use it for any read that hands over records, such
// as an export download (R11), not only a page's summary.
async function guildsOf(event: RequestEvent, account: Required<DashboardSession>, fresh: boolean): Promise<{ guilds: DiscordGuild[], fresh: boolean }> {
  const now = Date.now()
  if (!fresh && event.req.method === 'GET') {
    const cached = guildCache.get(account.userId, account.accessToken, now)
    if (cached) {
      event.res.headers.append('server-timing', 'discord;desc="cached"')
      return { guilds: cached, fresh: false }
    }
  }
  let guilds: DiscordGuild[]
  try {
    guilds = await fetchGuilds(account.accessToken)
  }
  catch (error) {
    guildCache.forget(account.userId)
    if (error instanceof DiscordError && error.status === 401) {
      await endDashboardSession(event)
      throw createError({ status: 401, statusText: 'Sign in with Discord' })
    }
    throw createError({ status: 502, statusText: 'Discord did not answer' })
  }
  event.res.headers.append('server-timing', `discord;dur=${Date.now() - now}`)
  guildCache.set(account.userId, account.accessToken, guilds, Date.now())
  return { guilds, fresh: true }
}

// Whether the person owns or has Manage Server in the server, and that Reeve knows the server. Changes ask
// Discord now; reads may use the last minute's answer (guild-cache.ts). The cached row in server_managers
// is never enough on its own.
// `admin` also needs owner or Administrator: the config routes use it.
export async function requireManager(event: RequestEvent, serverId: string, level: 'manage' | 'admin' = 'manage', options: { fresh?: boolean } = {}): Promise<{ account: Required<DashboardSession>, guild: ManageableGuild }> {
  const account = await requireAccount(event)
  // Both at once: the D1 read and the Discord call are each a round trip.
  const [[known], { guilds, fresh }] = await Promise.all([
    db.select({ id: servers.id }).from(servers).where(eq(servers.id, serverId)),
    guildsOf(event, account, options.fresh ?? false),
  ])
  if (!known) throw createError({ status: 404, statusText: 'Not found' })

  const guild = manageableGuilds(guilds).find(candidate => candidate.id === serverId)
  if (fresh) await recordManagerCheck(db, account.userId, serverId, guild, new Date())
  if (!guild) throw createError({ status: 403, statusText: 'You do not manage this server' })
  if (level === 'admin' && !guild.isAdmin) throw createError({ status: 403, statusText: 'Only the owner or an Administrator can change the bot' })
  return { account, guild }
}

// Reeve's own operators (C7). Anyone else, signed in or not, gets 404: the operator routes don't admit
// they exist.
export async function requireOperator(event: RequestEvent): Promise<Required<DashboardSession>> {
  requireDashboard(event)
  const session = await currentSession(event)
  const operators = parseAllowedUsers(useRuntimeConfig().dashboard.operators)
  if (!isSignedIn(session, Date.now()) || !operators.has(session.userId)) throw createError({ status: 404, statusText: 'Not found' })
  return session
}
