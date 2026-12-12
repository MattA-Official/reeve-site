// Save and reload: check with the bot, store the version, push it, and make it live once the bot has
// applied it. The person must still manage the server (asked of Discord now), and must have edited the
// version that is live: if someone saved since, 409 with the live version and nothing is stored.
import { createError, defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { addWebsiteVersion, liveConfig, makeLive } from '../../../../../../server/utils/config-store'
import { callRuntime, controlLink } from '../../../../../../server/utils/runtime'
import { filesFrom, guildParam, runtimeFailure } from '../../../utils/config-routes'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const { account } = await requireManager(event, guild)
  const body = await readBody(event).catch(() => null) as { basedOn?: unknown } | null
  const files = filesFrom(body)
  const basedOn = body?.basedOn ?? null
  if (basedOn !== null && !(Number.isInteger(basedOn) && (basedOn as number) > 0)) throw createError({ status: 400, statusText: 'basedOn' })

  const live = await liveConfig(db, guild)
  if ((live?.version ?? null) !== basedOn) {
    setResponseStatus(event, 409)
    return { error: 'changed', live: live?.version ?? null }
  }

  const link = controlLink(event)
  const checked = await callRuntime(() => link.check(guild, files)).catch(runtimeFailure)
  if (!checked.ok) {
    setResponseStatus(event, 422)
    return { error: 'invalid', errors: checked.errors }
  }

  const version = await addWebsiteVersion(db, guild, files, account.userId, new Date())
  const pushed = await callRuntime(() => link.pushConfig(guild, { version, files })).catch(runtimeFailure)
  if (!pushed.applied) {
    // Stored but not live: the bot kept the version it had.
    setResponseStatus(event, 422)
    return { error: 'not_applied', version }
  }
  await makeLive(db, guild, version)
  setResponseStatus(event, 201)
  return { version }
})
