// A server's totals for one hour, per source (C5). Each row replaces that hour's total, so a report sent
// again changes nothing. Counts only, never content.
import { db } from 'hub:db'
import { USAGE_SOURCES } from '../../../../db/schema/control'

const HOUR_MS = 60 * 60 * 1000
const OLDEST_MS = 7 * 24 * HOUR_MS
const COUNTS = ['gateUnits', 'fullUnits', 'editUnits', 'triageCount'] as const

export default defineEventHandler(async (event) => {
  const { guild, body, requestId } = await requireRuntime(event)
  if (!requestId) throw createError({ statusCode: 400, statusMessage: 'Send x-reeve-request-id' })
  const input = body as { hour?: unknown, rows?: unknown } | null
  const hour = typeof input?.hour === 'string' ? new Date(input.hour) : null
  const now = Date.now()
  if (!hour || Number.isNaN(hour.getTime()) || hour.getTime() % HOUR_MS !== 0 || hour.getTime() > now || now - hour.getTime() > OLDEST_MS) {
    throw createError({ statusCode: 400, statusMessage: 'hour' })
  }
  if (!Array.isArray(input?.rows) || input.rows.length > USAGE_SOURCES.length) throw createError({ statusCode: 400, statusMessage: 'rows' })
  const rows: UsageRow[] = []
  const seen = new Set<string>()
  for (const raw of input.rows as Record<string, unknown>[]) {
    const source = raw?.source
    if (typeof source !== 'string' || !(USAGE_SOURCES as readonly string[]).includes(source) || seen.has(source)) {
      throw createError({ statusCode: 400, statusMessage: 'source' })
    }
    seen.add(source)
    if (!COUNTS.every(key => Number.isInteger(raw[key]) && (raw[key] as number) >= 0)) throw createError({ statusCode: 400, statusMessage: 'counts' })
    rows.push({ source: source as UsageRow['source'], gateUnits: raw.gateUnits as number, fullUnits: raw.fullUnits as number, editUnits: raw.editUnits as number, triageCount: raw.triageCount as number })
  }
  if (!await serverExists(db, guild)) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  await recordUsage(db, guild, hour, rows)
  setResponseStatus(event, 204)
  return null
})
