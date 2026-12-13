// A short memory of each person's Discord server list, so moving between dashboard pages doesn't ask
// Discord every time (Discord's /users/@me/guilds is the slowest call a page makes). It lives in the
// Worker's memory only, for one isolate, and is used for reads: every change asks Discord again, and so
// does any GET that hands over records (requireManager's `fresh`, for the R11 export download). Sign-out
// forgets the person's list.
import type { DiscordGuild } from './discord-auth'

export const GUILD_CACHE_MS = 60_000
const MAX_ENTRIES = 500

interface Entry { token: string, at: number, guilds: DiscordGuild[] }

export function createGuildCache(maxAgeMs = GUILD_CACHE_MS) {
  const entries = new Map<string, Entry>()
  return {
    // The list fetched for this person with this token in the last minute, or undefined.
    get(userId: string, token: string, now: number): DiscordGuild[] | undefined {
      const entry = entries.get(userId)
      if (!entry) return undefined
      if (entry.token !== token || now - entry.at >= maxAgeMs || now < entry.at) {
        entries.delete(userId)
        return undefined
      }
      return entry.guilds
    },
    set(userId: string, token: string, guilds: DiscordGuild[], now: number) {
      entries.delete(userId)
      if (entries.size >= MAX_ENTRIES) {
        const oldest = entries.keys().next().value
        if (oldest !== undefined) entries.delete(oldest)
      }
      entries.set(userId, { token, at: now, guilds })
    },
    forget(userId: string) {
      entries.delete(userId)
    },
  }
}

export const guildCache = createGuildCache()
