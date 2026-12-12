import { expect, test } from '@playwright/test'

// Discord sign-in on the built server, up to the point where Discord would take over. Desktop project only.

test('starting sign-in sends the person to Discord with a state kept in a sealed cookie', async ({ request }) => {
  const response = await request.get('/api/auth/discord?returnTo=/dashboard', { maxRedirects: 0 })
  expect(response.status()).toBe(302)
  const location = new URL(response.headers().location ?? '')
  expect(location.origin + location.pathname).toBe('https://discord.com/oauth2/authorize')
  expect(location.searchParams.get('scope')).toBe('identify guilds')
  expect(location.searchParams.get('state')).toMatch(/^[\w-]{43}$/)

  const cookie = response.headers()['set-cookie'] ?? ''
  expect(cookie).toMatch(/^reeve-sign-in=/)
  expect(cookie).toMatch(/HttpOnly/i)
  expect(cookie).toMatch(/SameSite=Lax/i)
  // Sealed: the state isn't readable in the cookie.
  expect(cookie).not.toContain(location.searchParams.get('state'))
})

test('a callback with a state this browser was not given signs no one in', async ({ request }) => {
  await request.get('/api/auth/discord', { maxRedirects: 0 })
  const response = await request.get('/api/auth/callback?code=x&state=forged', { maxRedirects: 0 })
  expect(response.status()).toBe(302)
  expect(response.headers().location).toBe('/dashboard?signIn=expired')
  expect(response.headers()['set-cookie'] ?? '').not.toMatch(/reeve-session=[^;]/)

  const session = await request.get('/api/auth/session')
  expect(await session.json()).toEqual({ signedIn: false })
})

test('asking who is signed in gives a visitor no cookie', async ({ request }) => {
  const response = await request.get('/api/auth/session')
  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ signedIn: false })
  expect(response.headers()['set-cookie']).toBeUndefined()
  expect(response.headers()['cache-control']).toBe('no-store')
})

test('another site cannot sign someone out', async ({ request }) => {
  const crossSite = await request.post('/api/auth/sign-out', { headers: { 'sec-fetch-site': 'cross-site' } })
  expect(crossSite.status()).toBe(403)
  const sameSite = await request.post('/api/auth/sign-out', { headers: { 'sec-fetch-site': 'same-origin' } })
  expect(sameSite.status()).toBe(204)
})

test('the sign-in return path never leaves the site', async ({ request }) => {
  await request.get('/api/auth/discord?returnTo=//evil.example/', { maxRedirects: 0 })
  const response = await request.get('/api/auth/callback?error=access_denied&state=forged', { maxRedirects: 0 })
  expect(response.headers().location).toBe('/dashboard?signIn=expired')
})

test('checking the session often never stops someone signing in', async ({ request }) => {
  // Pages check the session on every load; only starting sign-in and the callback are rate limited.
  for (let i = 0; i < 25; i++) expect((await request.get('/api/auth/session')).status()).toBe(200)
  const start = await request.get('/api/auth/discord', { maxRedirects: 0 })
  expect(start.status()).toBe(302)
})
