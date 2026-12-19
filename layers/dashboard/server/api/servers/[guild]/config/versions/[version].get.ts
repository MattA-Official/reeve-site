// One saved version's files, for Restore in the History section: the page loads them into the form for
// review, and saving them makes a new version. Owner or Administrator, as for every config route.
import { createError, defineEventHandler, getRouterParam } from 'nuxt/server'
import { db } from 'hub:db'
import { configVersion } from '../../../../../../../../server/utils/config-store'
import { guildParam } from '../../../../../utils/config-routes'
import { requireManager } from '../../../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const param = getRouterParam(event, 'version') ?? ''
  if (!/^[1-9]\d{0,8}$/.test(param)) throw createError({ status: 404, statusText: 'Not found' })
  await requireManager(event, guild, 'admin')
  const row = await configVersion(db, guild, Number(param))
  if (!row) throw createError({ status: 404, statusText: 'Not found' })
  return { version: row.version, files: row.files }
})
