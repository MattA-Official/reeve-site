// Learned triage's mode as the bot's config files write it (Warden ADR 0040): `[llm.triage] mode` in
// warden.toml, which warden.local.toml can replace. The site reads it to keep the owner's choice the
// owner's: only the server owner may move it away from off, and only once Reeve's operators allow
// screening for the server. The site reads the mode as written, not as it takes effect, so turning
// `llm.enabled` on later from Discord can't start screening that nobody chose here.
import { parse } from 'smol-toml'
import type { ConfigFiles } from './config-bundle'

export const TRIAGE_MODES = ['off', 'shadow', 'on'] as const
export type TriageMode = typeof TRIAGE_MODES[number]

// Discord IDs are written as bare integers, beyond what a JavaScript number holds exactly, so big
// integers are read as BigInt rather than refused.
const PARSE = { integersAsBigInt: 'asNeeded' } as const
const MAIN = 'warden.toml'
const LOCAL = 'warden.local.toml'

// The mode one file writes: undefined when it doesn't set one, null when the file can't be read or the
// value isn't a mode.
function modeIn(text: string | undefined): TriageMode | undefined | null {
  if (text === undefined) return undefined
  let table: unknown
  try {
    table = parse(text, PARSE)
  }
  catch {
    return null
  }
  const llm = (table as Record<string, unknown>).llm
  const triage = llm && typeof llm === 'object' ? (llm as Record<string, unknown>).triage : undefined
  const mode = triage && typeof triage === 'object' ? (triage as Record<string, unknown>).mode : undefined
  if (mode === undefined) return undefined
  return (TRIAGE_MODES as readonly unknown[]).includes(mode) ? mode as TriageMode : null
}

// The mode the files write, local file first. Off when neither sets one; null when either can't be read.
export function triageMode(files: ConfigFiles): TriageMode | null {
  const local = modeIn(files[LOCAL])
  const main = modeIn(files[MAIN])
  if (local === null || main === null) return null
  return local ?? main ?? 'off'
}

// What else learned triage needs before it reads anything, as the files write it: `llm.enabled` (the
// local file wins) and an admin-only forum for its cards, `channels.llm_admin_review`. Without
// `llm.enabled` the screen stays off; with it, the bot refuses a config that lacks the forum. `/config set` in Discord can also turn `llm.enabled` on; the
// site can't see that, so this only speaks for the files.
export type TriageNeed = 'llm_enabled' | 'admin_review_forum'

export function triageNeeds(files: ConfigFiles): TriageNeed[] {
  const read = (text: string | undefined): Record<string, unknown> => {
    if (text === undefined) return {}
    try {
      return parse(text, PARSE) as Record<string, unknown>
    }
    catch {
      return {}
    }
  }
  const main = read(files[MAIN])
  const local = read(files[LOCAL])
  const pick = (table: string, key: string): unknown => {
    const fromLocal = (local[table] as Record<string, unknown> | undefined)?.[key]
    return fromLocal !== undefined ? fromLocal : (main[table] as Record<string, unknown> | undefined)?.[key]
  }
  const needs: TriageNeed[] = []
  if (pick('llm', 'enabled') !== true) needs.push('llm_enabled')
  if (pick('channels', 'llm_admin_review') === undefined) needs.push('admin_review_forum')
  return needs
}

// Who may save files that write `next` when the live files write `previous`. Moving to shadow or on from
// anything else needs the owner, and the operators' switch. Off, or keeping the mode the bot already has,
// is anyone's who may save.
export type TriageGate = 'ok' | 'owner_only' | 'not_allowed'

export function triageGate(previous: TriageMode, next: TriageMode, isOwner: boolean, allowed: boolean): TriageGate {
  if (next === 'off' || next === previous) return 'ok'
  if (!allowed) return 'not_allowed'
  return isOwner ? 'ok' : 'owner_only'
}

// The files with the mode set to `mode`, changing only the line that sets it: in the local file if that is
// where it is set, otherwise in warden.toml (adding `[llm.triage]` at the end when there is none). Null when
// the text is laid out in a way this can't change safely; the person then edits it on the Configuration tab.
export function withTriageMode(files: ConfigFiles, mode: TriageMode): ConfigFiles | null {
  const name = modeIn(files[LOCAL]) !== undefined ? LOCAL : MAIN
  const text = files[name]
  if (text === undefined) return null
  const edited = setModeLine(text, mode)
  if (edited === null) return null
  const result = { ...files, [name]: edited }
  if (triageMode(result) !== mode) return null
  // The edit works on lines, so a header or mode line inside a multi-line string could be changed by
  // mistake. Refuse unless the file means exactly what it meant before, apart from the mode.
  return sameApartFromMode(text, edited) ? result : null
}

function withoutMode(text: string): string | null {
  let table: Record<string, unknown>
  try {
    table = parse(text, PARSE) as Record<string, unknown>
  }
  catch {
    return null
  }
  const llm = table.llm as Record<string, unknown> | undefined
  const triage = llm?.triage as Record<string, unknown> | undefined
  if (triage && typeof triage === 'object') {
    delete triage.mode
    if (Object.keys(triage).length === 0) delete llm!.triage
  }
  if (llm && typeof llm === 'object' && Object.keys(llm).length === 0) delete table.llm
  return JSON.stringify(table, (_key, value: unknown) => (typeof value === 'bigint' ? `${value}n` : value))
}

function sameApartFromMode(before: string, after: string): boolean {
  const a = withoutMode(before)
  return a !== null && a === withoutMode(after)
}

const HEADER = /^\s*\[\s*llm\s*\.\s*triage\s*\]\s*(#.*)?$/
const ANY_HEADER = /^\s*\[/
const MODE_LINE = /^(\s*)mode\s*=\s*("[^"\n]*"|'[^'\n]*')\s*(#.*)?$/

function setModeLine(text: string, mode: TriageMode): string | null {
  const newline = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex(line => HEADER.test(line))
  if (start === -1) {
    // No table yet. If the mode is set some other way (a dotted key or an inline table), adding a table
    // would clash: the check after this catches that and refuses.
    const body = text.length === 0 || text.endsWith('\n') ? text : text + newline
    return `${body}${newline}[llm.triage]${newline}mode = "${mode}"${newline}`
  }
  let end = lines.length
  for (let index = start + 1; index < lines.length; index++) {
    if (ANY_HEADER.test(lines[index]!)) {
      end = index
      break
    }
  }
  for (let index = start + 1; index < end; index++) {
    const match = MODE_LINE.exec(lines[index]!)
    if (match) {
      lines[index] = `${match[1]}mode = "${mode}"${match[3] ? ` ${match[3]}` : ''}`
      return lines.join(newline)
    }
  }
  lines.splice(start + 1, 0, `mode = "${mode}"`)
  return lines.join(newline)
}
