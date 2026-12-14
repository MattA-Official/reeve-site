// Change learned triage's mode from the Screening tab. Body: { mode: 'off' | 'shadow' | 'on', basedOn }.
// Rewrites only the line that sets `[llm.triage] mode`, then saves like any config change (config-save.ts),
// so the same check, owner rule and operators' switch apply. Anyone who manages the server may turn it
// off; only the owner may choose test or on. The person never sees the files, so a manager without
// Administrator may turn it off too.
import { createError, defineEventHandler, getRouterParam, readBody, setResponseStatus } from 'nuxt/server'
import { db } from 'hub:db'
import { liveConfig } from '../../../../../../../server/utils/config-store'
import { TRIAGE_MODES, withTriageMode } from '../../../../../../../server/utils/triage-mode'
import type { TriageMode } from '../../../../../../../server/utils/triage-mode'
import { guildParam } from '../../../../utils/config-routes'
import { saveConfig } from '../../../../utils/config-save'
import { requireManager } from '../../../../utils/dashboard-session'

export default defineEventHandler(async (event) => {
  const guild = guildParam(getRouterParam(event, 'guild'))
  const body = await readBody(event).catch(() => null) as { mode?: unknown, basedOn?: unknown } | null
  const mode = body?.mode
  if (!(TRIAGE_MODES as readonly unknown[]).includes(mode)) throw createError({ status: 400, statusText: 'mode' })
  const basedOn = body?.basedOn
  if (!(Number.isInteger(basedOn) && (basedOn as number) > 0)) throw createError({ status: 400, statusText: 'basedOn' })
  const { account, guild: managed } = await requireManager(event, guild, 'manage')

  const live = await liveConfig(db, guild)
  if (!live || live.version !== basedOn) {
    setResponseStatus(event, 409)
    return { error: 'changed' as const, live: live?.version ?? null }
  }
  const files = withTriageMode(live.files, mode as TriageMode)
  if (!files) {
    setResponseStatus(event, 422)
    return { error: 'triage_unreadable' as const }
  }
  return saveConfig(event, guild, { userId: account.userId, isOwner: managed.isOwner }, files, live.version)
})
