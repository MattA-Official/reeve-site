// The site's side of the link to reeve-runtime (hosted build plan C3): RPC on the runtime's `ControlLink`
// entrypoint through the RUNTIME service binding. The entrypoint is reachable only by binding, never from
// the internet. Contract: the project's hosting/c3-c4-contract.md.
import type { ConfigFiles } from './config-bundle'

export interface ConfigBundle {
  version: number
  files: ConfigFiles
}

export type CheckResult = { ok: true } | { ok: false, errors: string[] }

// `changed`: the bot was not running `expected`, because a /config set landed first. Nothing changed.
export type PushResult = { applied: true } | { applied: false, reason?: 'invalid' | 'changed', current?: number | null }

export interface ControlLink {
  // Safe to repeat: a server already provisioned is left as it is, and the answer gives its live version.
  provision(guild: string, bundle: ConfigBundle): Promise<{ provisioned: true, already?: boolean, configVersion?: number | null }>
  check(guild: string, files: ConfigFiles): Promise<CheckResult>
  // `expected` is the version the save was based on. The runtime applies the bundle only if the bot runs
  // that version, so the bot, not the site, decides the order of saves.
  pushConfig(guild: string, bundle: ConfigBundle, expected: number | null): Promise<PushResult>
  suspend(guild: string): Promise<{ suspended: true }>
  resume(guild: string): Promise<{ resumed: true }>
  remove(guild: string): Promise<{ removed: true }>
  // Learned triage's counts for whole UTC days, `from` to `to` inclusive (YYYY-MM-DD, at most 31 days).
  // Counts only: no messages and no members. `invalid` for a bad range.
  screening(guild: string, from: string, to: string): Promise<ScreeningCounts>
  // The server's channels and roles for the configuration form's pickers (warden ADR 0041), read from
  // Discord. Names and IDs only; no @everyone.
  directory(guild: string): Promise<Directory>
  // Has the bot make a missing channel, forum or category. The caller checks `admin` may change config.
  createChannel(guild: string, req: NewChannel): Promise<CreatedChannel>
  // R11: has the bot build the server's export and keeps it in R2 for 7 days. `id` is the exports row.
  // `unavailable` while suspended or in setup mode.
  buildExport(guild: string, id: number): Promise<{ objectKey: string, bytes: number, expiresAt: string }>
  // One of the server's exports, streamed. Only after checking the person may have it.
  readExport(guild: string, objectKey: string): Promise<{ body: ReadableStream, bytes: number }>
  // `setup`: true while the bot waits for a config that passes, null when it isn't running.
  status(guild: string): Promise<{ provisioned: boolean, running: boolean, setup?: boolean | null, suspended: boolean, configVersion: number | null }>
}

export type ChannelKind = 'text' | 'voice' | 'category' | 'announcement' | 'stage' | 'forum' | 'media' | 'other'

export interface Directory {
  channels: { id: string, name: string, kind: ChannelKind, parent: string | null, position: number }[]
  roles: { id: string, name: string, position: number, managed: boolean }[]
}

export interface NewChannel {
  admin: string
  adminName: string
  kind: 'text' | 'forum' | 'category'
  name: string
  parent?: string | null
  staffOnly?: string[]
  tags?: string[]
}

export type CreatedChannel
  = | { created: true, channel: { id: string, name: string, kind: NewChannel['kind'] } }
    | { created: false, reason: 'invalid' | 'missing_permissions' | 'discord', message?: string, missing?: string[], error?: string }
    // The server's runtime makes at most this many setup channels in any 24 hours.
    | { created: false, reason: 'limit', limit: number }

export interface ScreeningDay {
  day: string
  mode: 'shadow' | 'on'
  messages: number
  escalated: number
  checked: number
  failed: number
  // In shadow, what would have gone to moderators and admins.
  flagged: number
  safeguarding: number
}

export interface ScreeningLedgerRow {
  at: string
  source: 'allowance' | 'pack' | 'payg' | 'byok'
  screened: number
  checks: number
  leaseId: string | null
}

// Days oldest first; ledger rows per minute, source and lease, newest first, at most 10,000. `truncated`
// says there were more.
export interface ScreeningCounts {
  days: ScreeningDay[]
  ledger: ScreeningLedgerRow[]
  truncated: boolean
}

// The kinds of error the runtime throws, as `Error("<kind>: <words>")`.
export type RuntimeErrorKind = 'not_found' | 'invalid' | 'unavailable'

export class RuntimeError extends Error {
  constructor(readonly kind: RuntimeErrorKind) {
    super(`The runtime answered ${kind}`)
  }
}

// Reads the kind from an error the runtime threw. Anything unrecognised, including a binding that failed,
// counts as unavailable: the words never reach a person, because they may say more than they should.
export function runtimeErrorKind(error: unknown): RuntimeErrorKind {
  const text = error instanceof Error ? error.message : String(error)
  const kind = /^(not_found|invalid|unavailable):/.exec(text)?.[1]
  return (kind as RuntimeErrorKind | undefined) ?? 'unavailable'
}

// The binding, or 503 where there is none (local development, CI, or a deploy before the runtime exists).
export function controlLink(event: { context: object }): ControlLink {
  const env = (event.context as { cloudflare?: { env?: Record<string, unknown> } }).cloudflare?.env
  const link = env?.RUNTIME as ControlLink | undefined
  if (!link) throw createError({ statusCode: 503, statusMessage: 'The runtime is not connected' })
  return link
}

// Runs one call, turning the runtime's errors into RuntimeError so routes can answer in words.
export async function callRuntime<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  }
  catch (error) {
    throw new RuntimeError(runtimeErrorKind(error))
  }
}
