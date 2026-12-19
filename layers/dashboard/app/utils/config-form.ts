// What the Configuration tab's form knows about Warden's files (Warden ADR 0041): which settings each
// section shows, how to read them from the text, and what changed between two versions. The files stay
// the truth: the form reads them here with smol-toml and writes single values back through Warden's own
// edit (useConfigChecker), which keeps comments and layout.
import { parse } from 'smol-toml'

// Discord IDs are bare integers, beyond what a JavaScript number holds exactly.
const PARSE = { integersAsBigInt: 'asNeeded' } as const

export type Table = Record<string, unknown>

// The main file as a table, or null when it can't be read (the TOML view shows why).
export function readToml(text: string | undefined): Table | null {
  if (!text?.trim()) return {}
  try {
    return parse(text, PARSE) as Table
  }
  catch {
    return null
  }
}

function at(table: Table | null, path: string[]): unknown {
  let here: unknown = table
  for (const step of path) {
    if (!here || typeof here !== 'object' || Array.isArray(here)) return undefined
    here = (here as Table)[step]
  }
  return here
}

// An ID as the form shows it: a string, or null for unset and for the 0 the example files use.
export function idOf(value: unknown): string | null {
  if (typeof value === 'bigint' || typeof value === 'number') return value > 0 ? String(value) : null
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) return value
  return null
}

export function idsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.map(idOf).filter((id): id is string => id !== null) : []
}

// TOML text for one ID and for a list of IDs, as the edit writes them.
export const idRaw = (id: string) => id
export const idsRaw = (ids: string[]) => `[${ids.join(', ')}]`
export const stringRaw = (value: string) => JSON.stringify(value)
export const stringsRaw = (values: string[]) => `[${values.map(v => JSON.stringify(v)).join(', ')}]`

// ---- Channels ---------------------------------------------------------------------------------------

export type ChannelGroup = 'tickets' | 'appeals' | 'reviews' | 'logs' | 'public'
export type Audience = 'everyone' | 'staff' | 'admins'

export interface ChannelField {
  key: string
  kind: 'text' | 'forum'
  group: ChannelGroup
  // Who should see it. Warden checks admin-only ones with Discord.
  audience: Audience
  // Needed before the bot can start. The rest are needed only for a feature.
  required: boolean
  // A forum's tags, as the bot needs them (warden-discord's *_TAGS).
  tags?: string[]
  // The name a new one gets when Reeve makes it.
  suggested: string
}

const REPORT_TAGS = ['Open', 'Claimed', 'Resolved', 'Safeguarding']
const LLM_TAGS = ['Review', 'Restricted', 'Waiting', 'Dismissed', 'Actioned', 'Upheld', 'Reversed', 'Changed']

// In the order the Channels section shows them.
export const CHANNEL_FIELDS: ChannelField[] = [
  { key: 'tickets', kind: 'text', group: 'tickets', audience: 'everyone', required: true, suggested: 'tickets' },
  { key: 'reports_forum', kind: 'forum', group: 'tickets', audience: 'staff', required: true, tags: REPORT_TAGS, suggested: 'reports' },
  { key: 'staff_reports_forum', kind: 'forum', group: 'tickets', audience: 'admins', required: false, tags: REPORT_TAGS, suggested: 'staff-reports' },
  { key: 'ticket_queue', kind: 'text', group: 'tickets', audience: 'staff', required: false, suggested: 'ticket-queue' },
  { key: 'admin_ticket_queue', kind: 'text', group: 'tickets', audience: 'admins', required: false, suggested: 'admin-ticket-queue' },
  { key: 'appeals_forum', kind: 'forum', group: 'appeals', audience: 'staff', required: true, tags: ['Open', 'Priority', 'Upheld', 'Overturned', 'Closed'], suggested: 'appeals' },
  { key: 'concerns_forum', kind: 'forum', group: 'appeals', audience: 'admins', required: true, tags: ['Open', 'Closed', 'Digest'], suggested: 'concerns' },
  { key: 'automod_review', kind: 'forum', group: 'reviews', audience: 'staff', required: true, tags: ['Open', 'Dismissed', 'Upheld'], suggested: 'automod-review' },
  { key: 'llm_actions', kind: 'forum', group: 'reviews', audience: 'staff', required: true, tags: LLM_TAGS, suggested: 'ai-review' },
  { key: 'llm_admin_review', kind: 'forum', group: 'reviews', audience: 'admins', required: false, tags: LLM_TAGS, suggested: 'ai-admin-review' },
  { key: 'log_messages', kind: 'text', group: 'logs', audience: 'staff', required: true, suggested: 'message-log' },
  { key: 'log_members', kind: 'text', group: 'logs', audience: 'staff', required: true, suggested: 'member-log' },
  { key: 'log_moderation', kind: 'text', group: 'logs', audience: 'staff', required: true, suggested: 'mod-log' },
  { key: 'log_server', kind: 'text', group: 'logs', audience: 'staff', required: true, suggested: 'server-log' },
  { key: 'log_voice', kind: 'text', group: 'logs', audience: 'staff', required: true, suggested: 'voice-log' },
  { key: 'log_automod', kind: 'text', group: 'logs', audience: 'staff', required: true, suggested: 'automod-log' },
  { key: 'rules', kind: 'text', group: 'public', audience: 'everyone', required: true, suggested: 'rules' },
]

export const CHANNEL_GROUPS: ChannelGroup[] = ['tickets', 'appeals', 'reviews', 'logs', 'public']

export function channelValue(doc: Table | null, key: string): string | null {
  return idOf(at(doc, ['channels', key]))
}

// ---- Staff ------------------------------------------------------------------------------------------

export const PRESETS = ['moderator', 'senior', 'admin'] as const
export type Preset = typeof PRESETS[number]

// The grants by area, in the order the reference lists them (docs/reference/configuration.md).
export const GRANT_AREAS: { area: string, grants: string[] }[] = [
  { area: 'moderation', grants: ['warn', 'timeout', 'restrict', 'kick', 'ban', 'bulkban', 'bulkban_signoff', 'purge'] },
  { area: 'cases', grants: ['cases_view', 'cases_edit', 'cases_revoke'] },
  { area: 'reports', grants: ['reports_handle', 'reports_takeover', 'reports_staff'] },
  { area: 'tickets', grants: ['tickets_takeover', 'tickets_admin'] },
  { area: 'reviews', grants: ['automod_review', 'llm_review', 'summaries'] },
  { area: 'oversight', grants: ['appeals_decide', 'concerns', 'safeguarding'] },
  { area: 'setup', grants: ['config', 'gdpr'] },
]

const ALL_GRANTS = GRANT_AREAS.flatMap(a => a.grants)
const MODERATOR = ['warn', 'timeout', 'restrict', 'kick', 'purge', 'cases_view', 'cases_edit', 'reports_handle', 'automod_review', 'llm_review', 'summaries']
export const PRESET_GRANTS: Record<Preset, string[]> = {
  moderator: MODERATOR,
  senior: [...MODERATOR, 'ban', 'bulkban', 'bulkban_signoff', 'cases_revoke', 'reports_takeover', 'tickets_takeover', 'appeals_decide'],
  admin: ALL_GRANTS,
}

export interface StaffEntry {
  name: string
  roles: string[]
  preset: Preset | null
  grants: string[]
  // As written: null when unset (then true with a preset, false without).
  staff: boolean | null
}

export function staffEntries(doc: Table | null): StaffEntry[] {
  const roles = at(doc, ['staff', 'roles'])
  if (!roles || typeof roles !== 'object') return []
  return Object.entries(roles as Table).flatMap(([name, value]) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return []
    const entry = value as Table
    const preset = (PRESETS as readonly unknown[]).includes(entry.preset) ? entry.preset as Preset : null
    const grants = Array.isArray(entry.grants) ? entry.grants.filter((g): g is string => typeof g === 'string') : []
    return [{ name, roles: idsOf(entry.roles), preset, grants, staff: typeof entry.staff === 'boolean' ? entry.staff : null }]
  })
}

// Whether members of an entry count as staff, as Warden reads it.
export const countsAsStaff = (entry: StaffEntry) => entry.staff ?? entry.preset !== null

// An entry's name: a TOML bare key, so it can be written as `[staff.roles.<name>]`.
export const ENTRY_NAME = /^[a-z][a-z0-9_]{0,31}$/

// ---- Setup ------------------------------------------------------------------------------------------

export interface SetupStatus {
  entries: StaffEntry[]
  hasConfigGrant: boolean
  channels: { set: number, total: number, missing: ChannelField[] }
  rules: { public: number, internal: number }
}

function ruleCount(text: string | undefined): number {
  const rule = at(readToml(text), ['rule'])
  return rule && typeof rule === 'object' ? Object.keys(rule as Table).length : 0
}

export function setupStatus(files: Record<string, string>): SetupStatus {
  const doc = readToml(files['warden.toml'])
  const entries = staffEntries(doc)
  const required = CHANNEL_FIELDS.filter(f => f.required)
  const missing = required.filter(f => channelValue(doc, f.key) === null)
  return {
    entries,
    hasConfigGrant: entries.some(e => e.roles.length > 0 && (e.preset === 'admin' || e.grants.includes('config'))),
    channels: { set: required.length - missing.length, total: required.length, missing },
    rules: { public: ruleCount(files['rules/public.toml']), internal: ruleCount(files['rules/internal.toml']) },
  }
}

// What each optional feature needs, as Warden's check asks for it (warden-config validate.rs). Nothing
// here stops the bot starting; a feature that's on without its channel is refused when saved.
export interface FeatureStatus {
  // The screen is on: llm.enabled with llm.stage1.enabled or a learned triage mode other than off.
  ai: { on: boolean, missing: ChannelField[] }
  // The queues follow the categories: one for staff-handled, one for admin-only or safeguarding ones.
  tickets: { categories: number, missing: ChannelField[] }
  // reports.staff_reports: own_forum (the default), same_forum or concerns.
  staffReports: { mode: string, missing: ChannelField[] }
}

const fieldFor = (key: string) => CHANNEL_FIELDS.find(f => f.key === key)!

export function featureStatus(files: Record<string, string>): FeatureStatus {
  const doc = readToml(files['warden.toml'])
  const unset = (key: string) => channelValue(doc, key) === null
  const triage = at(doc, ['llm', 'triage', 'mode'])
  const aiOn = at(doc, ['llm', 'enabled']) === true && (at(doc, ['llm', 'stage1', 'enabled']) === true || (typeof triage === 'string' && triage !== 'off'))
  const categories = at(doc, ['tickets', 'categories'])
  const list = categories && typeof categories === 'object' && !Array.isArray(categories) ? Object.values(categories as Table) : []
  const adminHandled = (c: unknown) => Boolean(c && typeof c === 'object' && ((c as Table).admin_only === true || (c as Table).safeguarding === true))
  const queues = [
    ...(list.some(c => !adminHandled(c)) && unset('ticket_queue') ? ['ticket_queue'] : []),
    ...(list.some(adminHandled) && unset('admin_ticket_queue') ? ['admin_ticket_queue'] : []),
  ]
  const mode = at(doc, ['reports', 'staff_reports'])
  const staffMode = typeof mode === 'string' ? mode : 'own_forum'
  return {
    ai: { on: aiOn, missing: aiOn && unset('llm_admin_review') ? [fieldFor('llm_admin_review')] : [] },
    tickets: { categories: list.length, missing: queues.map(fieldFor) },
    staffReports: { mode: staffMode, missing: staffMode === 'own_forum' && unset('staff_reports_forum') ? [fieldFor('staff_reports_forum')] : [] },
  }
}

// ---- Review -----------------------------------------------------------------------------------------

export interface Change {
  file: string
  // The setting's path, such as `channels.appeals_forum`.
  path: string
  before: string | null
  after: string | null
}

function show(value: unknown): string {
  if (typeof value === 'bigint') return String(value)
  if (Array.isArray(value)) return `[${value.map(show).join(', ')}]`
  if (typeof value === 'string') return JSON.stringify(value)
  return String(value)
}

function leaves(value: unknown, prefix: string, out: Map<string, string>) {
  if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)) {
    for (const [key, inner] of Object.entries(value as Table)) leaves(inner, prefix ? `${prefix}.${key}` : key, out)
    return
  }
  // A list of tables, such as automod's [[rule]], is compared as a whole.
  if (Array.isArray(value) && value.some(v => v && typeof v === 'object')) {
    out.set(prefix, JSON.stringify(value, (_, v) => typeof v === 'bigint' ? String(v) : v))
    return
  }
  out.set(prefix, show(value))
}

// Each setting whose value differs between two versions of a file, in the order of the new file. A file
// that can't be read is one change with no path, so the review still says something changed there.
export function changes(file: string, before: string, after: string): Change[] {
  if (before === after) return []
  const a = readToml(before)
  const b = readToml(after)
  if (!file.endsWith('.toml') || a === null || b === null) return [{ file, path: '', before: null, after: null }]
  const was = new Map<string, string>()
  const now = new Map<string, string>()
  leaves(a, '', was)
  leaves(b, '', now)
  const out: Change[] = []
  for (const [path, value] of now) {
    if (was.get(path) !== value) out.push({ file, path, before: was.get(path) ?? null, after: value })
  }
  for (const [path, value] of was) {
    if (!now.has(path)) out.push({ file, path, before: value, after: null })
  }
  // Only comments or layout changed: still a change to the file.
  if (!out.length) out.push({ file, path: '', before: null, after: null })
  return out
}

export type DiffLine = { op: ' ' | '-' | '+', text: string }

// A line diff, trimmed to the changed lines with one line of context, for the review's TOML view.
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split('\n')
  const b = after.split('\n')
  // Longest common subsequence, by table. Config files are a few hundred lines at most.
  const n = a.length
  const m = b.length
  const lcs: number[][] = Array.from({ length: n + 1 }, () => Array.from({ length: m + 1 }, () => 0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!)
  }
  const all: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      all.push({ op: ' ', text: a[i]! })
      i++
      j++
    }
    else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) all.push({ op: '-', text: a[i++]! })
    else all.push({ op: '+', text: b[j++]! })
  }
  while (i < n) all.push({ op: '-', text: a[i++]! })
  while (j < m) all.push({ op: '+', text: b[j++]! })
  const changed = (k: number) => all[k] !== undefined && all[k]!.op !== ' '
  return all.filter((_, k) => changed(k) || changed(k - 1) || changed(k + 1))
}
