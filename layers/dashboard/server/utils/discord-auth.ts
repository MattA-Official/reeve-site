// Discord sign-in for the dashboard: the OAuth2 steps and the rules about who may manage a server, kept
// apart from the routes so they can be tested without Discord.
//
// Scopes are `identify` (who you are) and `guilds` (which servers you are in, with your permissions there).
// No email, no `guilds.members.read`, no bot scope: adding Reeve to a server is a separate step.

export const DISCORD_API = 'https://discord.com/api/v10'
export const DISCORD_AUTHORIZE = 'https://discord.com/oauth2/authorize'
export const SCOPES = ['identify', 'guilds'] as const

// Discord permission bits that let someone manage a server's settings.
const ADMINISTRATOR = 1n << 3n
const MANAGE_GUILD = 1n << 5n

export interface DiscordUser {
  id: string
  username: string
  global_name?: string | null
  avatar?: string | null
}

export interface DiscordGuild {
  id: string
  name: string
  owner?: boolean
  // A decimal string, because the bits don't fit in a JavaScript number.
  permissions?: string
}

export interface ManageableGuild {
  id: string
  name: string
  isOwner: boolean
  // Owner or Administrator. Reading or replacing the bot's config needs this, not just Manage Server.
  isAdmin: boolean
}

export interface DiscordToken {
  accessToken: string
  // When the token stops working, in milliseconds since the epoch.
  expiresAt: number
}

// What the session cookie holds. Sealed, so the browser can't read or change it. The access token is kept
// so that sensitive actions can ask Discord again whether the person still manages the server.
export type DashboardSession = {
  userId?: string
  name?: string
  avatar?: string | null
  accessToken?: string
  tokenExpiresAt?: number
  signedInAt?: number
}

// What the short-lived sign-in cookie holds between leaving for Discord and coming back.
export type SignInState = {
  state?: string
  returnTo?: string
}

export const SESSION_COOKIE = 'reeve-session'
export const SIGN_IN_COOKIE = 'reeve-sign-in'
// A signed-in session lasts at most a week, and never longer than Discord's token.
export const SESSION_MAX_AGE = 7 * 24 * 60 * 60
// The person has ten minutes to approve on Discord.
export const SIGN_IN_MAX_AGE = 10 * 60
export const DEFAULT_RETURN = '/dashboard'

export function authorizeUrl(options: { clientId: string, redirectUri: string, state: string }): string {
  const url = new URL(DISCORD_AUTHORIZE)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', options.clientId)
  url.searchParams.set('redirect_uri', options.redirectUri)
  url.searchParams.set('scope', SCOPES.join(' '))
  url.searchParams.set('state', options.state)
  url.searchParams.set('prompt', 'none')
  return url.toString()
}

// 32 random bytes, URL-safe.
export function newState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// Compares without stopping at the first difference, so timing says nothing about the expected value.
export function statesMatch(expected: string | undefined, received: unknown): boolean {
  if (!expected || typeof received !== 'string' || received.length !== expected.length) return false
  let difference = 0
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ received.charCodeAt(i)
  return difference === 0
}

// Only a path on this site: never another host, and never a protocol-relative or backslash trick.
export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return DEFAULT_RETURN
  try {
    const url = new URL(value, 'https://reeve.invalid')
    if (url.host !== 'reeve.invalid') return DEFAULT_RETURN
    return url.pathname + url.search
  }
  catch {
    return DEFAULT_RETURN
  }
}

// The servers this person may manage in Reeve: those they own, or where they have Manage Server or
// Administrator. The same rule Discord uses for adding a bot.
export function manageableGuilds(guilds: DiscordGuild[]): ManageableGuild[] {
  return guilds.flatMap((guild) => {
    const permissions = permissionBits(guild.permissions)
    const isOwner = guild.owner === true
    const isAdmin = isOwner || (permissions & ADMINISTRATOR) !== 0n
    if (!isAdmin && (permissions & MANAGE_GUILD) === 0n) return []
    return [{ id: guild.id, name: guild.name, isOwner, isAdmin }]
  })
}

function permissionBits(value: string | undefined): bigint {
  try {
    return BigInt(value ?? '0')
  }
  catch {
    return 0n
  }
}

// A list of Discord user IDs, such as NUXT_DASHBOARD_ALLOWED_USERS or NUXT_DASHBOARD_OPERATORS.
// The value is a JSON array of strings on Workers, or a comma-separated string. A number is refused: an
// ID that has been through a JavaScript number may no longer be the same ID.
export function parseAllowedUsers(value: unknown): Set<string> {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : []
  return new Set(items.filter((id): id is string => typeof id === 'string').map(id => id.trim()).filter(id => /^\d{17,20}$/.test(id)))
}

// Who may sign in. A non-empty allowlist (NUXT_DASHBOARD_ALLOWED_USERS) lets in only the people on it,
// wherever the site runs. An empty one lets everyone in only where sign-up is open, which the build sets
// on a launched production alone (launch.ts); on staging, locally and in CI an empty list lets no one in,
// so a lost variable never opens a test deploy. A list that was set but holds no valid ID lets no one in
// either, so a mistyped list never opens a restricted launch. Anyone turned away is refused before
// anything about them is stored.
export function maySignIn(userId: string, allowedUsers: unknown, openSignUp: unknown): boolean {
  const allowed = parseAllowedUsers(allowedUsers)
  if (allowed.size > 0) return allowed.has(userId)
  if (listWasSet(allowedUsers)) return false
  return openSignUp === true || openSignUp === 'true'
}

// Whether a list variable holds anything at all, valid or not.
function listWasSet(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(item => String(item ?? '').trim() !== '')
  if (typeof value === 'string') return value.split(',').some(item => item.trim() !== '')
  return value !== undefined && value !== null && value !== ''
}

export function displayName(user: DiscordUser): string {
  return user.global_name || user.username
}

// Whether the session is signed in with a token Discord still accepts.
export function isSignedIn(session: DashboardSession, now: number): session is Required<DashboardSession> {
  return Boolean(session.userId && session.accessToken && session.tokenExpiresAt && session.tokenExpiresAt > now)
}

export class DiscordError extends Error {
  constructor(readonly status: number, step: string) {
    super(`Discord answered ${status} to ${step}`)
  }
}

type Fetch = typeof fetch

export async function exchangeCode(
  options: { clientId: string, clientSecret: string, redirectUri: string, code: string, now: number },
  fetcher: Fetch = fetch,
): Promise<DiscordToken> {
  const response = await fetcher(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: options.code,
      redirect_uri: options.redirectUri,
      client_id: options.clientId,
      client_secret: options.clientSecret,
    }),
  })
  if (!response.ok) throw new DiscordError(response.status, 'the code exchange')
  const body = await response.json() as { access_token?: unknown, expires_in?: unknown, scope?: unknown }
  if (typeof body.access_token !== 'string' || typeof body.expires_in !== 'number') throw new DiscordError(response.status, 'the code exchange')
  // Refuse a token without the scopes the dashboard needs, in case the person edited the request.
  const granted = typeof body.scope === 'string' ? body.scope.split(' ') : []
  if (!SCOPES.every(scope => granted.includes(scope))) throw new DiscordError(403, 'the scopes granted')
  return { accessToken: body.access_token, expiresAt: options.now + body.expires_in * 1000 }
}

// Tells Discord the token is finished with, so a copy of the session cookie stops working with it.
// Best effort: signing out on this site doesn't wait on Discord.
export async function revokeToken(
  options: { clientId: string, clientSecret: string, token: string },
  fetcher: Fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetcher(`${DISCORD_API}/oauth2/token/revoke`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        token: options.token,
        token_type_hint: 'access_token',
        client_id: options.clientId,
        client_secret: options.clientSecret,
      }),
    })
    return response.ok
  }
  catch {
    return false
  }
}

async function discordGet<T>(path: string, accessToken: string, fetcher: Fetch): Promise<T> {
  const response = await fetcher(`${DISCORD_API}${path}`, { headers: { authorization: `Bearer ${accessToken}` } })
  if (!response.ok) throw new DiscordError(response.status, path)
  return await response.json() as T
}

export function fetchUser(accessToken: string, fetcher: Fetch = fetch): Promise<DiscordUser> {
  return discordGet<DiscordUser>('/users/@me', accessToken, fetcher)
}

export function fetchGuilds(accessToken: string, fetcher: Fetch = fetch): Promise<DiscordGuild[]> {
  return discordGet<DiscordGuild[]>('/users/@me/guilds', accessToken, fetcher)
}
