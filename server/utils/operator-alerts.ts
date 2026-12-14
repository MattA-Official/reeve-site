// Health alerts for Reeve's own operators (O1), posted to a Discord webhook in a private staff channel.
// Server names and IDs, problems and times only. The webhook URL is a secret
// (NUXT_OPERATOR_ALERT_WEBHOOK): it is never logged, and while it is unset alerts are recorded but not sent.
import type { HealthProblem } from '../db/schema/control'
import type { Notice } from './health-check'

// Discord's own webhook URLs only, so the secret can't point the site's requests anywhere else.
const WEBHOOK = /^https:\/\/(?:discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d{17,20}\/[\w-]{20,100}$/
// Discord allows 2,000 characters a message; leave room for the heading.
const MESSAGE_LIMIT = 1_900
const SEND_TIMEOUT_MS = 5_000

export function alertWebhook(value: unknown): string | null {
  return typeof value === 'string' && WEBHOOK.test(value.trim()) ? value.trim() : null
}

// What the runtime said about a bot when the check asked, for a server that has gone quiet.
export type RuntimeState = 'running' | 'setup' | 'stopped' | 'not_provisioned' | 'unreachable'

// Operator-facing words. These never reach a server's members or owners, so they live here, beside the
// only code that sends them, rather than in the site's locale files.
const PROBLEM_TEXT: Record<HealthProblem, string> = {
  silent: 'no health report for 75 minutes or more',
  gateway: 'the bot is not connected to Discord',
  config: 'the bot is not running the live config version',
  backup: 'no finished backup for more than 26 hours',
}
const RUNTIME_TEXT: Record<RuntimeState, string> = {
  running: 'The runtime says the bot is running.',
  setup: 'The runtime says the bot is waiting for a config that passes its check.',
  stopped: 'The runtime says the bot is stopped.',
  not_provisioned: 'The runtime has no bot for this server.',
  unreachable: 'The runtime did not answer.',
}

// Removes Discord formatting from a server's name, so it reads as written, and keeps it on one line.
// Cut to length first, so an escape is never split from its character.
// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').slice(0, 100)
  .replace(/[\\`*_~|>#[\]()<@:]/g, character => `\\${character}`)
const clock = (time: Date) => `${time.toISOString().slice(0, 16).replace('T', ' ')} UTC`

export function noticeLine(notice: Notice, runtime?: RuntimeState): string {
  const server = `${plain(notice.name)} (${notice.serverId})`
  const problem = PROBLEM_TEXT[notice.problem]
  switch (notice.kind) {
    case 'start':
      return `Problem: ${server}: ${problem}, since ${clock(notice.startedAt)}.${runtime ? ` ${RUNTIME_TEXT[runtime]}` : ''}`
    case 'clear':
      return `Cleared: ${server}: ${problem}, from ${clock(notice.startedAt)} until ${clock(notice.clearedAt ?? notice.startedAt)}.`
    case 'brief':
      return `Problem, now cleared: ${server}: ${problem}, from ${clock(notice.startedAt)} to ${clock(notice.clearedAt ?? notice.startedAt)}.`
  }
}

// Splits the lines into messages under Discord's limit, each with the heading. `lines` is how many of the
// given lines each message carries, in order, so the caller can mark exactly those as sent.
export function alertMessages(heading: string, lines: string[]): { content: string, lines: number }[] {
  const messages: { content: string, lines: number }[] = []
  let current = { content: heading, lines: 0 }
  for (const line of lines) {
    if (current.lines > 0 && current.content.length + 1 + line.length > MESSAGE_LIMIT) {
      messages.push(current)
      current = { content: heading, lines: 0 }
    }
    current = { content: `${current.content}\n${line}`, lines: current.lines + 1 }
  }
  if (current.lines > 0) messages.push(current)
  return messages
}

// Posts one message. False if Discord refused it or didn't answer in time; the caller tries again later.
// No mentions are allowed, so a server name can never ping anyone.
export async function postAlert(webhook: string, content: string, send: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await send(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    return response.ok
  }
  catch {
    return false
  }
}
