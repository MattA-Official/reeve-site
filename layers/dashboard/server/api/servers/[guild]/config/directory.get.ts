// The server's channels and roles, for the configuration form's pickers (warden ADR 0041). Owner or
// Administrator, as for every config route: the list names admin-only channels.
import { defineEventHandler, getRouterParam } from 'nuxt/server'
import { callRuntime, controlLink } from '../../../../../../../server/utils/runtime'
import { guildParam, runtimeFailure } from '../../../../utils/config-routes'
import { requireManager } from '../../../../utils/dashboard-session'
import { directoryCache } from '../../../../utils/directory-cache'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  // Fresh: the list names admin-only channels, so a lost Administrator role must count at once.
  await requireManager(event, guild, 'admin', { fresh: true })
  const cached = directoryCache.get(guild, Date.now())
  if (cached) return cached
  const link = controlLink(event)
  const directory = await callRuntime(() => link.directory(guild)).catch(runtimeFailure)
  directoryCache.set(guild, directory, Date.now())
  return directory
})
