// Copying a config between servers (Warden ADR 0041): names written beside IDs, a check of pasted text
// for IDs this server doesn't have, and a .zip of the files. Sharing is a plain copy of the files; nothing
// here filters what is shared.

export interface NamedChannel { id: string, name: string }
export interface NamedRole { id: string, name: string }
export interface Names { channels: NamedChannel[], roles: NamedRole[] }

const ID = /^\d{17,20}$/
const IDS = /^\[\s*(?:\d{17,20}\s*,\s*)*(?:\d{17,20}\s*,?\s*)?\]$/

// The IDs in a value as TOML text: one ID, or a list of them on one line. Null for anything else.
export function idsInRaw(raw: string): string[] | null {
  const text = raw.trim()
  if (ID.test(text)) return [text]
  if (IDS.test(text)) return text.match(/\d{17,20}/g) ?? []
  return null
}

// The comment to write beside a value of IDs: `#tickets`, or `@Mods, @Admins`. Null when none of them is
// known here, so a name left from the value before is taken away rather than left wrong.
export function idNote(raw: string, names: Names | null): string | null {
  const ids = idsInRaw(raw)
  if (!ids || !names) return null
  const words = ids.map(id => nameOf(id, names)).filter((word): word is string => word !== null)
  return words.length === ids.length && words.length ? words.join(', ') : null
}

function nameOf(id: string, names: Names): string | null {
  const channel = names.channels.find(c => c.id === id)
  if (channel) return `#${channel.name}`
  const role = names.roles.find(r => r.id === id)
  return role ? `@${role.name}` : null
}

export type IdKind = 'channel' | 'role'

export interface ForeignId {
  id: string
  // Where it is: the table and key, such as `channels.appeals_forum` or `staff.roles.mods.roles`.
  key: string
  // The name written beside it in the pasted text, with its # or @, or null when there was none.
  wasNamed: string | null
  kind: IdKind
}

// IDs in a file's text that this server has neither as a channel nor as a role, read from `key = ID` and
// `key = [ID, ID]` lines. The names come from the comment after the value when there is one name per ID.
export function foreignIds(text: string, names: Names): ForeignId[] {
  const known = new Set([...names.channels.map(c => c.id), ...names.roles.map(r => r.id)])
  const out: ForeignId[] = []
  const seen = new Set<string>()
  const add = (key: string, ids: string[], words: string[]) => ids.forEach((id, index) => {
    if (known.has(id) || seen.has(id)) return
    seen.add(id)
    const wasNamed = words.length === ids.length ? words[index]! : null
    const kind: IdKind = wasNamed ? (wasNamed.startsWith('@') ? 'role' : 'channel') : /role/i.test(key) ? 'role' : 'channel'
    out.push({ id, key, wasNamed, kind })
  })
  let table = ''
  // A list written over several lines: its key and what it holds so far, until its closing bracket.
  let open: { key: string, body: string } | null = null
  let inString: string | null = null
  for (const line of text.split('\n')) {
    const startsInString = inString !== null
    const scanned = scan(line, inString)
    inString = scanned.open
    const { code, bare, comment } = joined(scanned.parts)
    if (open) {
      open.body += ` ${bare}`
      if (bare.includes(']')) {
        const ids = idsInRaw(open.body)
        // Each line may carry its own name; they are not matched up across lines.
        if (ids?.length) add(open.key, ids, [])
        open = null
      }
      continue
    }
    // A line that goes on from a multi-line string holds no key of its own.
    if (startsInString) continue
    const header = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*$/.exec(code)
    if (header) {
      table = header[1]!.replace(/"/g, '')
      continue
    }
    const pair = /^\s*([A-Za-z0-9_."-]+)\s*=\s*(.*?)\s*$/.exec(code)
    if (!pair) continue
    const key = [table, pair[1]!.replace(/"/g, '')].filter(Boolean).join('.')
    if (/=\s*\[[^\]]*$/.test(bare)) {
      open = { key, body: pair[2]! }
      continue
    }
    const ids = idsInRaw(pair[2]!)
    if (ids?.length) add(key, ids, nameWords(comment))
  }
  return out
}

interface Part { text: string, kind: 'code' | 'string' | 'comment' }

// A line in its parts: code, strings and the comment. `open` is the delimiter of a multi-line string the
// line starts inside (""" or '''), and the result's `open` is the one it ends inside, or null.
function scan(line: string, open: string | null): { parts: Part[], open: string | null } {
  const parts: Part[] = []
  let from = 0
  const push = (kind: Part['kind'], to: number) => {
    if (to > from) parts.push({ text: line.slice(from, to), kind })
    from = to
  }
  let quote = open
  let i = 0
  while (i < line.length) {
    const c = line[i]!
    if (quote) {
      if (quote.startsWith('"') && c === '\\') i += 2
      else if (line.startsWith(quote, i)) {
        let end = i + quote.length
        // A multi-line string may end with one or two of its own quotes just before the delimiter.
        while (quote.length === 3 && end < line.length && line[end] === c && end - i < 5) end++
        push('string', end)
        i = end
        quote = null
      }
      else i++
      continue
    }
    if (c === '#') {
      push('code', i)
      push('comment', line.length)
      return { parts, open: null }
    }
    if (c === '"' || c === '\'') {
      push('code', i)
      quote = line.startsWith(c.repeat(3), i) ? c.repeat(3) : c
      i += quote.length
      continue
    }
    i++
  }
  push(quote ? 'string' : 'code', line.length)
  return { parts, open: quote?.length === 3 ? quote : null }
}

// The code with its strings, the code with each string emptied (so brackets in strings don't count), and the
// comment.
function joined(parts: Part[]): { code: string, bare: string, comment: string } {
  let code = ''
  let bare = ''
  let comment = ''
  for (const part of parts) {
    if (part.kind === 'comment') comment += part.text
    else {
      code += part.text
      bare += part.kind === 'string' ? '""' : part.text
    }
  }
  return { code, bare, comment }
}

// The names in a comment such as `# #tickets` or `# @Mods, @Admins`, each with its # or @.
function nameWords(comment: string): string[] {
  return comment.replace(/^#\s*/, '').split(',').map(word => word.trim()).filter(word => /^[#@]./.test(word))
}

export interface Suggestion { id: string, name: string, match: 'same' | 'closest' | null }

// What to offer in place of an unknown ID: this server's channels or roles, the best match first. The
// best is a channel or role with the same name, or the closest one, or none when nothing is close.
export function suggestions(foreign: ForeignId, names: Names): Suggestion[] {
  const pool = foreign.kind === 'role' ? names.roles : names.channels
  const wanted = foreign.wasNamed ? plain(foreign.wasNamed.slice(1)) : ''
  const scored = pool.map(item => ({ item, score: wanted ? closeness(wanted, plain(item.name)) : 0 }))
  const best = scored.reduce<{ item: NamedChannel, score: number } | null>((top, next) => (next.score > (top?.score ?? 0) ? next : top), null)
  const list: Suggestion[] = pool.map(item => ({ id: item.id, name: item.name, match: null }))
  if (!best || best.score < 0.5) return list
  const match = best.score === 1 ? 'same' : 'closest'
  return [{ id: best.item.id, name: best.item.name, match }, ...list.filter(s => s.id !== best.item.id)]
}

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

// 1 for the same name, down to 0 for nothing in common: by edit distance against the longer name, or by
// how much of the shorter one the two start with.
function closeness(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  const longer = Math.max(a.length, b.length)
  const byEdits = 1 - distance(a, b) / longer
  // A shared start counts for more than edits: `mods` is closer to `moderators` than its distance says.
  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++
  const byStart = prefix >= 3 ? 0.9 * prefix / Math.min(a.length, b.length) : 0
  return Math.max(0, byEdits, Math.min(byStart, 0.9))
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    row = next
  }
  return row[b.length]!
}

// Puts this server's IDs in place of the pasted ones, outside strings and comments, and the new names
// in place of the old ones in the comment beside each. Only a whole name in that comment is replaced, so
// `#mod` leaves `#mod-log` alone, and text in strings is never touched.
export function remapIds(text: string, choices: { from: ForeignId, to: Suggestion }[]): string {
  let inString: string | null = null
  return text.split('\n').map((line) => {
    const scanned = scan(line, inString)
    inString = scanned.open
    const parts = scanned.parts
    for (const { from, to } of choices) {
      const pattern = new RegExp(`\\b${from.id}\\b`, 'g')
      let swapped = false
      for (const part of parts) {
        if (part.kind !== 'code') continue
        const next = part.text.replace(pattern, to.id)
        if (next === part.text) continue
        part.text = next
        swapped = true
      }
      const comment = parts.find(part => part.kind === 'comment')
      if (!swapped || !from.wasNamed || !comment) continue
      const mark = from.kind === 'role' ? '@' : '#'
      const body = comment.text.replace(/^#\s*/, '')
      const lead = comment.text.slice(0, comment.text.length - body.length)
      comment.text = lead + body.split(',').map((word) => {
        const trimmed = word.trim()
        // A function, so a $ in the name is written as it is.
        return trimmed === from.wasNamed ? word.replace(trimmed, () => `${mark}${to.name}`) : word
      }).join(',')
    }
    return parts.map(part => part.text).join('')
  }).join('\n')
}

// A .zip of the files, stored without compression: they are a few kilobytes of text, and a zip of that
// kind needs nothing beyond this. Paths keep their folders (rules/public.toml).
export function zipFiles(files: Record<string, string>, at: Date = new Date()): Uint8Array {
  const encoder = new TextEncoder()
  const time = ((at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1)) & 0xFFFF
  const date = (((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate()) & 0xFFFF
  const local: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const name of Object.keys(files).sort()) {
    const path = encoder.encode(name)
    const data = encoder.encode(files[name])
    const crc = crc32(data)
    const head = new DataView(new ArrayBuffer(30))
    head.setUint32(0, 0x04034B50, true)
    head.setUint16(4, 20, true)
    // Bit 11: the name is UTF-8.
    head.setUint16(6, 0x0800, true)
    head.setUint16(8, 0, true)
    head.setUint16(10, time, true)
    head.setUint16(12, date, true)
    head.setUint32(14, crc, true)
    head.setUint32(18, data.length, true)
    head.setUint32(22, data.length, true)
    head.setUint16(26, path.length, true)
    head.setUint16(28, 0, true)
    local.push(new Uint8Array(head.buffer), path, data)
    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014B50, true)
    entry.setUint16(4, 20, true)
    entry.setUint16(6, 20, true)
    entry.setUint16(8, 0x0800, true)
    entry.setUint16(10, 0, true)
    entry.setUint16(12, time, true)
    entry.setUint16(14, date, true)
    entry.setUint32(16, crc, true)
    entry.setUint32(20, data.length, true)
    entry.setUint32(24, data.length, true)
    entry.setUint16(28, path.length, true)
    entry.setUint32(42, offset, true)
    central.push(new Uint8Array(entry.buffer), path)
    offset += 30 + path.length + data.length
  }
  const size = central.reduce((sum, part) => sum + part.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054B50, true)
  const count = Object.keys(files).length
  end.setUint16(8, count, true)
  end.setUint16(10, count, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  const parts = [...local, ...central, new Uint8Array(end.buffer)]
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let position = 0
  for (const part of parts) {
    out.set(part, position)
    position += part.length
  }
  return out
}

let table: Uint32Array | undefined
function crc32(data: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  let crc = 0xFFFFFFFF
  for (const byte of data) crc = table[(crc ^ byte) & 0xFF]! ^ (crc >>> 8)
  return (crc ^ 0xFFFFFFFF) >>> 0
}
