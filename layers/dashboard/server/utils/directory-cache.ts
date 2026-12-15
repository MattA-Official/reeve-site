// Each server's channels and roles for the configuration form's pickers (warden ADR 0041), kept for a
// minute per server so moving between sections doesn't ask Discord again. Making a channel forgets the
// server's entry, so the new channel shows at once.
import type { Directory } from '../../../../server/utils/runtime'

export const DIRECTORY_CACHE_MS = 60_000

export function createDirectoryCache(maxAgeMs = DIRECTORY_CACHE_MS, maxEntries = 500) {
  const entries = new Map<string, { at: number, directory: Directory }>()
  return {
    get(guild: string, now: number): Directory | undefined {
      const hit = entries.get(guild)
      if (!hit) return undefined
      if (now - hit.at >= maxAgeMs) {
        entries.delete(guild)
        return undefined
      }
      return hit.directory
    },
    set(guild: string, directory: Directory, now: number) {
      // A small, bounded map: the oldest entry goes first.
      if (entries.size >= maxEntries && !entries.has(guild)) entries.delete(entries.keys().next().value as string)
      entries.set(guild, { at: now, directory })
    },
    forget(guild: string) {
      entries.delete(guild)
    },
  }
}

export const directoryCache = createDirectoryCache()
