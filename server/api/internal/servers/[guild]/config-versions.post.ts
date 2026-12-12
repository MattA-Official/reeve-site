// A version saved with /config set in Discord, sent by the runtime after the bot applied it (C4).
// 201 with the new version, or 409 with the live one if the website saved meanwhile: the bot then goes
// back to the live version. Idempotent by x-reeve-request-id.
import { db } from 'hub:db'

export default defineEventHandler(async (event) => {
  const { guild, body, requestId } = await requireRuntime(event)
  if (!requestId) throw createError({ statusCode: 400, statusMessage: 'Send x-reeve-request-id' })
  const input = body as { files?: unknown, savedBy?: unknown, basedOn?: unknown } | null
  const parsed = parseBundle(input?.files)
  if ('problem' in parsed) throw createError({ statusCode: 400, statusMessage: parsed.problem })
  const savedBy = input?.savedBy
  const basedOn = input?.basedOn
  if (typeof savedBy !== 'string' || !SNOWFLAKE.test(savedBy)) throw createError({ statusCode: 400, statusMessage: 'savedBy' })
  if (basedOn !== null && !(Number.isInteger(basedOn) && (basedOn as number) > 0)) throw createError({ statusCode: 400, statusMessage: 'basedOn' })
  if (!await serverExists(db, guild)) throw createError({ statusCode: 404, statusMessage: 'Not found' })

  const result = await recordDiscordVersion(db, guild, { files: parsed.files, savedBy, basedOn: basedOn as number | null, requestId }, new Date())
  if (result.outcome === 'conflict') {
    setResponseStatus(event, 409)
    return { live: result.live }
  }
  setResponseStatus(event, 201)
  return { version: result.version }
})
