import { describe, expect, it } from 'vitest'
import { readToml } from '../../layers/dashboard/app/utils/config-form'
import { DURATION, SETTINGS, actionsRaw, aiAllowed, automodRuleSettings, automodRules, newManagedKey, valueAt, automodCiting, compareRefs, effectiveMode, internalRules, nextRef, safeguarded, settingKey, settingValue, ticketCategories } from '../../layers/dashboard/app/utils/config-settings'

const find = (section: keyof typeof SETTINGS, key: string) => SETTINGS[section].find(s => s.path.join('.') === key)!

describe('plain settings', () => {
  it('shows the default while a key is left out, and the written value once set', () => {
    const doc = readToml('[reports]\nrate_limit_per_hour = 5\n[logging]\nignore_channels = [400000000000000001]\n')
    expect(settingValue(doc, find('reports', 'reports.rate_limit_per_hour'))).toEqual({ value: 5, written: true })
    expect(settingValue(doc, find('reports', 'reports.context_messages'))).toEqual({ value: 10, written: false })
    expect(settingValue(doc, find('logging', 'logging.ignore_channels'))).toEqual({ value: ['400000000000000001'], written: true })
    expect(settingValue(doc, find('logging', 'logging.log_voice.enabled'))).toEqual({ value: true, written: false })
  })

  it('reads lengths as Warden writes them', () => {
    expect(['10m', '6h', '28d', '1w'].every(d => DURATION.test(d))).toBe(true)
    expect(['0d', '1y', '1 h', ''].some(d => DURATION.test(d))).toBe(false)
  })

  it('lists ticket categories with their handling and question count', () => {
    const doc = readToml('[tickets.categories.safety]\nlabel = "Safety"\nhandled_by = ["admins"]\nclaimable_by = ["admins"]\nsafeguarding = true\nllm_enabled = false\nsend_transcript = false\nopen = false\nquestions = [{ id = "what", label = "What?", style = "short", required = true }]\n')
    expect(ticketCategories(doc)).toEqual([{
      key: 'safety', label: 'Safety', description: '', handledBy: ['admins'], claimableBy: ['admins'], adminOnly: false,
      safeguarding: true, llmEnabled: false, sendTranscript: false, retentionDays: null, maxOpen: null, open: false, questions: 1,
    }])
  })
})

describe('the rules files', () => {
  it('orders rule numbers naturally and finds the next free one', () => {
    expect(['10', '3.10', '3.2', '3', '3.2.a', '2'].sort(compareRefs)).toEqual(['2', '3', '3.2', '3.2.a', '3.10', '10'])
    expect(nextRef(['1', '2', '6'])).toBe('7')
    expect(nextRef(['3.1', '3.2', '3.2.a', '4.1'], '3')).toBe('3.3')
    expect(nextRef([], '5')).toBe('5.1')
  })

  it('lets AI see a rule only when every rule above it allows AI and none is safeguarding', () => {
    const rules = internalRules({ rule: {
      '3.1': { title: 'a', guidance: 'g', llm_enabled: true },
      '3.1.a': { title: 'b', guidance: 'g', llm_enabled: true },
      '3.2': { title: 'c', guidance: 'g', llm_enabled: true, safeguarding: true },
      '3.2.a': { title: 'd', guidance: 'g', llm_enabled: true },
      '4.1': { title: 'e', guidance: 'g', llm_enabled: false },
    } })
    expect(aiAllowed(rules, '3.1.a')).toBe(true)
    expect(aiAllowed(rules, '3.2.a')).toBe(false)
    expect(aiAllowed(rules, '4.1')).toBe(false)
    expect(aiAllowed(rules, '9.9')).toBe(false)
  })

  it('counts the AutoMod rules that cite a rule or one under it, and names keys as Warden does', () => {
    const automod = { rule: [{ rule_refs: ['3'] }, { rule_refs: ['3.2', '5'] }, { rule_refs: ['4'] }] }
    expect(automodCiting(automod, '3')).toBe(2)
    expect(automodCiting(automod, '6')).toBe(0)
    expect(settingKey({ path: ['llm', 'rules', '3', 'mode'], kind: 'choice', def: null })).toBe('llm.rules."3".mode')
    expect(settingKey({ path: ['rule', '3.1', 'title'], kind: 'text', def: null })).toBe('rule."3.1".title')
  })
})

describe('AI modes per rule', () => {
  const llm = readToml('[llm.rules."3"]\nmode = "off"\n\n[llm.rules."4.1"]\nmode = "act"\nact_threshold = 0.9\n\n[llm.rules."5.1"]\nact_threshold = 0.8\n')?.llm as Record<string, unknown>

  it('follows the closest rule with an entry, as Warden does', () => {
    expect(effectiveMode(llm.rules, '3.1')).toEqual({ mode: 'off', from: '3', threshold: null })
    expect(effectiveMode(llm.rules, '4.1.a')).toEqual({ mode: 'act', from: '4.1', threshold: 0.9 })
    expect(effectiveMode(llm.rules, '4.1')).toEqual({ mode: 'act', from: '4.1', threshold: 0.9 })
    expect(effectiveMode(llm.rules, '6.1')).toEqual({ mode: 'advise', from: null, threshold: null })
  })

  it('reads an entry with no mode as Advise, whatever is above it', () => {
    expect(effectiveMode(llm.rules, '5.1.b')).toEqual({ mode: 'advise', from: '5.1', threshold: 0.8 })
  })

  it('counts a safeguarding rule above as safeguarding', () => {
    const rules = internalRules(readToml('[rule."3.1"]\ntitle = "a"\nguidance = "g"\nllm_enabled = false\nsafeguarding = true\n\n[rule."3.1.a"]\ntitle = "b"\nguidance = "g"\nllm_enabled = true\n'))
    expect(safeguarded(rules, '3.1.a')).toBe(true)
    expect(safeguarded(rules, '3.2')).toBe(false)
  })
})

describe('automod rules', () => {
  const doc = readToml('[automod]\nexempt_staff = false\n\n[[rule]]\nmanaged_key = "scam_links"\ntrigger = "keyword"\nkeyword_filter = ["*scam*"]\nactions = [{ type = "timeout", minutes = 30 }, { type = "block_message" }]\nrule_refs = ["5"]\n\n[[rule]]\nmanaged_key = "spam"\nname = "Spam"\ntrigger = "spam"\nenabled = false\nactions = []\nrule_refs = ["5"]\n')

  it('reads each rule with its number, name and actions', () => {
    const rules = automodRules(doc)
    expect(rules.map(r => [r.index, r.managedKey, r.name, r.trigger, r.enabled])).toEqual([[0, 'scam_links', 'Scam links', 'keyword', true], [1, 'spam', 'Spam', 'spam', false]])
    expect(rules[0]!.actions).toEqual([{ type: 'timeout', minutes: 30 }, { type: 'block_message' }])
    expect(valueAt(doc, ['rule', '0', 'keyword_filter'])).toEqual(['*scam*'])
    expect(valueAt(doc, ['rule', '2', 'name'])).toBeUndefined()
  })

  it('writes the actions in Discord\'s order as one value', () => {
    expect(actionsRaw([{ type: 'timeout', minutes: 30 }, { type: 'send_alert', channel: 'log_automod' }, { type: 'block_message', customMessage: 'Blocked under Rule "5".' }]))
      .toBe('[{ type = "block_message", custom_message = "Blocked under Rule \\"5\\"." }, { type = "send_alert", channel = "log_automod" }, { type = "timeout", minutes = 30 }]')
  })

  it('names a rule\'s settings as Warden names its problems, by its key', () => {
    const settings = automodRuleSettings(automodRules(doc)[0]!, ['5'], true)
    expect(settings.map(settingKey)).toContain('automod.toml rule.scam_links.keyword_filter')
    expect(settings.find(s => s.path.at(-1) === 'presets')).toBeUndefined()
    expect(settings[0]!.path).toEqual(['rule', '0', 'name'])
  })

  it('picks a key not yet taken', () => {
    expect(newManagedKey('keyword', ['spam'])).toBe('keyword')
    expect(newManagedKey('keyword', ['keyword', 'keyword_2'])).toBe('keyword_3')
  })
})
