import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { foreignIds, idNote, idsInRaw, remapIds, suggestions, zipFiles } from '../../layers/dashboard/app/utils/config-share'
import { historyRows } from '../../layers/dashboard/server/utils/config-history'
import { featureStatus } from '../../layers/dashboard/app/utils/config-form'
import * as warden from '../../layers/dashboard/app/wasm/warden-config/warden_config_web.js'

const names = {
  channels: [
    { id: '400000000000000001', name: 'appeals' },
    { id: '400000000000000002', name: 'mod-log' },
    { id: '400000000000000003', name: 'tickets' },
  ],
  roles: [
    { id: '500000000000000001', name: 'Moderators' },
    { id: '500000000000000002', name: 'Admins' },
  ],
}

describe('names beside IDs', () => {
  it('reads one ID or a list of IDs, and nothing else', () => {
    expect(idsInRaw('400000000000000001')).toEqual(['400000000000000001'])
    expect(idsInRaw('[500000000000000001, 500000000000000002]')).toEqual(['500000000000000001', '500000000000000002'])
    expect(idsInRaw('[]')).toEqual([])
    expect(idsInRaw('"400000000000000001"')).toBeNull()
    expect(idsInRaw('0')).toBeNull()
  })

  it('names channels with # and roles with @, or nothing when one is unknown', () => {
    expect(idNote('400000000000000003', names)).toBe('#tickets')
    expect(idNote('[500000000000000001, 500000000000000002]', names)).toBe('@Moderators, @Admins')
    expect(idNote('[500000000000000001, 999999999999999999]', names)).toBeNull()
    expect(idNote('400000000000000003', null)).toBeNull()
  })

  it('writes the name beside the ID through Warden, keeping the file valid TOML', () => {
    warden.initSync({ module: readFileSync(new URL('../../layers/dashboard/app/wasm/warden-config/warden_config_web_bg.wasm', import.meta.url)) })
    const text = '[channels]\ntickets = 400000000000000003 # #old-name\n'
    const answer = JSON.parse(warden.note(text, JSON.stringify(['channels', 'tickets']), idNote('400000000000000003', names) ?? undefined))
    expect(answer.text).toBe('[channels]\ntickets = 400000000000000003  # #tickets\n')
  })
})

describe('paste check', () => {
  const pasted = `[channels]
appeals_forum = 2290017734450011201   # #ban-appeals
log_moderation = 2290017734450011207  # #modlog
tickets = 400000000000000003          # #tickets

[staff.roles.mods]
roles = [2290017734450011290]         # @Mods
`

  it('finds the IDs this server lacks, with the names written beside them', () => {
    expect(foreignIds(pasted, names)).toEqual([
      { id: '2290017734450011201', key: 'channels.appeals_forum', wasNamed: '#ban-appeals', kind: 'channel' },
      { id: '2290017734450011207', key: 'channels.log_moderation', wasNamed: '#modlog', kind: 'channel' },
      { id: '2290017734450011290', key: 'staff.roles.mods.roles', wasNamed: '@Mods', kind: 'role' },
    ])
  })

  it('guesses a role from the key when no name was written', () => {
    const [found] = foreignIds('[automod]\nexempt_roles = [2290017734450011290]\n', names)
    expect(found).toMatchObject({ wasNamed: null, kind: 'role' })
  })

  it('offers the same name first, then the closest, and nothing when none is close', () => {
    const [appeals, modlog, mods] = foreignIds(pasted, names)
    expect(suggestions(modlog!, names)[0]).toEqual({ id: '400000000000000002', name: 'mod-log', match: 'same' })
    expect(suggestions(mods!, names)[0]).toMatchObject({ name: 'Moderators', match: 'closest' })
    expect(suggestions(appeals!, names)[0]).toMatchObject({ name: 'appeals', match: 'closest' })
    const far = { id: '1', key: 'channels.x', wasNamed: '#zzzz', kind: 'channel' as const }
    expect(suggestions(far, names).every(s => s.match === null)).toBe(true)
  })

  it('puts this server\'s IDs and names in place of the pasted ones', () => {
    const [, modlog, mods] = foreignIds(pasted, names)
    const out = remapIds(pasted, [
      { from: modlog!, to: { id: '400000000000000002', name: 'mod-log', match: 'same' } },
      { from: mods!, to: { id: '500000000000000001', name: 'Moderators', match: 'closest' } },
    ])
    expect(out).toContain('log_moderation = 400000000000000002  # #mod-log')
    expect(out).toContain('roles = [500000000000000001]         # @Moderators')
    expect(out).toContain('appeals_forum = 2290017734450011201   # #ban-appeals')
  })
})

describe('paste check edge cases', () => {
  it('leaves strings alone and replaces only whole names in the comment', () => {
    const text = 'roles = [2290017734450011290, 500000000000000001]  # @Mod, @Moderators\nnote = "see @Mod and 2290017734450011290"  # @Mod\n'
    const [found] = foreignIds(text, names)
    expect(found).toMatchObject({ id: '2290017734450011290', wasNamed: '@Mod', kind: 'role' })
    const out = remapIds(text, [{ from: found!, to: { id: '500000000000000002', name: 'Admins', match: null } }])
    // @Mod becomes @Admins; @Moderators, which starts the same, stays.
    expect(out.split('\n')[0]).toBe('roles = [500000000000000002, 500000000000000001]  # @Admins, @Moderators')
    // The string is untouched, ID and all, and its line has no ID outside the string.
    expect(out.split('\n')[1]).toBe('note = "see @Mod and 2290017734450011290"  # @Mod')
  })

  it('reads IDs from a list written over several lines', () => {
    const text = '[staff.roles.mods]\nroles = [\n  2290017734450011290,  # @Mods\n  2290017734450011291,\n]\npreset = "moderator"\n'
    expect(foreignIds(text, names)).toEqual([
      { id: '2290017734450011290', key: 'staff.roles.mods.roles', wasNamed: null, kind: 'role' },
      { id: '2290017734450011291', key: 'staff.roles.mods.roles', wasNamed: null, kind: 'role' },
    ])
  })

  it('writes a name with $ in it as it is', () => {
    const text = 'roles = [2290017734450011290]  # @Mod\n'
    const [found] = foreignIds(text, names)
    const out = remapIds(text, [{ from: found!, to: { id: '500000000000000002', name: 'x$\'y$&', match: null } }])
    expect(out).toBe('roles = [500000000000000002]  # @x$\'y$&\n')
  })

  it('leaves text in a multi-line string alone', () => {
    const text = [
      'text = """',
      'Ask in 2290017734450011290 # not a comment',
      'roles = [2290017734450011291]',
      '"""',
      'roles = [2290017734450011292]  # @Mod',
      'body = \'\'\'',
      'x = 2290017734450011293',
      '\'\'\'',
      '',
    ].join('\n')
    const found = foreignIds(text, names)
    expect(found).toEqual([{ id: '2290017734450011292', key: 'roles', wasNamed: '@Mod', kind: 'role' }])
    const out = remapIds(text, [
      { from: found[0]!, to: { id: '500000000000000002', name: 'Admins', match: null } },
      { from: { id: '2290017734450011291', key: 'roles', wasNamed: null, kind: 'role' }, to: { id: '500000000000000001', name: 'Moderators', match: null } },
    ])
    expect(out).toBe(text.replace('2290017734450011292]  # @Mod', '500000000000000002]  # @Admins'))
  })
})

describe('feature needs', () => {
  it('names the channels each feature still needs', () => {
    const main = `[llm]\nenabled = true\n[llm.triage]\nmode = "shadow"\n[tickets.categories.help]\nadmin_only = false\n[tickets.categories.staff]\nadmin_only = true\n[channels]\nticket_queue = 400000000000000001\n`
    const status = featureStatus({ 'warden.toml': main })
    expect(status.ai).toMatchObject({ on: true })
    expect(status.ai.missing.map(f => f.key)).toEqual(['llm_admin_review'])
    expect(status.tickets.categories).toBe(2)
    expect(status.tickets.missing.map(f => f.key)).toEqual(['admin_ticket_queue'])
    expect(status.staffReports).toMatchObject({ mode: 'own_forum' })
    expect(status.staffReports.missing.map(f => f.key)).toEqual(['staff_reports_forum'])
    const off = featureStatus({ 'warden.toml': '[llm]\nenabled = true\n[reports]\nstaff_reports = "concerns"\n' })
    expect(off.ai).toEqual({ on: false, missing: [] })
    expect(off.staffReports).toEqual({ mode: 'concerns', missing: [] })
    expect(off.tickets).toEqual({ categories: 0, missing: [] })
  })
})

describe('download', () => {
  it('zips the files with their folders, readable by any unzip', () => {
    const files = { 'warden.toml': '[guild]\nid = 1\n', 'rules/public.toml': 'title = "Rules — £"\n' }
    const zip = Buffer.from(zipFiles(files, new Date(2026, 11, 19, 3, 40)))
    // End of central directory: two entries.
    const end = zip.lastIndexOf(Buffer.from([0x50, 0x4B, 0x05, 0x06]))
    expect(zip.readUInt16LE(end + 10)).toBe(2)
    // Each local entry holds its name and its text unchanged.
    let at = 0
    const read: Record<string, string> = {}
    while (zip.readUInt32LE(at) === 0x04034B50) {
      const size = zip.readUInt32LE(at + 18)
      const nameLength = zip.readUInt16LE(at + 26)
      const name = zip.subarray(at + 30, at + 30 + nameLength).toString('utf8')
      read[name] = zip.subarray(at + 30 + nameLength, at + 30 + nameLength + size).toString('utf8')
      at += 30 + nameLength + size
    }
    expect(read).toEqual(files)
    // Stored, not deflated.
    expect(zip.readUInt16LE(8)).toBe(0)
  })
})

describe('history', () => {
  const at = new Date('2026-12-14T21:27:00Z')
  const row = (version: number, files: Record<string, string>, extra: Partial<{ savedFrom: 'website' | 'discord' | 'expiry', changedKey: string | null, live: boolean }> = {}) => ({
    version, files, savedFrom: 'website' as const, savedBy: '366652352125599744', changedKey: null, savedAt: at, live: false, ...extra,
  })

  it('lists what changed since the version before, and nothing for one it cannot compare', () => {
    const rows = historyRows([
      row(3, { 'warden.toml': '[llm]\nenabled = true\n' }, { live: true }),
      row(2, { 'warden.toml': '[llm]\nenabled = false\n' }),
      row(1, { 'warden.toml': '' }),
    ])
    expect(rows[0]).toMatchObject({ version: 3, live: true, savedAt: at.toISOString(), more: 0 })
    expect(rows[0]!.changes).toEqual([{ file: 'warden.toml', path: 'llm.enabled', before: 'false', after: 'true' }])
    expect(rows[2]!.changes).toEqual([])
    // Version 5 shown alone: the one before it wasn't loaded.
    expect(historyRows([row(5, {})])[0]!.changes).toBeNull()
  })
})
