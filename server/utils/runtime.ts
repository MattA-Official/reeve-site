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
  // `setup`: true while the bot waits for a config that passes, null when it isn't running.
  status(guild: string): Promise<{ provisioned: boolean, running: boolean, setup?: boolean | null, suspended: boolean, configVersion: number | null }>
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
