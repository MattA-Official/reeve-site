// The Screening tab (board Site-Citation-Dashboard-Screening): learned triage's mode as the live config
// writes it, whether the operators allow it, who is asking, the allowance card once 80% is used, and the
// runtime's counts: every day of the last 31, and usage rows for the last 1, 7 or 31 days (?days=).
// Counts only: no messages, no members.
// Anyone who manages the server may look, and may turn screening off; changing anything else needs the
// owner (POST screening/mode).
import { createError, defineEventHandler, getQuery, getRouterParam } from 'nuxt/server'
import { eq } from 'drizzle-orm'
import { db } from 'hub:db'
import { servers } from 'hub:db:schema'
import { liveConfig } from '../../../../../../server/utils/config-store'
import { currentPeriod, limitFor } from '../../../../../../server/utils/meter'
import { callRuntime, controlLink } from '../../../../../../server/utils/runtime'
import { everyDay, nearLimit, spanFrom, spanRange } from '../../../../../../server/utils/screening'
import { triageMode, triageNeeds } from '../../../../../../server/utils/triage-mode'
import { guildParam, runtimeFailure } from '../../../utils/config-routes'
import { requireManager } from '../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const span = spanFrom(getQuery(event).days ?? '7')
  if (span === null) throw createError({ status: 400, statusText: 'days' })
  const { guild: managed } = await requireManager(event, guild)
  const now = new Date()
  const month = spanRange(31, now)
  const ledgerRange = spanRange(span, now)

  const [server] = await db.select({ triageAllowed: servers.triageAllowed }).from(servers).where(eq(servers.id, guild))
  const live = await liveConfig(db, guild)
  const period = await currentPeriod(db, guild, now)
  const limit = await limitFor(db, guild, period.start, now)
  const link = controlLink(event)
  const counts = await callRuntime(() => link.screening(guild, month.from, month.to)).catch(runtimeFailure)
  const usage = span === 31 ? counts : await callRuntime(() => link.screening(guild, ledgerRange.from, ledgerRange.to)).catch(runtimeFailure)

  return {
    // Null when the live files can't be read here; the page then says so and offers only off.
    mode: live ? triageMode(live.files) : 'off',
    liveVersion: live?.version ?? null,
    // What the files still lack before screening reads anything (triage-mode.ts).
    needs: live ? triageNeeds(live.files) : ['llm_enabled', 'admin_review_forum'],
    allowed: server?.triageAllowed ?? false,
    isOwner: managed.isOwner,
    near: nearLimit(limit),
    periodEnd: period.end,
    span,
    // Safeguarding counts are for the owner and Administrators, who get the alerts; not for Manage Server.
    showSafeguarding: managed.isAdmin,
    days: everyDay(counts.days, month.from, month.to).map(day => (managed.isAdmin ? day : { ...day, safeguarding: null })),
    ledger: usage.ledger,
    truncated: usage.truncated,
  }
})
