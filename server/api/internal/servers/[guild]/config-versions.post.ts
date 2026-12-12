// A version saved with /config set in Discord, sent by the runtime after the bot applied it (C4).
// 201 with the new version, or 409 with the live one if the website saved meanwhile: the bot then goes
// back to the live version. Idempotent by x-reeve-request-id.
import { db } from 'hub:db'

// A dotted setting name such as llm.enabled or staff.roles.0.
const SETTING_KEY = /^[\w-]+(?:\.[\w-]+){0,7}$/

export default defineEventHandler(async (event) => {
  const { guild, body, requestId } = await requireRuntime(event)
  if (!requestId) throw createError({ statusCode: 400, statusMessage: 'Send x-reeve-request-id' })
  const input = body as { files?: unknown, source?: unknown, savedBy?: unknown, key?: unknown, basedOn?: unknown } | null
  const parsed = parseBundle(input?.files)
  if ('problem' in parsed) throw createError({ statusCode: 400, statusMessage: parsed.problem })
  // ADR 0033: `discord` names the member who ran /config set; `expiry` is a timed change running out, with
  // the setting it restored. A missing source means discord (runtimes from before the change).
  const source = input?.source ?? 'discord'
  const savedBy = input?.savedBy ?? null
  const key = input?.key ?? null
  const basedOn = input?.basedOn
  if (source !== 'discord' && source !== 'expiry') throw createError({ statusCode: 400, statusMessage: 'source' })
  if (source === 'discord' && (typeof savedBy !== 'string' || !SNOWFLAKE.test(savedBy))) throw createError({ statusCode: 400, statusMessage: 'savedBy' })
  if (source === 'expiry' && savedBy !== null) throw createError({ statusCode: 400, statusMessage: 'savedBy' })
  if (source === 'expiry' ? !(typeof key === 'string' && SETTING_KEY.test(key)) : key !== null) throw createError({ statusCode: 400, statusMessage: 'key' })
  if (basedOn !== null && !(Number.isInteger(basedOn) && (basedOn as number) > 0)) throw createError({ statusCode: 400, statusMessage: 'basedOn' })
  if (!await serverExists(db, guild)) throw createError({ statusCode: 404, statusMessage: 'Not found' })

  const result = await recordDiscordVersion(db, guild, { files: parsed.files, source, savedBy: savedBy as string | null, key: key as string | null, basedOn: basedOn as number | null, requestId }, new Date())
  if (result.outcome === 'conflict') {
    setResponseStatus(event, 409)
    return { live: result.live }
  }
  setResponseStatus(event, 201)
  return { version: result.version }
})
