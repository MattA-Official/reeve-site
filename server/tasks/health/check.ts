// The operator health check (O1), every five minutes: opens an alert when a server's bot goes quiet, loses
// Discord, falls behind its live config or misses a backup, clears it when that ends, and tells the
// operators' channel once for each. See server/utils/health-check.ts.
import { db } from 'hub:db'
import { markSent, runHealthCheck, type Notice } from '../../utils/health-check'
import { alertMessages, alertWebhook, noticeLine, postAlert, type RuntimeState } from '../../utils/operator-alerts'
import type { ControlLink } from '../../utils/runtime'

const STATUS_TIMEOUT_MS = 3_000
// At most this many runtime calls a run, so a wide outage can't use up the Worker's subrequests.
const STATUS_CALLS = 20

async function runtimeState(link: ControlLink, guild: string): Promise<RuntimeState> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const status = await Promise.race([
      link.status(guild),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('unavailable: timed out')), STATUS_TIMEOUT_MS)
      }),
    ])
    if (!status.provisioned) return 'not_provisioned'
    if (!status.running || status.suspended) return 'stopped'
    return status.setup ? 'setup' : 'running'
  }
  catch {
    return 'unreachable'
  }
  finally {
    clearTimeout(timer)
  }
}

export default defineTask({
  meta: { name: 'health:check', description: 'Alert operators when a server\'s bot looks unwell, and when it recovers' },
  async run({ context }) {
    const now = new Date()
    const outcome = await runHealthCheck(db, now)
    const config = useRuntimeConfig()
    const webhook = alertWebhook(config.operatorAlertWebhook)
    const counts = { watched: outcome.watched, started: outcome.started, cleared: outcome.cleared, unsent: outcome.notices.length }
    if (!webhook || outcome.notices.length === 0) {
      // Counts only. With no webhook, alerts stay recorded for the operator health page.
      if (outcome.started || outcome.cleared) console.warn(`health: ${outcome.started} started, ${outcome.cleared} cleared${webhook ? '' : ', no alert webhook set'}`)
      return { result: { ...counts, sent: 0 } }
    }

    // For a bot that has gone quiet, ask the runtime what it knows.
    let link: ControlLink | null
    try {
      link = controlLink({ context: context ?? {} })
    }
    catch {
      link = null
    }
    const lines: string[] = []
    let calls = 0
    for (const notice of outcome.notices) {
      let state: RuntimeState | undefined
      if (notice.kind === 'start' && notice.problem === 'silent' && calls < STATUS_CALLS) {
        calls++
        state = link ? await runtimeState(link, notice.serverId) : 'unreachable'
      }
      lines.push(noticeLine(notice, state))
    }

    // Each message carries whole lines; mark sent only the notices whose message went.
    const heading = `**Reeve ${config.operatorAlertEnvironment || 'local'} health check**`
    const messages = alertMessages(heading, lines)
    const sent: Notice[] = []
    let line = 0
    for (const message of messages) {
      if (!await postAlert(webhook, message.content)) break
      sent.push(...outcome.notices.slice(line, line + message.lines))
      line += message.lines
    }
    await markSent(db, sent, now)
    if (sent.length < outcome.notices.length) console.warn(`health: ${outcome.notices.length - sent.length} alerts not sent; trying again next run`)
    return { result: { ...counts, sent: sent.length } }
  },
})
