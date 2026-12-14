// Save and reload from the Configuration tab (config-save.ts). Saving needs owner or Administrator, not
// just Manage Server, because the bundle holds internal rules and staff grants.
import { createError, defineEventHandler, getRouterParam, readBody } from 'nuxt/server'
import { filesFrom, guildParam } from '../../../utils/config-routes'
import { saveConfig } from '../../../utils/config-save'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const { account, guild: managed } = await requireManager(event, guild, 'admin')
  const body = await readBody(event).catch(() => null) as { basedOn?: unknown } | null
  const files = filesFrom(body)
  const basedOn = body?.basedOn ?? null
  if (basedOn !== null && !(Number.isInteger(basedOn) && (basedOn as number) > 0)) throw createError({ status: 400, statusText: 'basedOn' })
  return saveConfig(event, guild, { userId: account.userId, isOwner: managed.isOwner }, files, basedOn as number | null)
})
