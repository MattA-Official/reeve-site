// The servers the signed-in person manages in Reeve, for the dashboard's server switcher (D1).
import { defineEventHandler } from 'nuxt/server'
import { db } from 'hub:db'
import { managedServers } from '../../../../../server/utils/owner-store'
import { requireAccount } from '../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event)
  return { servers: await managedServers(db, account.userId) }
})
