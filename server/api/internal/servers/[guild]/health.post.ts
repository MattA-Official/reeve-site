// A server's health from its runtime (C3): counts and times only, never content.
import { db } from 'hub:db'

const time = (value: unknown): Date | null | undefined => {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

export default defineEventHandler(async (event) => {
  const { guild, body } = await requireRuntime(event)
  const input = body as Record<string, unknown> | null
  const measuredAt = time(input?.at)
  const lastBatchAt = time(input?.lastBatchAt)
  const lastReviewAt = time(input?.lastReviewAt)
  // When the bot last loaded its config, and when the last nightly backup finished (O1). A runtime that
  // leaves lastBackupAt out doesn't report backups yet; null means none so far.
  const configLoadedAt = time(input?.configLoadedAt)
  const backupsReported = input !== null && typeof input === 'object' && 'lastBackupAt' in input
  const lastBackupAt = time(input?.lastBackupAt)
  const configVersion = input?.configVersion ?? null
  // Discord's approximate member count, for the daily plan-limit check.
  const memberCount = input?.memberCount ?? null
  if (typeof input?.gateway !== 'boolean' || !measuredAt || lastBatchAt === undefined || lastReviewAt === undefined
    || configLoadedAt === undefined || lastBackupAt === undefined
    || (configVersion !== null && !Number.isInteger(configVersion))
    || (memberCount !== null && !(Number.isInteger(memberCount) && (memberCount as number) >= 0))) {
    throw createError({ statusCode: 400, statusMessage: 'Bad report' })
  }
  if (!await serverExists(db, guild)) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  await recordHealth(db, guild, {
    gatewayConnected: input.gateway,
    lastBatchAt,
    lastReviewAt,
    configVersion: configVersion as number | null,
    configLoadedAt,
    lastBackupAt,
    backupsReported,
    measuredAt,
  }, new Date())
  if (memberCount !== null) await recordMemberCount(db, guild, memberCount as number, measuredAt)
  const live = await liveConfig(db, guild)
  if (configVersion !== null && live && live.version !== configVersion) {
    console.warn(`config: ${guild} runs version ${String(configVersion)} but version ${live.version} is live`)
  }
  setResponseStatus(event, 204)
  return null
})
