// Builds queued exports through the runtime (Warden build plan R11 part 2), and ends expired or lost ones.
// Runs with the health check, every five minutes; see nitro.scheduledTasks.
import { db } from 'hub:db'
import { claimQueued, markFailed, markReady, tidyExports } from '../../utils/export-jobs'

export default defineTask({
  meta: { name: 'exports:build', description: 'Build queued data exports and expire old ones' },
  async run({ context }) {
    const now = new Date()
    const tidied = await tidyExports(db, now)
    let built = 0
    let failed = 0
    const claimed = await claimQueued(db, now)
    for (const row of claimed) {
      try {
        const link = controlLink({ context: context ?? {} })
        const written = await callRuntime(() => link.buildExport(row.serverId, row.id))
        if (await markReady(db, row.id, row.serverId, written)) built++
        else {
          await markFailed(db, row.id)
          failed++
        }
      }
      catch {
        // Never the guild or the runtime's words: the count is enough to notice, and the owner sees "didn't finish".
        await markFailed(db, row.id)
        failed++
      }
    }
    return { result: { built, failed, ...tidied } }
  },
})
