// Every server's health for an operator (O1): the runtime's last report, open alerts, and what the
// runtime says now through ControlLink. Counts, states and times only.
import { defineEventHandler } from 'nuxt/server'
import { db } from 'hub:db'
import { operatorHealth } from '../../../../../server/utils/health-check'
import { controlLink, type ControlLink } from '../../../../../server/utils/runtime'
import { requireOperator } from '../../utils/dashboard-session'
import { actionBy } from '../../utils/operator-routes'

const STATUS_TIMEOUT_MS = 3_000
// Asking the runtime about more servers than this at once would be slow; the rest show their report only.
const STATUS_CALLS = 50

type Live = Awaited<ReturnType<ControlLink['status']>> | 'unreachable' | null

async function liveStatus(link: ControlLink, guild: string): Promise<Live> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      link.status(guild),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('unavailable: timed out')), STATUS_TIMEOUT_MS)
      }),
    ])
  }
  catch {
    return 'unreachable'
  }
  finally {
    clearTimeout(timer)
  }
}

export default defineEventHandler(async (event) => {
  const { userId } = await requireOperator(event)
  const rows = await operatorHealth(db, actionBy(userId, 'view health'))
  let link: ControlLink | null
  try {
    link = controlLink(event)
  }
  catch {
    link = null
  }
  const asked = rows.filter(row => row.watched).slice(0, STATUS_CALLS).map(row => row.id)
  const live = new Map<string, Live>(link
    ? await Promise.all(asked.map(async guild => [guild, await liveStatus(link, guild)] as const))
    : [])
  return {
    runtimeLinked: link !== null,
    checkedAt: new Date(),
    servers: rows.map(row => ({ ...row, runtime: live.get(row.id) ?? null })),
  }
})
