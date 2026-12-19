// Makes a missing channel, forum or category from the configuration form (warden ADR 0041). Owner or
// Administrator only. The bot checks its own permissions and records who asked in its audit log, so the
// signed-in account's Discord ID and name go with the request.
import { createError, defineEventHandler, getRouterParam, readBody } from 'nuxt/server'
import { callRuntime, controlLink } from '../../../../../../../server/utils/runtime'
import { guildParam, runtimeFailure } from '../../../../utils/config-routes'
import { requireManager } from '../../../../utils/dashboard-session'
import { directoryCache } from '../../../../utils/directory-cache'
import { parseNewChannel } from '../../../../utils/new-channel'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  // A Discord write: ask Discord again rather than trust the minute-old server list.
  const { account } = await requireManager(event, guild, 'admin', { fresh: true })
  const parsed = parseNewChannel(await readBody(event).catch(() => null))
  if ('problem' in parsed) throw createError({ status: 400, statusText: parsed.problem })
  const link = controlLink(event)
  // The name only labels the audit reason, beside the ID; no control characters, and kept short.
  const adminName = (account.name ?? '').replace(/\p{C}/gu, '').trim().slice(0, 80) || account.userId
  const answer = await callRuntime(() => link.createChannel(guild, { ...parsed.channel, admin: account.userId, adminName })).catch(runtimeFailure)
  if (answer.created) {
    directoryCache.forget(guild)
    return { created: true, channel: answer.channel }
  }
  // Only what the form reads: the runtime's own words stay on the server.
  if (answer.reason === 'limit') return { created: false, reason: 'limit', limit: answer.limit }
  return { created: false, reason: answer.reason, missing: answer.missing ?? [] }
})
