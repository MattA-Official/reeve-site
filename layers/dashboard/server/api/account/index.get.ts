// The signed-in person's own account, for the Your account page: the plans they pay for that are still
// running, which must end before the account can be deleted.
import { defineEventHandler } from 'nuxt/server'
import { db } from 'hub:db'
import { runningPlans } from '../../../../../server/utils/account-erasure'
import { requireAccount } from '../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const account = await requireAccount(event)
  return { runningPlans: await runningPlans(db, account.userId) }
})
