// Check: the server's bot validates the files against its Discord cache and rules, and answers in words.
// Nothing is stored or applied.
import { defineEventHandler, getRouterParam, readBody } from 'nuxt/server'
import { callRuntime, controlLink } from '../../../../../../../server/utils/runtime'
import { filesFrom, guildParam, runtimeFailure } from '../../../../utils/config-routes'
import { requireManager } from '../../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  await requireManager(event, guild, 'admin')
  const files = filesFrom(await readBody(event).catch(() => null))
  const link = controlLink(event)
  return await callRuntime(() => link.check(guild, files)).catch(runtimeFailure)
})
