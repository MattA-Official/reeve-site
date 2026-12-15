// The configuration form's request to make a channel, checked before it goes to the runtime. The bot
// checks names, tags and its permissions again.
import type { NewChannel } from '../../../../server/utils/runtime'
import { SNOWFLAKE } from '../../../../server/utils/internal-link'

const KINDS = ['text', 'forum', 'category'] as const

export function parseNewChannel(body: unknown): { channel: Omit<NewChannel, 'admin' | 'adminName'> } | { problem: string } {
  if (!body || typeof body !== 'object') return { problem: 'body' }
  const b = body as Record<string, unknown>
  if (!KINDS.includes(b.kind as typeof KINDS[number])) return { problem: 'kind' }
  if (typeof b.name !== 'string' || b.name.trim() === '' || b.name.length > 100) return { problem: 'name' }
  const parent = b.parent ?? null
  if (parent !== null && (typeof parent !== 'string' || !SNOWFLAKE.test(parent))) return { problem: 'parent' }
  const staffOnly = b.staffOnly ?? []
  if (!Array.isArray(staffOnly) || staffOnly.length > 50 || !staffOnly.every(r => typeof r === 'string' && SNOWFLAKE.test(r))) return { problem: 'staffOnly' }
  const tags = b.tags ?? []
  if (!Array.isArray(tags) || tags.length > 20 || !tags.every(t => typeof t === 'string' && t.trim() !== '' && t.length <= 20)) return { problem: 'tags' }
  if (b.kind !== 'forum' && tags.length > 0) return { problem: 'tags' }
  return {
    channel: {
      kind: b.kind as NewChannel['kind'],
      name: b.name.trim(),
      parent: parent as string | null,
      staffOnly: staffOnly as string[],
      tags: tags as string[],
    },
  }
}
