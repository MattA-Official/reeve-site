// The server's saved versions, newest first, each with what changed since the one before it, for the
// History section (board: Site-Citation-Dashboard-Config, History). Owner or Administrator, as for every
// config route: the files name admin-only channels.
import { defineEventHandler, getRouterParam } from 'nuxt/server'
import { db } from 'hub:db'
import { configVersionsWithFiles } from '../../../../../../../server/utils/config-store'
import { historyRows, SHOWN } from '../../../../utils/config-history'
import { guildParam } from '../../../../utils/config-routes'
import { requireManager } from '../../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  await requireManager(event, guild, 'admin')
  return { versions: historyRows(await configVersionsWithFiles(db, guild, SHOWN)) }
})
