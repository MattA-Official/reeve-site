// The plain settings of the Configuration tab's later sections (Warden ADR 0041, step B3): one entry per
// key, with the default and bounds from Warden's reference (docs/reference/configuration.md) so the form
// can show what applies when a key is left out. Warden's own check still decides what's valid.
import { idsOf, type Table } from './config-form'

export type SettingKind = 'int' | 'bool' | 'choice' | 'text' | 'durations' | 'duration' | 'channels' | 'flags'

export interface Setting {
  // The key's path in warden.toml, such as ['reports', 'context_messages'].
  path: string[]
  kind: SettingKind
  // What Warden uses while the key is left out; null when nothing is used.
  def: number | boolean | string | string[] | null
  min?: number
  max?: number
  // For 'choice' and 'flags': the values offered. For 'duration': where the choices come from.
  choices?: string[]
  choicesFrom?: string[]
  // The choices are names to show as they are (staff entries), not words to look up.
  rawChoices?: boolean
}

const days = (key: string, def: number, min = 1, max?: number): Setting => ({ path: ['retention', key], kind: 'int', def, min, max })

export const SETTINGS: Record<'logging' | 'tickets' | 'reports' | 'appeals' | 'restrictions' | 'retention', Setting[]> = {
  logging: [
    { path: ['logging', 'message_store_days'], kind: 'int', def: 14, min: 7, max: 30 },
    { path: ['logging', 'ignore_channels'], kind: 'channels', def: [] },
    ...['log_messages', 'log_members', 'log_moderation', 'log_server', 'log_voice', 'log_automod']
      .map((channel): Setting => ({ path: ['logging', channel, 'enabled'], kind: 'bool', def: true })),
  ],
  tickets: [
    { path: ['tickets', 'max_open_per_user'], kind: 'int', def: 2, min: 1, max: 255 },
    { path: ['tickets', 'ping_staff'], kind: 'bool', def: true },
  ],
  reports: [
    { path: ['reports', 'staff_reports'], kind: 'choice', def: 'own_forum', choices: ['own_forum', 'same_forum', 'concerns'] },
    { path: ['reports', 'context_messages'], kind: 'int', def: 10, min: 0, max: 25 },
    { path: ['reports', 'rate_limit_per_hour'], kind: 'int', def: 10, min: 1, max: 65535 },
    { path: ['reports', 'dedupe_window_minutes'], kind: 'int', def: 60, min: 0 },
    { path: ['reports', 'voice_presence'], kind: 'bool', def: true },
    { path: ['reports', 'abusive_suggest_at'], kind: 'int', def: 3, min: 0 },
  ],
  appeals: [
    { path: ['appeals', 'ban_cooldown_days'], kind: 'int', def: 30, min: 1, max: 365 },
    { path: ['appeals', 'max_hold_days'], kind: 'int', def: 180, min: 30, max: 365 },
    { path: ['appeals', 'appeal_server_invite'], kind: 'text', def: '' },
    ...([['warn', 'none'], ['timeout', 'none'], ['ban', '7d'], ['restrict', 'none']] as const)
      .map(([key, def]): Setting => ({ path: ['appeals', 'default_wait', key], kind: 'duration', def, choicesFrom: ['durations', 'appeal_wait'] })),
  ],
  restrictions: [
    { path: ['restrictions', 'features'], kind: 'flags', def: ['reports', 'tickets', 'media', 'voice'], choices: ['reports', 'tickets', 'media', 'voice', 'channels', 'reactions', 'threads', 'polls', 'emoji', 'mentions', 'invites', 'apps', 'speaking', 'video', 'soundboard'] },
    { path: ['restrictions', 'exempt_channels'], kind: 'channels', def: [] },
    { path: ['durations', 'timeout'], kind: 'durations', def: ['10m', '1h', '6h', '1d', '7d', '28d'] },
    { path: ['durations', 'warning_expiry'], kind: 'durations', def: ['30d', '90d', '180d'] },
    { path: ['durations', 'ban_delete_messages'], kind: 'durations', def: ['1h', '1d', '7d'] },
    { path: ['durations', 'appeal_wait'], kind: 'durations', def: ['1d', '7d', '30d'] },
    { path: ['durations', 'restriction'], kind: 'durations', def: ['1d', '7d', '30d'] },
    { path: ['durations', 'channel_restriction'], kind: 'durations', def: ['1d', '7d', '30d'] },
    { path: ['durations', 'bulkban_joined_within'], kind: 'durations', def: ['10m', '1h', '6h', '1d'] },
    { path: ['durations', 'summary'], kind: 'durations', def: ['30m', '1h', '2h', '6h'] },
    { path: ['durations', 'config_override'], kind: 'durations', def: ['1h', '6h', '1d', '7d', '30d'] },
  ],
  retention: [
    { path: ['retention', 'records_years'], kind: 'int', def: 6, min: 1, max: 10 },
    days('report_snapshots', 365),
    days('staff_reports', 1095),
    days('warning_cases', 730),
    days('ban_cases_after_lift', 365),
    days('llm_assessments', 365),
    days('automod_events', 180, 7),
    days('llm_reviews', 180),
    days('concerns', 730),
    days('triage_labels', 30, 1, 90),
  ],
}

export function valueAt(doc: Table | null, path: string[]): unknown {
  let here: unknown = doc
  for (const step of path) {
    if (!here || typeof here !== 'object' || Array.isArray(here)) return undefined
    here = (here as Table)[step]
  }
  return here
}

// The value as the form shows it: what's written, or the default while the key is left out.
export function settingValue(doc: Table | null, setting: Setting): { value: unknown, written: boolean } {
  const raw = valueAt(doc, setting.path)
  if (raw === undefined) return { value: setting.def, written: false }
  if (setting.kind === 'channels') return { value: idsOf(raw), written: true }
  if (setting.kind === 'int' && typeof raw === 'bigint') return { value: Number(raw), written: true }
  return { value: raw, written: true }
}

export const settingKey = (setting: Setting) => setting.path.join('.')

// A duration as Warden writes it: a number and one of m, h or d.
export const DURATION = /^[1-9]\d*[mhdw]$/

// Ticket categories, for the Tickets section. Questions stay in TOML: a list of tables can't be written
// one value at a time.
export interface TicketCategory {
  key: string
  label: string
  description: string
  handledBy: string[]
  claimableBy: string[]
  adminOnly: boolean
  safeguarding: boolean
  llmEnabled: boolean | null
  sendTranscript: boolean | null
  retentionDays: number | null
  maxOpen: number | null
  open: boolean
  questions: number
}

const strings = (value: unknown) => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
const int = (value: unknown) => typeof value === 'bigint' ? Number(value) : typeof value === 'number' ? value : null

export function ticketCategories(doc: Table | null): TicketCategory[] {
  const all = valueAt(doc, ['tickets', 'categories'])
  if (!all || typeof all !== 'object' || Array.isArray(all)) return []
  return Object.entries(all as Table).flatMap(([key, value]) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return []
    const c = value as Table
    return [{
      key,
      label: typeof c.label === 'string' ? c.label : '',
      description: typeof c.description === 'string' ? c.description : '',
      handledBy: strings(c.handled_by),
      claimableBy: strings(c.claimable_by),
      adminOnly: c.admin_only === true,
      safeguarding: c.safeguarding === true,
      llmEnabled: typeof c.llm_enabled === 'boolean' ? c.llm_enabled : null,
      sendTranscript: typeof c.send_transcript === 'boolean' ? c.send_transcript : null,
      retentionDays: int(c.retention_days),
      maxOpen: int(c.max_open_per_user),
      open: c.open !== false,
      questions: Array.isArray(c.questions) ? c.questions.length : 0,
    }]
  })
}
