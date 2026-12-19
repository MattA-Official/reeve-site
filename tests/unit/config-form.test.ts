import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { changes, CHANNEL_FIELDS, channelValue, countsAsStaff, lineDiff, readToml, setupStatus, staffEntries } from '../../layers/dashboard/app/utils/config-form'
import { parseNewChannel } from '../../layers/dashboard/server/utils/new-channel'
import { createDirectoryCache } from '../../layers/dashboard/server/utils/directory-cache'
import { newAutomodRuleRaw } from '../../layers/dashboard/app/utils/config-settings'
import * as warden from '../../layers/dashboard/app/wasm/warden-config/warden_config_web.js'

const main = `[guild]
id = 912005226574258206

[staff.roles.admins]
roles = [912005226574258301] # @Admins
preset = "admin"

[staff.roles.support]
roles = [912005226574258302, 912005226574258303]
grants = ["tickets_takeover"]

[channels]
tickets = 912005226574258401 # #tickets
reports_forum = 0
`

describe('reading the files for the form', () => {
  it('reads IDs beyond a JavaScript number exactly, and 0 as unset', () => {
    const doc = readToml(main)
    expect(channelValue(doc, 'tickets')).toBe('912005226574258401')
    expect(channelValue(doc, 'reports_forum')).toBeNull()
    expect(channelValue(doc, 'rules')).toBeNull()
    expect(readToml('[channels')).toBeNull()
  })

  it('lists staff entries with what they hold', () => {
    const entries = staffEntries(readToml(main))
    expect(entries).toEqual([
      { name: 'admins', roles: ['912005226574258301'], preset: 'admin', grants: [], staff: null },
      { name: 'support', roles: ['912005226574258302', '912005226574258303'], preset: null, grants: ['tickets_takeover'], staff: null },
    ])
    expect(entries.map(countsAsStaff)).toEqual([true, false])
  })

  it('says what setup still needs', () => {
    const status = setupStatus({ 'warden.toml': main, 'rules/public.toml': '[rule."1"]\ntitle = "a"\ntext = "b"\n' })
    expect(status.hasConfigGrant).toBe(true)
    expect(status.channels.total).toBe(CHANNEL_FIELDS.filter(f => f.required).length)
    expect(status.channels.set).toBe(1)
    expect(status.channels.missing.map(f => f.key)).toContain('reports_forum')
    expect(status.rules).toEqual({ public: 1, internal: 0 })
  })
})

describe('reviewing changes', () => {
  it('lists each changed setting, added and removed ones too', () => {
    const after = main.replace('reports_forum = 0', 'reports_forum = 912005226574258402 # #reports').replace('grants = ["tickets_takeover"]\n', '')
    expect(changes('warden.toml', main, after)).toEqual([
      { file: 'warden.toml', path: 'channels.reports_forum', before: '0', after: '912005226574258402' },
      { file: 'warden.toml', path: 'staff.roles.support.grants', before: '["tickets_takeover"]', after: null },
    ])
  })

  it('counts a comment-only edit, and a file that no longer reads, as one change', () => {
    expect(changes('warden.toml', main, `# note\n${main}`)).toEqual([{ file: 'warden.toml', path: '', before: null, after: null }])
    expect(changes('warden.toml', main, '[guild')).toHaveLength(1)
    expect(changes('rules/ethics.md', 'a', 'b')).toEqual([{ file: 'rules/ethics.md', path: '', before: null, after: null }])
    expect(changes('warden.toml', main, main)).toEqual([])
  })

  it('shows a line diff with one line either side', () => {
    expect(lineDiff('a\nb\nc\nd\ne', 'a\nb\nC\nd\ne')).toEqual([
      { op: ' ', text: 'b' },
      { op: '-', text: 'c' },
      { op: '+', text: 'C' },
      { op: ' ', text: 'd' },
    ])
  })
})

describe('making a channel', () => {
  it('passes a well-formed request on, trimmed', () => {
    expect(parseNewChannel({ kind: 'forum', name: ' appeals ', staffOnly: ['912005226574258301'], tags: ['Open'] })).toEqual({
      channel: { kind: 'forum', name: 'appeals', parent: null, staffOnly: ['912005226574258301'], tags: ['Open'] },
    })
  })

  it('refuses anything else', () => {
    for (const bad of [null, { kind: 'voice', name: 'x' }, { kind: 'text', name: '' }, { kind: 'text', name: 'x', tags: ['Open'] }, { kind: 'text', name: 'x', parent: '1' }, { kind: 'text', name: 'x', staffOnly: ['@everyone'] }]) {
      expect(parseNewChannel(bad)).toHaveProperty('problem')
    }
  })
})

describe('the directory cache', () => {
  it('keeps a server for a minute and forgets it on request', () => {
    const cache = createDirectoryCache(60_000)
    const directory = { channels: [], roles: [] }
    cache.set('1', directory, 0)
    expect(cache.get('1', 59_999)).toBe(directory)
    expect(cache.get('1', 60_000)).toBeUndefined()
    cache.set('1', directory, 0)
    cache.forget('1')
    expect(cache.get('1', 1)).toBeUndefined()
  })
})

describe('the vendored Warden checker', () => {
  warden.initSync({ module: readFileSync(new URL('../../layers/dashboard/app/wasm/warden-config/warden_config_web_bg.wasm', import.meta.url)) })

  it('ties a problem to its setting', () => {
    const issues = JSON.parse(warden.check(JSON.stringify({ 'warden.toml': main }))) as { file: string, key: string }[]
    expect(issues.length).toBeGreaterThan(0)
    expect(issues.every(i => typeof i.message === 'string')).toBe(true)
  })

  it('edits one value and keeps its comment, and refuses a whole section', () => {
    const edited = JSON.parse(warden.set(main, JSON.stringify(['channels', 'tickets']), '912005226574258499'))
    expect(edited.before).toBe('912005226574258401')
    expect(edited.text).toContain('tickets = 912005226574258499 # #tickets')
    expect(JSON.parse(warden.set(main, JSON.stringify(['channels']), '1'))).toHaveProperty('error')
    expect(JSON.parse(warden.get(edited.text, JSON.stringify(['channels', 'tickets'])))).toBe('912005226574258499')
  })

  // Warden's example files, with a made-up ID for each 0, as Warden's own tests fill them in.
  const example = (name: string) => readFileSync(new URL(`../fixtures/warden-config/${name}`, import.meta.url), 'utf8')
  const bundle = (main: string) => ({
    'warden.toml': main,
    'automod.toml': example('automod.toml'),
    'rules/public.toml': example('public.toml'),
    'rules/internal.toml': example('internal.toml'),
    'rules/ethics.md': example('ethics.md'),
  })
  const check = (main: string) => JSON.parse(warden.check(JSON.stringify(bundle(main)))) as { key: string, message: string }[]

  it('takes Off on a public number, and Advise there as no entry at all', () => {
    expect(check(example('warden.toml'))).toEqual([])
    const off = JSON.parse(warden.set(example('warden.toml'), JSON.stringify(['llm', 'rules', '3', 'mode']), '"off"')).text as string
    expect(check(off)).toEqual([])
    // Warden refuses any other mode on a public number, so the form removes the entry for Advise.
    const advise = JSON.parse(warden.set(off, JSON.stringify(['llm', 'rules', '3', 'mode']), '"advise"')).text as string
    expect(check(advise).map(i => i.key)).toContain('llm.rules."3".mode')
    const removed = JSON.parse(warden.set(off, JSON.stringify(['llm', 'rules', '3', 'mode']), undefined)).text as string
    expect(removed).not.toContain('rules.3')
    expect(check(removed)).toEqual([])
  })

  it('adds an automod rule, then checks it under its key', () => {
    const raw = newAutomodRuleRaw('keyword', 'invites', '5', 'log_automod')
    const added = JSON.parse(warden.append(example('automod.toml'), JSON.stringify(['rule']), raw)) as { text: string, index: number }
    expect(added.index).toBe(6)
    const issues = (automod: string) => JSON.parse(warden.check(JSON.stringify({ ...bundle(example('warden.toml')), 'automod.toml': automod }))) as { key: string }[]
    expect(issues(added.text).map(i => i.key)).toContain('automod.toml rule.invites.keyword_filter')
    const filled = JSON.parse(warden.set(added.text, JSON.stringify(['rule', '6', 'keyword_filter']), '["*discord.gg*"]')).text as string
    expect(issues(filled)).toEqual([])
  })
})
