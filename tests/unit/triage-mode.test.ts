import { describe, expect, it } from 'vitest'
import { triageGate, triageMode, triageNeeds, withTriageMode } from '../../server/utils/triage-mode'

const main = `[guild]
id = 912005226574258206

[channels]
rules = 912005226574258209

[llm]
enabled = true

[llm.triage]
# The owner's choice.
mode = "off" # off, shadow or on
audit_per_thousand = 5

[retention]
messages = 30
`

describe('reading the mode', () => {
  it('reads Discord IDs written as bare integers', () => {
    expect(triageMode({ 'warden.toml': main })).toBe('off')
    expect(withTriageMode({ 'warden.toml': main }, 'shadow')).not.toBeNull()
  })

  it('is off when nothing sets it', () => {
    expect(triageMode({ 'warden.toml': '[guild]\nid = "1"\n' })).toBe('off')
  })

  it('reads warden.toml, and the local file wins', () => {
    expect(triageMode({ 'warden.toml': main.replace('"off"', '"shadow"') })).toBe('shadow')
    expect(triageMode({ 'warden.toml': main, 'warden.local.toml': '[llm.triage]\nmode = "on"\n' })).toBe('on')
    expect(triageMode({ 'warden.toml': main, 'warden.local.toml': 'llm.triage.mode = "shadow"\n' })).toBe('shadow')
  })

  it('reads dotted keys and inline tables', () => {
    expect(triageMode({ 'warden.toml': '[llm]\ntriage = { mode = "on" }\n' })).toBe('on')
  })

  it('is null for text it cannot read or a value that is not a mode', () => {
    expect(triageMode({ 'warden.toml': '[llm.triage\nmode = "on"' })).toBeNull()
    expect(triageMode({ 'warden.toml': '[llm.triage]\nmode = "all"\n' })).toBeNull()
    expect(triageMode({ 'warden.toml': main, 'warden.local.toml': 'nope = ' })).toBeNull()
  })
})

describe('who may change it', () => {
  it('lets anyone turn it off or keep the mode the bot has', () => {
    expect(triageGate('on', 'off', false, false)).toBe('ok')
    expect(triageGate('on', 'on', false, false)).toBe('ok')
  })

  it('needs the operators to allow it, then the owner', () => {
    expect(triageGate('off', 'shadow', true, false)).toBe('not_allowed')
    expect(triageGate('off', 'shadow', false, true)).toBe('owner_only')
    expect(triageGate('shadow', 'on', false, true)).toBe('owner_only')
    expect(triageGate('off', 'on', true, true)).toBe('ok')
  })
})

describe('changing it', () => {
  it('changes only the mode line, keeping its comment', () => {
    const files = withTriageMode({ 'warden.toml': main }, 'shadow')
    expect(files?.['warden.toml']).toBe(main.replace('mode = "off" # off', 'mode = "shadow" # off'))
  })

  it('adds the line to an existing table, or the table at the end', () => {
    expect(withTriageMode({ 'warden.toml': '[llm.triage]\naudit_per_thousand = 5\n' }, 'on')?.['warden.toml']).toBe('[llm.triage]\nmode = "on"\naudit_per_thousand = 5\n')
    expect(withTriageMode({ 'warden.toml': '[guild]\nid = "1"' }, 'on')?.['warden.toml']).toBe('[guild]\nid = "1"\n\n[llm.triage]\nmode = "on"\n')
  })

  it('changes the local file when that is where the mode is set', () => {
    const files = withTriageMode({ 'warden.toml': main, 'warden.local.toml': '[llm.triage]\nmode = \'shadow\'\n' }, 'off')
    expect(files?.['warden.toml']).toBe(main)
    expect(files?.['warden.local.toml']).toBe('[llm.triage]\nmode = "off"\n')
  })

  it('does not touch a mode line in another table', () => {
    const text = '[llm.stage1]\nmode = "gate"\n'
    expect(withTriageMode({ 'warden.toml': text }, 'on')?.['warden.toml']).toBe(`${text}\n[llm.triage]\nmode = "on"\n`)
  })

  it('refuses a layout it cannot change safely', () => {
    expect(withTriageMode({ 'warden.toml': '[llm]\ntriage = { mode = "off" }\n' }, 'on')).toBeNull()
    expect(withTriageMode({ 'warden.toml': 'llm.triage.mode = "off"\n' }, 'on')).toBeNull()
  })

  it('refuses when a mode line sits inside a multi-line string', () => {
    const text = '[llm.triage]\nnote = """\nmode = "off"\n"""\nmode = "off"\n'
    expect(withTriageMode({ 'warden.toml': text }, 'on')).toBeNull()
  })

  it('keeps Windows line endings', () => {
    const files = withTriageMode({ 'warden.toml': '[llm.triage]\r\nmode = "off"\r\n' }, 'on')
    expect(files?.['warden.toml']).toBe('[llm.triage]\r\nmode = "on"\r\n')
  })
})

describe('what screening still needs', () => {
  it('names AI and the admin forum when the files lack them', () => {
    expect(triageNeeds({ 'warden.toml': '[guild]\nid = 912005226574258206\n' })).toEqual(['llm_enabled', 'admin_review_forum'])
  })

  it('reads both from the local file first', () => {
    const files = { 'warden.toml': '[llm]\nenabled = false\n', 'warden.local.toml': '[llm]\nenabled = true\n[channels]\nllm_admin_review = 1556677260373921999\n' }
    expect(triageNeeds(files)).toEqual([])
  })
})
