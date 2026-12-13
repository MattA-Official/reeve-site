import { describe, expect, it } from 'vitest'
import { createGuildCache } from '../../layers/dashboard/server/utils/guild-cache'

const guilds = [{ id: '1', name: 'The Reading Room', owner: true, permissions: '0' }]

describe('the guild list cache', () => {
  it('keeps a list for a minute, for the same token only', () => {
    const cache = createGuildCache(60_000)
    cache.set('u', 'token', guilds as never, 1_000)
    expect(cache.get('u', 'token', 30_000)).toEqual(guilds)
    expect(cache.get('u', 'other token', 30_000)).toBeUndefined()
    // The wrong token dropped it.
    expect(cache.get('u', 'token', 30_000)).toBeUndefined()
  })

  it('forgets a list once it is a minute old, or when told to', () => {
    const cache = createGuildCache(60_000)
    cache.set('u', 'token', guilds as never, 1_000)
    expect(cache.get('u', 'token', 61_000)).toBeUndefined()
    cache.set('u', 'token', guilds as never, 1_000)
    cache.forget('u')
    expect(cache.get('u', 'token', 2_000)).toBeUndefined()
  })
})
