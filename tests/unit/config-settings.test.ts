import { describe, expect, it } from 'vitest'
import { readToml } from '../../layers/dashboard/app/utils/config-form'
import { DURATION, SETTINGS, settingValue, ticketCategories } from '../../layers/dashboard/app/utils/config-settings'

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
