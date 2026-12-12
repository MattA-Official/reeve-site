// The server's live config and its recent versions, for a manager of the server.
import { defineEventHandler, getRouterParam } from 'nuxt/server'
import { db } from 'hub:db'
import { configHistory, liveConfig } from '../../../../../../server/utils/config-store'
import { guildParam } from '../../../utils/config-routes'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  await requireManager(event, guild, 'admin')
  return { live: await liveConfig(db, guild), history: await configHistory(db, guild) }
})
