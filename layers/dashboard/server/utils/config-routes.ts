// Shared steps for the dashboard's config routes (hosted build plan C4).
import { createError } from 'nuxt/server'
import type { ConfigFiles } from '../../../../server/utils/config-bundle'
import { parseBundle } from '../../../../server/utils/config-bundle'
import { RuntimeError } from '../../../../server/utils/runtime'
import { SNOWFLAKE } from '../../../../server/utils/internal-link'

export function guildParam(value: unknown): string {
  if (typeof value !== 'string' || !SNOWFLAKE.test(value)) throw createError({ status: 404, statusText: 'Not found' })
  return value
}

export function filesFrom(body: unknown): ConfigFiles {
  const parsed = parseBundle((body as { files?: unknown } | null)?.files)
  if ('problem' in parsed) throw createError({ status: 400, statusText: parsed.problem })
  return parsed.files
}

// The runtime's errors as answers. The page shows each in words from the locale file.
export function runtimeFailure(error: unknown): never {
  if (error instanceof RuntimeError) {
    const status = { not_found: 404, invalid: 400, unavailable: 503 }[error.kind]
    throw createError({ status, statusText: error.kind, data: { error: `runtime_${error.kind}` } })
  }
  throw error
}
