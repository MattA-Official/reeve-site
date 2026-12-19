// The plain settings of the Configuration tab's later sections (Warden ADR 0041, step B3): one entry per
// key, with the default and bounds from Warden's reference (docs/reference/configuration.md) so the form
// can show what applies when a key is left out. Warden's own check still decides what's valid.
import { idsOf, type Table } from './config-form'

// 'decimal' is a number that may have a fraction; 'para' is text over several lines; 'lines' is a list of
// strings, one a line.
// 'channels', 'categories' and 'roles' are lists of IDs picked from the server.
export type SettingKind = 'int' | 'decimal' | 'bool' | 'choice' | 'text' | 'para' | 'lines' | 'durations' | 'duration' | 'channels' | 'categories' | 'roles' | 'flags'
export const ID_KINDS: SettingKind[] = ['channels', 'categories', 'roles']

export interface Setting {
  // The key's path in its file, such as ['reports', 'context_messages'].
  path: string[]
  // The file it's in, when not warden.toml.
  file?: 'rules/public.toml' | 'rules/internal.toml' | 'automod.toml'
  // How Warden names the key in its problems, when the path doesn't say it (an automod rule is named by
  // its managed_key there, and by its number in the path).
  key?: string
  kind: SettingKind
  // What Warden uses while the key is left out; null when nothing is used.
  def: number | boolean | string | string[] | null
  min?: number
  max?: number
  // A bound the value must be above, not equal to (an act threshold is above 0).
  above?: number
  // For 'choice' and 'flags': the values offered. For 'duration': where the choices come from.
  choices?: string[]
  choicesFrom?: string[]
  // The choices are names to show as they are (staff entries), not words to look up.
  rawChoices?: boolean
  // With def null: the key may be left out, and nothing is used then (rather than it being required).
  optional?: boolean
}

const days = (key: string, def: number, min = 1, max?: number): Setting => ({ path: ['retention', key], kind: 'int', def, min, max })

export const SETTINGS: Record<'logging' | 'tickets' | 'reports' | 'appeals' | 'restrictions' | 'retention' | 'ai' | 'actions', Setting[]> = {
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
    // triage_labels is left off: with TRIAGE_LEARNING=fixed hosted Reeve keeps no screening examples.
  ],
  // The hosted model's settings. The local model's ([llm.stage1], [llm.local]) aren't used in hosted Reeve,
  // and the screen's mode is the owner's, on the Screening tab.
  ai: [
    { path: ['llm', 'enabled'], kind: 'bool', def: false },
    { path: ['llm', 'monthly_budget_gbp'], kind: 'decimal', def: 30, min: 0 },
  ],
  actions: [
    { path: ['llm', 'actions', 'enabled'], kind: 'bool', def: false },
    { path: ['llm', 'actions', 'max_timeout_minutes'], kind: 'int', def: 60, min: 1, max: 60 },
    { path: ['llm', 'actions', 'exempt_tenure_days'], kind: 'int', def: 365, min: 1 },
    { path: ['llm', 'actions', 'reversal_rate_alert'], kind: 'decimal', def: 0.2, min: 0, max: 1 },
  ],
}

export function valueAt(doc: Table | null, path: string[]): unknown {
  let here: unknown = doc
  for (const step of path) {
    // An entry of a list of tables (automod's [[rule]]) is reached by its number.
    if (Array.isArray(here)) {
      here = /^(0|[1-9]\d*)$/.test(step) ? here[Number(step)] : undefined
      continue
    }
    if (!here || typeof here !== 'object') return undefined
    here = (here as Table)[step]
  }
  return here
}

// The value as the form shows it: what's written, or the default while the key is left out.
export function settingValue(doc: Table | null, setting: Setting): { value: unknown, written: boolean } {
  const raw = valueAt(doc, setting.path)
  if (raw === undefined) return { value: setting.def, written: false }
  if (ID_KINDS.includes(setting.kind)) return { value: idsOf(raw), written: true }
  if ((setting.kind === 'int' || setting.kind === 'decimal') && typeof raw === 'bigint') return { value: Number(raw), written: true }
  return { value: raw, written: true }
}

// As Warden names the key in its problems: a part with a dot in it, or a rule number under llm.rules, is
// quoted (llm.rules."3.1".mode).
export const settingKey = (setting: Setting) => setting.key ?? setting.path
  .map((part, i) => part.includes('.') || (i === 2 && setting.path[0] === 'llm' && setting.path[1] === 'rules') ? `"${part}"` : part)
  .join('.')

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

const isTable = (value: unknown): value is Table => !!value && typeof value === 'object' && !Array.isArray(value)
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

// The rules files (Warden's rules registry): public rules by top-level number, internal ones beneath.
export interface PublicRule { ref: string, title: string, text: string }
export interface InternalRule { ref: string, title: string, guidance: string, llmEnabled: boolean, safeguarding: boolean }

const ruleTables = (doc: Table | null) => {
  const all = doc?.rule
  return all && typeof all === 'object' && !Array.isArray(all) ? Object.entries(all as Table) : []
}
const text = (value: unknown) => typeof value === 'string' ? value : ''

// Natural order: 2 before 10, 3.2 before 3.10, 3.2 before 3.2.a.
export function compareRefs(a: string, b: string): number {
  const as = a.split('.')
  const bs = b.split('.')
  for (let i = 0; i < Math.max(as.length, bs.length); i++) {
    const x = as[i]
    const y = bs[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const nx = Number(x)
    const ny = Number(y)
    const diff = Number.isNaN(nx) || Number.isNaN(ny) ? x.localeCompare(y) : nx - ny
    if (diff !== 0) return diff
  }
  return 0
}

export function publicRules(doc: Table | null): PublicRule[] {
  return ruleTables(doc)
    .filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v))
    .map(([ref, v]) => ({ ref, title: text((v as Table).title), text: text((v as Table).text) }))
    .sort((a, b) => compareRefs(a.ref, b.ref))
}

export function internalRules(doc: Table | null): InternalRule[] {
  return ruleTables(doc)
    .filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v))
    .map(([ref, v]) => {
      const rule = v as Table
      return { ref, title: text(rule.title), guidance: text(rule.guidance), llmEnabled: rule.llm_enabled === true, safeguarding: rule.safeguarding === true }
    })
    .sort((a, b) => compareRefs(a.ref, b.ref))
}

// The number a new rule gets: the next public number, or the next subsection under one.
export function nextRef(taken: string[], under?: string): string {
  const prefix = under ? `${under}.` : ''
  const numbers = taken
    .filter(ref => ref.startsWith(prefix) && !ref.slice(prefix.length).includes('.'))
    .map(ref => Number(ref.slice(prefix.length)))
    .filter(n => Number.isInteger(n))
  return `${prefix}${Math.max(0, ...numbers) + 1}`
}

// Whether content under a rule may reach AI, as Warden decides it: every internal entry from it up to its
// public number allows AI and none is safeguarding. Fails closed for a rule that isn't there.
export function aiAllowed(rules: InternalRule[], ref: string): boolean {
  const byRef = new Map(rules.map(r => [r.ref, r]))
  const parts = ref.split('.')
  let any = false
  for (let n = parts.length; n > 1; n--) {
    const rule = byRef.get(parts.slice(0, n).join('.'))
    if (!rule) continue
    if (!rule.llmEnabled || rule.safeguarding) return false
    any = true
  }
  return any
}

export const AI_MODES = ['advise', 'act', 'off'] as const
export type AiMode = typeof AI_MODES[number]

// The rule a rule sits under (3.2 for 3.2.a), or null for a public number.
export const parentRef = (ref: string) => ref.includes('.') ? ref.slice(0, ref.lastIndexOf('.')) : null

// What AI does under a rule, as Warden decides it: the closest rule with an entry in [llm.rules] (the rule
// itself, then each rule above it) gives the mode and threshold, and an entry with no mode is Advise.
// Advise, from nothing, when no entry applies.
export function effectiveMode(llmRules: unknown, ref: string): { mode: AiMode, from: string | null, threshold: number | null } {
  const all = isTable(llmRules) ? llmRules : {}
  for (let at: string | null = ref; at !== null; at = parentRef(at)) {
    const entry = all[at]
    if (!isTable(entry)) continue
    const mode = (AI_MODES as readonly unknown[]).includes(entry.mode) ? entry.mode as AiMode : 'advise'
    const t = entry.act_threshold
    return { mode, from: at, threshold: typeof t === 'number' ? t : typeof t === 'bigint' ? Number(t) : null }
  }
  return { mode: 'advise', from: null, threshold: null }
}

// Whether a rule, or one above it up to its public number, is a safeguarding rule.
export function safeguarded(rules: InternalRule[], ref: string): boolean {
  const byRef = new Map(rules.map(r => [r.ref, r]))
  for (let at: string | null = ref; at !== null && at.includes('.'); at = parentRef(at)) {
    if (byRef.get(at)?.safeguarding) return true
  }
  return false
}

// AutoMod rules that cite a rule, or a rule under it.
export function automodCiting(automod: Table | null, ref: string): number {
  const rules = automod?.rule
  if (!Array.isArray(rules)) return 0
  return rules.filter((rule) => {
    const refs = rule && typeof rule === 'object' ? (rule as Table).rule_refs : undefined
    return Array.isArray(refs) && refs.some(r => r === ref || (typeof r === 'string' && r.startsWith(`${ref}.`)))
  }).length
}

// automod.toml (Warden's managed AutoMod rules). Each [[rule]] is edited by its number in the file, and
// Warden names it by its managed_key in problems.
export const AUTOMOD_TRIGGERS = ['keyword', 'spam', 'keyword_preset', 'mention_spam', 'member_profile'] as const
export type AutomodTrigger = typeof AUTOMOD_TRIGGERS[number]
// How many rules of each trigger Discord allows a server.
export const AUTOMOD_MAX: Record<AutomodTrigger, number> = { keyword: 6, spam: 1, keyword_preset: 1, mention_spam: 1, member_profile: 1 }
export const AUTOMOD_ACTION_TYPES = ['block_message', 'send_alert', 'timeout', 'block_member_interaction'] as const
export type AutomodActionType = typeof AUTOMOD_ACTION_TYPES[number]
// The actions Discord allows on each trigger.
export const AUTOMOD_ACTIONS: Record<AutomodTrigger, AutomodActionType[]> = {
  keyword: ['block_message', 'send_alert', 'timeout'],
  spam: ['block_message', 'send_alert'],
  keyword_preset: ['block_message', 'send_alert'],
  mention_spam: ['block_message', 'send_alert', 'timeout'],
  member_profile: ['send_alert', 'block_member_interaction'],
}
export const TIMEOUT_MAX_MINUTES = 40320

export interface AutomodAction {
  type: AutomodActionType
  customMessage?: string
  channel?: string
  minutes?: number
}

export interface AutomodRule {
  // Its number among the file's [[rule]] entries.
  index: number
  managedKey: string
  name: string
  trigger: AutomodTrigger | null
  enabled: boolean
  inheritExemptions: boolean
  actions: AutomodAction[]
}

// "scam_links" is shown as "Scam links", as Warden names a rule without a name.
export const nameFromKey = (key: string) => key ? key.charAt(0).toUpperCase() + key.slice(1).replace(/_/g, ' ') : ''

export function automodRules(doc: Table | null): AutomodRule[] {
  const all = doc?.rule
  if (!Array.isArray(all)) return []
  return all.flatMap((value, index) => {
    if (!isTable(value)) return []
    const managedKey = text(value.managed_key)
    const trigger = (AUTOMOD_TRIGGERS as readonly string[]).includes(text(value.trigger)) ? text(value.trigger) as AutomodTrigger : null
    const actions = Array.isArray(value.actions)
      ? value.actions.filter(isTable).flatMap((a): AutomodAction[] => {
          const type = text(a.type)
          if (!(AUTOMOD_ACTION_TYPES as readonly string[]).includes(type)) return []
          const action: AutomodAction = { type: type as AutomodActionType }
          if (typeof a.custom_message === 'string') action.customMessage = a.custom_message
          if (typeof a.channel === 'string') action.channel = a.channel
          const minutes = int(a.minutes)
          if (minutes !== null) action.minutes = minutes
          return [action]
        })
      : []
    return [{
      index,
      managedKey,
      name: text(value.name) || nameFromKey(managedKey),
      trigger,
      enabled: value.enabled !== false,
      inheritExemptions: value.inherit_exemptions !== false,
      actions,
    }]
  })
}

// The actions as one TOML value, in the order Discord lists them.
export function actionsRaw(actions: AutomodAction[]): string {
  const sorted = [...actions].sort((a, b) => AUTOMOD_ACTION_TYPES.indexOf(a.type) - AUTOMOD_ACTION_TYPES.indexOf(b.type))
  return `[${sorted.map((a) => {
    const fields = [`type = ${JSON.stringify(a.type)}`]
    if (a.type === 'block_message' && a.customMessage) fields.push(`custom_message = ${JSON.stringify(a.customMessage)}`)
    if (a.type === 'send_alert') fields.push(`channel = ${JSON.stringify(a.channel ?? 'log_automod')}`)
    if (a.type === 'timeout') fields.push(`minutes = ${a.minutes ?? 10}`)
    return `{ ${fields.join(', ')} }`
  }).join(', ')}]`
}

// A managed_key not yet taken: the trigger's name, then with _2, _3 and so on.
export function newManagedKey(trigger: AutomodTrigger, taken: string[]): string {
  if (!taken.includes(trigger)) return trigger
  let n = 2
  while (taken.includes(`${trigger}_${n}`)) n++
  return `${trigger}_${n}`
}

// A new rule as one inline table: blocks and alerts (or, on profiles, blocks interaction) under the
// rule given. Keyword, profile, preset and mention rules still need their words, presets or limit, which
// Warden's check asks for.
export function newAutomodRuleRaw(trigger: AutomodTrigger, key: string, ref: string, alertChannel: string | null): string {
  const actions: AutomodAction[] = trigger === 'member_profile'
    ? [{ type: 'block_member_interaction' }]
    : [{ type: 'block_message' }]
  if (alertChannel) actions.push({ type: 'send_alert', channel: alertChannel })
  return `{ managed_key = ${JSON.stringify(key)}, trigger = ${JSON.stringify(trigger)}, actions = ${actionsRaw(actions)}, rule_refs = [${JSON.stringify(ref)}] }`
}

// The plain settings of one rule, by its trigger. llm_review stays in TOML: Warden doesn't act on it yet.
export function automodRuleSettings(rule: AutomodRule, refs: string[], staffDefault: boolean): Setting[] {
  const at = (field: string, kind: SettingKind, def: Setting['def'], more: Partial<Setting> = {}): Setting => ({
    path: ['rule', String(rule.index), field],
    file: 'automod.toml',
    key: rule.managedKey ? `automod.toml rule.${rule.managedKey}.${field}` : `automod.toml rule[${rule.index}].${field}`,
    kind,
    def,
    ...more,
  })
  const words = ['keyword', 'member_profile'].includes(rule.trigger ?? '')
  return [
    at('name', 'text', nameFromKey(rule.managedKey)),
    at('enabled', 'bool', true),
    ...(words ? [at('keyword_filter', 'lines', []), at('regex_patterns', 'lines', [])] : []),
    ...(rule.trigger === 'keyword_preset' ? [at('presets', 'flags', [], { choices: ['profanity', 'sexual_content', 'slurs'] })] : []),
    ...(words || rule.trigger === 'keyword_preset' ? [at('allow_list', 'lines', [])] : []),
    ...(rule.trigger === 'mention_spam'
      ? [at('mention_total_limit', 'int', null, { min: 1, max: 50 }), at('mention_raid_protection', 'bool', false)]
      : []),
    at('rule_refs', 'flags', [], { choices: refs, rawChoices: true }),
    at('inherit_exemptions', 'bool', true),
    at('exempt_channels', 'channels', []),
    at('exempt_categories', 'categories', []),
    at('exempt_roles', 'roles', []),
    at('exempt_staff', 'bool', staffDefault),
  ]
}

// The exemptions every rule inherits ([automod]).
export const AUTOMOD_SHARED: Setting[] = [
  { path: ['automod', 'exempt_channels'], file: 'automod.toml', kind: 'channels', def: [] },
  { path: ['automod', 'exempt_categories'], file: 'automod.toml', kind: 'categories', def: [] },
  { path: ['automod', 'exempt_roles'], file: 'automod.toml', kind: 'roles', def: [] },
  { path: ['automod', 'exempt_staff'], file: 'automod.toml', kind: 'bool', def: true },
]
