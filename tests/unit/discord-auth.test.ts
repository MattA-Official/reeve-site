import { describe, expect, it, vi } from 'vitest'
import {
  authorizeUrl, DEFAULT_RETURN, DiscordError, exchangeCode, isSignedIn, manageableGuilds, maySignIn, newState, parseAllowedUsers, revokeToken, safeReturnPath, statesMatch,
} from '../../layers/dashboard/server/utils/discord-auth'

describe('the Discord authorise link', () => {
  it('asks only for identify and guilds, with the state', () => {
    const url = new URL(authorizeUrl({ clientId: '123', redirectUri: 'https://reeve.invalid/api/auth/callback', state: 'abc' }))
    expect(url.origin + url.pathname).toBe('https://discord.com/oauth2/authorize')
    expect(url.searchParams.get('scope')).toBe('identify guilds')
    expect(url.searchParams.get('state')).toBe('abc')
    expect(url.searchParams.get('response_type')).toBe('code')
  })

  it('makes a new, long state each time', () => {
    const a = newState()
    expect(a).toMatch(/^[\w-]{43}$/)
    expect(newState()).not.toBe(a)
  })

  it('matches a state only when it is exactly the one given', () => {
    expect(statesMatch('abc', 'abc')).toBe(true)
    expect(statesMatch('abc', 'abd')).toBe(false)
    expect(statesMatch('abc', 'ab')).toBe(false)
    expect(statesMatch(undefined, 'abc')).toBe(false)
    expect(statesMatch('abc', ['abc'])).toBe(false)
  })
})

describe('where sign-in returns to', () => {
  it('keeps a path on this site', () => {
    expect(safeReturnPath('/dashboard/servers?tab=usage')).toBe('/dashboard/servers?tab=usage')
  })

  it.each(['https://evil.example/', '//evil.example/', '/\\evil.example', 'dashboard', '', undefined, 42])('refuses %s', (value) => {
    expect(safeReturnPath(value)).toBe(DEFAULT_RETURN)
  })
})

describe('which servers a person may manage', () => {
  it('counts owners, Manage Server and Administrator, and no one else', () => {
    const guilds = [
      { id: '1', name: 'Owned', owner: true, permissions: '0' },
      { id: '2', name: 'Manage', permissions: String(1n << 5n) },
      { id: '3', name: 'Admin', permissions: String(1n << 3n) },
      { id: '4', name: 'Member', permissions: String((1n << 10n) | (1n << 40n)) },
      { id: '5', name: 'Broken', permissions: 'not a number' },
    ]
    expect(manageableGuilds(guilds)).toEqual([
      { id: '1', name: 'Owned', isOwner: true, isAdmin: true },
      { id: '2', name: 'Manage', isOwner: false, isAdmin: false },
      { id: '3', name: 'Admin', isOwner: false, isAdmin: true },
    ])
  })
})

describe('a signed-in session', () => {
  it('needs a user, a token and time left on it', () => {
    const now = 1_000
    expect(isSignedIn({ userId: '1', accessToken: 't', tokenExpiresAt: 2_000 }, now)).toBe(true)
    expect(isSignedIn({ userId: '1', accessToken: 't', tokenExpiresAt: 1_000 }, now)).toBe(false)
    expect(isSignedIn({ accessToken: 't', tokenExpiresAt: 2_000 }, now)).toBe(false)
    expect(isSignedIn({}, now)).toBe(false)
  })
})

describe('swapping the code for a token', () => {
  const options = { clientId: 'id', clientSecret: 'secret', redirectUri: 'https://reeve.invalid/api/auth/callback', code: 'code', now: 1_000 }
  const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }))

  it('returns the token and when it runs out', async () => {
    const fetcher = answer(200, { access_token: 'token', expires_in: 60, scope: 'guilds identify' })
    expect(await exchangeCode(options, fetcher)).toEqual({ accessToken: 'token', expiresAt: 61_000 })
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(String(init.body)).toContain('grant_type=authorization_code')
  })

  it('refuses a token missing a scope', async () => {
    await expect(exchangeCode(options, answer(200, { access_token: 'token', expires_in: 60, scope: 'identify' }))).rejects.toBeInstanceOf(DiscordError)
  })

  it('refuses when Discord says no', async () => {
    await expect(exchangeCode(options, answer(400, { error: 'invalid_grant' }))).rejects.toBeInstanceOf(DiscordError)
  })
})

describe('who may sign in for now', () => {
  it('reads a JSON array or a comma-separated list of Discord IDs', () => {
    expect(parseAllowedUsers(['123456789012345678', ' 223456789012345678 '])).toEqual(new Set(['123456789012345678', '223456789012345678']))
    expect(parseAllowedUsers('123456789012345678, 223456789012345678')).toEqual(new Set(['123456789012345678', '223456789012345678']))
  })

  it('lets no one in when the list is empty, malformed or a number', () => {
    expect(parseAllowedUsers('').size).toBe(0)
    expect(parseAllowedUsers(undefined).size).toBe(0)
    expect(parseAllowedUsers('admin,12').size).toBe(0)
    expect(parseAllowedUsers(Number.MAX_SAFE_INTEGER).size).toBe(0)
  })
})

describe('revoking a token', () => {
  it('sends the access token to Discord\'s revoke endpoint', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 200 }))
    expect(await revokeToken({ clientId: 'id', clientSecret: 'secret', token: 'token' }, fetcher)).toBe(true)
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://discord.com/api/v10/oauth2/token/revoke')
    expect(String(init.body)).toContain('token=token')
  })

  it('never throws when Discord is unreachable', async () => {
    const fetcher = vi.fn(async () => {
      throw new Error('offline')
    })
    expect(await revokeToken({ clientId: 'id', clientSecret: 'secret', token: 'token' }, fetcher)).toBe(false)
  })
})

describe('maySignIn', () => {
  const me = '123456789012345678'
  const other = '223456789012345678'

  it('lets in only listed people when the allowlist is set, even with sign-up open', () => {
    expect(maySignIn(me, [me], false)).toBe(true)
    expect(maySignIn(other, [me], false)).toBe(false)
    expect(maySignIn(other, [me], true)).toBe(false)
    expect(maySignIn(other, me, 'true')).toBe(false)
  })

  it('lets everyone in with an empty allowlist only where sign-up is open', () => {
    expect(maySignIn(other, [], true)).toBe(true)
    expect(maySignIn(other, '', 'true')).toBe(true)
    expect(maySignIn(other, [], false)).toBe(false)
    expect(maySignIn(other, '', 'false')).toBe(false)
    expect(maySignIn(other, undefined, undefined)).toBe(false)
  })

  it('lets no one in when a list was set but holds no valid ID, even with sign-up open', () => {
    expect(maySignIn(other, ['12345'], true)).toBe(false)
    expect(maySignIn(other, 'admin, 12', 'true')).toBe(false)
    expect(maySignIn(other, Number.MAX_SAFE_INTEGER, true)).toBe(false)
    expect(maySignIn(other, [' ', ''], true)).toBe(true)
  })
})
