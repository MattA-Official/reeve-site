import { describe, expect, it, vi } from 'vitest'
import type { Notice } from '../../server/utils/health-check'
import { alertMessages, alertWebhook, noticeLine, postAlert } from '../../server/utils/operator-alerts'

const notice: Notice = {
  alertIds: [1],
  kind: 'start',
  serverId: '123456789012345678',
  name: '**Loud** @everyone',
  problem: 'silent',
  startedAt: new Date('2027-01-04T12:00:00Z'),
  clearedAt: null,
}

describe('the webhook setting', () => {
  it('accepts Discord webhook URLs only', () => {
    const url = 'https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_-0123456789'
    expect(alertWebhook(url)).toBe(url)
    expect(alertWebhook('')).toBeNull()
    expect(alertWebhook('https://example.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz')).toBeNull()
    expect(alertWebhook(`${url}?wait=true`)).toBeNull()
    expect(alertWebhook(undefined)).toBeNull()
  })
})

describe('alert lines', () => {
  it('names the server in plain text, the problem in words and the runtime state', () => {
    expect(noticeLine(notice, 'stopped')).toBe(
      'Problem: \\*\\*Loud\\*\\* \\@everyone (123456789012345678): no health report for 75 minutes or more, since 2027-01-04 12:00 UTC. The runtime says the bot is stopped.',
    )
    expect(noticeLine({ ...notice, name: 'Room', kind: 'clear', problem: 'gateway', clearedAt: new Date('2027-01-04T12:10:00Z') })).toBe(
      'Cleared: Room (123456789012345678): the bot is not connected to Discord, from 2027-01-04 12:00 UTC until 2027-01-04 12:10 UTC.',
    )
  })

  it('splits long batches under Discord\'s limit', () => {
    const lines = Array.from({ length: 40 }, (_, i) => `line ${i} ${'x'.repeat(90)}`)
    const messages = alertMessages('**Heading**', lines)
    expect(messages.length).toBeGreaterThan(1)
    for (const message of messages) {
      expect(message.content.length).toBeLessThanOrEqual(2000)
      expect(message.content.startsWith('**Heading**\n')).toBe(true)
    }
    expect(messages.flatMap(message => message.content.split('\n').slice(1))).toEqual(lines)
    expect(messages.reduce((sum, message) => sum + message.lines, 0)).toBe(lines.length)
  })

  it('keeps a name with line breaks on one line, and never splits an escape', () => {
    const line = noticeLine({ ...notice, name: 'Two\nlines\r\u2028here' })
    expect(line).not.toMatch(/[\n\r\u2028]/)
    expect(line).toContain('Two lines  here')
    expect(alertMessages('h', [line])).toEqual([{ content: `h\n${line}`, lines: 1 }])
    const long = noticeLine({ ...notice, name: `${'a'.repeat(99)}*tail` })
    expect(long).toContain(`${'a'.repeat(99)}\\* (`)
  })
})

describe('sending', () => {
  it('posts with no mentions allowed, and reports failure', async () => {
    const send = vi.fn(async () => new Response(null, { status: 204 }))
    expect(await postAlert('https://discord.com/api/webhooks/1/x', 'hello', send as unknown as typeof fetch)).toBe(true)
    expect(JSON.parse((send.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).toEqual({ content: 'hello', allowed_mentions: { parse: [] } })
    expect(await postAlert('https://discord.com/api/webhooks/1/x', 'hello', (async () => new Response(null, { status: 429 })) as unknown as typeof fetch)).toBe(false)
    expect(await postAlert('https://discord.com/api/webhooks/1/x', 'hello', (async () => Promise.reject(new Error('down'))) as unknown as typeof fetch)).toBe(false)
  })
})
