// A change to the config in words, for the review before saving and for History: "Tickets channel changed
// from #help to #tickets". A setting is named by its form label where it has one, and by its key otherwise.
import { CHANNEL_FIELDS, type Change } from '../utils/config-form'
import { useConfigDraft } from './useConfigDraft'

export function useChangeWords(): (change: Change) => string {
  const { t } = useI18n()
  const draft = useConfigDraft()
  const CHANNEL_KEYS = new Set(CHANNEL_FIELDS.map(f => f.key))

  function setting(change: Change): string {
    const [head, key] = change.path.split('.')
    if (change.file === 'warden.toml' && head === 'channels' && key && CHANNEL_KEYS.has(key)) return t(`dashboard.config.form.channels.fields.${key}.label`)
    return change.file === 'warden.toml' ? change.path : `${change.file} ${change.path}`
  }

  // A channel ID reads as its name when the server has it.
  function value(change: Change, raw: string | null): string {
    if (raw === null) return t('dashboard.config.form.review.notSet')
    if (change.path.startsWith('channels.')) {
      // 0 is how the example files leave a required channel unset.
      if (raw === '0') return t('dashboard.config.form.review.notSet')
      const name = draft.channelName(raw)
      if (name) return `#${name}`
    }
    return raw
  }

  function describe(change: Change): string {
    if (!change.path) return t('dashboard.config.form.review.fileChanged', { file: change.file })
    if (change.before === null) return t('dashboard.config.form.review.set', { setting: setting(change), value: value(change, change.after) })
    if (change.after === null) return t('dashboard.config.form.review.removed', { setting: setting(change) })
    return t('dashboard.config.form.review.changed', { setting: setting(change), before: value(change, change.before), after: value(change, change.after) })
  }

  return describe
}
