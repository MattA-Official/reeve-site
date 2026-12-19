// The daily lifecycle check (hosted build plan C6): writes the plans from config, moves servers between
// states (plan limits from the member count, grace ending, paid periods ending), and asks the runtime to
// remove servers 30 days after their paid period. Also forgets Stripe webhook events after 30 days, and
// erases idle dashboard accounts once a retention period is set. Runs daily; see nitro.scheduledTasks.
import { db } from 'hub:db'
import { eraseIdleAccounts } from '../../utils/account-erasure'
import { dailyCheck, markDeleted } from '../../utils/lifecycle'
import { syncPlans } from '../../utils/plans'
import { pruneWebhookEvents } from '../../utils/stripe-webhook'

export default defineTask({
  meta: { name: 'lifecycle:daily', description: 'Move servers between lifecycle states and refresh what they are entitled to' },
  async run({ context }) {
    const now = new Date()
    const settings = planSettings()
    const opened = settings ? await syncPlans(db, settings, now) : []
    const outcome = await dailyCheck(db, meterSettings(), now)
    const webhookEventsPruned = await pruneWebhookEvents(db, now)
    const accountsErased = await eraseIdleAccounts(db, billingStripe(), Number(useRuntimeConfig().accountRetentionMonths) || 0, now)

    let removed = 0
    let notRemoved = 0
    for (const guild of outcome.toRemove) {
      try {
        const link = controlLink({ context: context ?? {} })
        await callRuntime(() => link.remove(guild))
        if (await markDeleted(db, guild, now)) removed++
      }
      catch {
        // Tried again tomorrow. The guild ID is not logged here; the count is enough to notice.
        notRemoved++
      }
    }
    // Counts only.
    return { result: { plansOpened: opened.length, plansSkipped: settings === null, moved: outcome.moved.length, failed: outcome.failed, removed, notRemoved, webhookEventsPruned, accountsErased: accountsErased.erased, accountsKept: accountsErased.kept } }
  },
})
