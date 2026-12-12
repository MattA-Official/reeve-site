// Save and reload: check with the bot, store the version, push it, and make it live once the bot has
// applied it. The person must still manage the server (asked of Discord now), and must have edited the
// version that is live: if someone saved since, 409 with the live version and the bot keeps what it has.
// Saving needs owner or Administrator, not just Manage Server, because the bundle holds internal rules and
// staff grants.
import { createError, defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { addWebsiteVersion, forceLive, liveConfig, makeLive } from '../../../../../../server/utils/config-store'
import { callRuntime, controlLink } from '../../../../../../server/utils/runtime'
import { filesFrom, guildParam, runtimeFailure } from '../../../utils/config-routes'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const { account } = await requireManager(event, guild, 'admin')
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
  if (version === null) return changed(event, guild)
  const pushed = await callRuntime(() => link.pushConfig(guild, { version, files }, basedOn as number | null)).catch(runtimeFailure)
  if (!pushed.applied) {
    if (pushed.reason === 'changed') return changed(event, guild)
    // Stored but not live: the bot kept the version it had.
    setResponseStatus(event, 422)
    return { error: 'not_applied', version }
  }
  if (!await makeLive(db, guild, version, basedOn as number | null)) {
    // A /config set landed between the check and here. Follow whatever the bot runs now.
    const status = await callRuntime(() => link.status(guild)).catch(runtimeFailure)
    if (status.configVersion !== version) return changed(event, guild)
    const replaced = (await liveConfig(db, guild))?.version ?? null
    await forceLive(db, guild, version)
    console.warn(`config: website version ${version} replaced version ${replaced} saved in Discord for ${guild}`)
    setResponseStatus(event, 201)
    return { version, replaced }
  }
  setResponseStatus(event, 201)
  return { version }
})

async function changed(event: Parameters<typeof setResponseStatus>[0], guild: string) {
  const live = await liveConfig(db, guild)
  setResponseStatus(event, 409)
  return { error: 'changed' as const, live: live?.version ?? null }
}
