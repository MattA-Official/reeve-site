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
  for (const line of text.split('\n')) {
    const [code, comment] = splitComment(line)
    if (open) {
      open.body += ` ${code}`
      if (code.includes(']')) {
        const ids = idsInRaw(open.body)
        // Each line may carry its own name; they are not matched up across lines.
        if (ids?.length) add(open.key, ids, [])
        open = null
      }
      continue
    }
    const header = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*$/.exec(code)
    if (header) {
      table = header[1]!.replace(/"/g, '')
      continue
    }
    const pair = /^\s*([A-Za-z0-9_."-]+)\s*=\s*(.*?)\s*$/.exec(code)
    if (!pair) continue
    const key = [table, pair[1]!.replace(/"/g, '')].filter(Boolean).join('.')
    if (pair[2]!.startsWith('[') && !pair[2]!.includes(']')) {
      open = { key, body: pair[2]! }
      continue
    }
    const ids = idsInRaw(pair[2]!)
    if (ids?.length) add(key, ids, nameWords(comment))
  }
  return out
}

// A line split at its comment: the `#` that is outside any string. The comment is '' when there is none.
function splitComment(line: string): [string, string] {
  let quote: string | null = null
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!
    if (quote) {
      if (quote === '"' && c === '\\') i++
      else if (c === quote) quote = null
    }
    else if (c === '"' || c === '\'') quote = c
    else if (c === '#') return [line.slice(0, i), line.slice(i)]
  }
  return [line, '']
}

// Runs `edit` on the parts of a line's code that are outside strings, and keeps the strings as they are.
function outsideStrings(code: string, edit: (part: string) => string): string {
  let out = ''
  let from = 0
  let quote: string | null = null
  for (let i = 0; i < code.length; i++) {
    const c = code[i]!
    if (quote) {
      if (quote === '"' && c === '\\') i++
      else if (c === quote) {
        out += code.slice(from, i + 1)
        from = i + 1
        quote = null
      }
    }
    else if (c === '"' || c === '\'') {
      out += edit(code.slice(from, i))
      from = i
      quote = c
    }
  }
  return out + (quote ? code.slice(from) : edit(code.slice(from)))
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
  return text.split('\n').map((line) => {
    let [code, comment] = splitComment(line)
    for (const { from, to } of choices) {
      const swapped = outsideStrings(code, part => part.replace(new RegExp(`\\b${from.id}\\b`, 'g'), to.id))
      if (swapped === code) continue
      code = swapped
      if (!from.wasNamed || !comment) continue
      const mark = from.kind === 'role' ? '@' : '#'
      const body = comment.replace(/^#\s*/, '')
      const lead = comment.slice(0, comment.length - body.length)
      comment = lead + body.split(',').map((word) => {
        const trimmed = word.trim()
        return trimmed === from.wasNamed ? word.replace(trimmed, `${mark}${to.name}`) : word
      }).join(',')
    }
    return code + comment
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
