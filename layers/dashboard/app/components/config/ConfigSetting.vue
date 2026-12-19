<!-- One plain setting of the Configuration form (Warden ADR 0041, step B3): its control, its key, its help,
the default it falls back to, and Reeve's problems with it. -->
<script setup lang="ts">
import { idsRaw, stringRaw, stringsRaw } from '../../utils/config-form'
import { DURATION, ID_KINDS, settingKey, settingValue, valueAt, type Setting } from '../../utils/config-settings'
import { useConfigDraft } from '../../composables/useConfigDraft'

// `words` names the setting's copy when its path holds a name, as a ticket category's does.
// `params` fill the label and help, as a rule number does in "Act threshold for rule {rule}".
const props = defineProps<{ setting: Setting, words?: string, params?: Record<string, string> }>()
const { t } = useI18n()
const draft = useConfigDraft()
const failed = ref('')
// Said politely after a channel is added or removed, since the list changes out of view.
const said = ref('')
const picked = ref('')

const key = computed(() => settingKey(props.setting))
const id = computed(() => `cfg-set-${(props.setting.file ?? '').replace(/\W/g, '-')}${key.value.replace(/\W/g, '-')}`)
const words = computed(() => props.words ?? `dashboard.config.form.settings.${key.value.replace(/\./g, '_')}`)
const current = computed(() => settingValue(draft.table(props.setting.file ?? 'warden.toml'), props.setting))
const multiline = computed(() => props.setting.kind === 'para' || props.setting.kind === 'lines')
const problems = computed(() => draft.issuesFor(key.value))

// What the box holds. Kept apart from the file while someone types: a re-render from another write
// landing would otherwise put the old value back before the change is read.
const typed = ref('')
const editingText = ref(false)
function asText(): string {
  const value = current.value.value
  if (props.setting.kind === 'durations') return (value as string[]).join(', ')
  if (props.setting.kind === 'lines') return Array.isArray(value) ? value.join('\n') : ''
  return String(value ?? '')
}
// A rejected entry stays in the box beside its error, so it can be put right.
function onBlur() {
  editingText.value = false
  if (!failed.value) typed.value = asText()
}
watch(() => asText(), (now) => {
  if (!editingText.value) typed.value = now
}, { immediate: true })

async function write(raw: string | null) {
  said.value = ''
  const reason = await draft.setValue(props.setting.path, raw, props.setting.file)
  failed.value = !reason ? '' : reason === 'checker' ? t('dashboard.config.form.checker.failed') : t('dashboard.config.form.editFailed', { reason })
}

const flagLabel = (flag: string) => props.setting.rawChoices ? flag : t(`${words.value}.choices.${flag}`)

// How a value reads in the default line and the choices.
function shown(value: unknown): string {
  const s = props.setting
  if (s.kind === 'bool') return t(value ? 'dashboard.config.form.settings.on' : 'dashboard.config.form.settings.off')
  if (s.kind === 'choice') return t(`${words.value}.choices.${String(value)}`)
  if (s.kind === 'duration') return value === 'none' ? t('dashboard.config.form.settings.none') : String(value)
  if (s.kind === 'flags') return (value as string[]).map(flagLabel).join(', ')
  if (Array.isArray(value)) return value.length ? value.join(', ') : t('dashboard.config.form.settings.empty')
  if (value === '' || value === null) return t('dashboard.config.form.settings.empty')
  return String(value)
}

// The setting's range, said before the box is written, since type="text" doesn't enforce min and max.
function outOfRange(value: number): string {
  const { min, max, above } = props.setting
  if (above !== undefined && (value <= above || (max !== undefined && value > max))) {
    return max !== undefined ? t('dashboard.config.form.settings.aboveUpTo', { min: above, max }) : t('dashboard.config.form.settings.above', { min: above })
  }
  if (min !== undefined && max !== undefined && (value < min || value > max)) return t('dashboard.config.form.settings.between', { min, max })
  if (min !== undefined && value < min) return t('dashboard.config.form.settings.atLeast', { min })
  if (max !== undefined && value > max) return t('dashboard.config.form.settings.atMost', { max })
  return ''
}
function onInt(event: Event) {
  const text = (event.target as HTMLInputElement).value.trim()
  if (text === '') return write(null)
  if (!/^\d+$/.test(text)) {
    failed.value = t('dashboard.config.form.settings.notWhole')
    return
  }
  failed.value = outOfRange(Number(text))
  if (failed.value) return
  return write(String(Number(text)))
}
// A number that may have a fraction, such as a budget in pounds or a share from 0 to 1.
function onDecimal(event: Event) {
  const text = (event.target as HTMLInputElement).value.trim()
  if (text === '') return write(null)
  if (!/^\d+(\.\d+)?$/.test(text)) {
    failed.value = t('dashboard.config.form.settings.notNumber')
    return
  }
  failed.value = outOfRange(Number(text))
  if (failed.value) return
  return write(String(Number(text)))
}
const onText = (event: Event) => {
  const text = (event.target as HTMLInputElement).value.trim()
  return write(text ? stringRaw(text) : null)
}
// One item a line; blank lines are dropped.
function onLines(event: Event) {
  const list = (event.target as HTMLTextAreaElement).value.split('\n').map(line => line.trim()).filter(Boolean)
  return write(list.length ? stringsRaw(list) : null)
}
function onChange(event: Event) {
  const kind = props.setting.kind
  if (kind === 'int') return onInt(event)
  if (kind === 'decimal') return onDecimal(event)
  if (kind === 'durations') return onDurations(event)
  if (kind === 'lines') return onLines(event)
  return onText(event)
}
function onDurations(event: Event) {
  const list = (event.target as HTMLInputElement).value.split(/[\s,]+/).filter(Boolean)
  const bad = list.filter(d => !DURATION.test(d))
  if (bad.length) {
    failed.value = t('dashboard.config.form.settings.badDurations', { list: bad.join(', ') })
    return
  }
  return write(stringsRaw(list))
}
const toggle = () => write(String(!current.value.value))
function toggleFlag(flag: string, on: boolean) {
  const now = current.value.value as string[]
  return write(stringsRaw(on ? [...now, flag] : now.filter(f => f !== flag)))
}

// For a wait: "none" and the lengths in the list it draws from.
const waits = computed(() => {
  const from = props.setting.choicesFrom
  const list = from ? valueAt(draft.main.value, from) : undefined
  const lengths = Array.isArray(list) ? list.filter((d): d is string => typeof d === 'string') : ['1d', '7d', '30d']
  const all = ['none', ...lengths]
  const value = String(current.value.value)
  return all.includes(value) ? all : [...all, value]
})

// Channels, categories and roles: chosen in the list, added by the button (WCAG 3.2.2).
const isIds = computed(() => ID_KINDS.includes(props.setting.kind))
// The words for what's picked: Channel, Category or Role.
const noun = computed(() => props.setting.kind === 'roles' ? 'Role' : props.setting.kind === 'categories' ? 'Category' : 'Channel')
const channelIds = computed(() => current.value.value as string[])
const channelLabel = (channelId: string) => {
  const name = props.setting.kind === 'roles' ? draft.roleName(channelId) : draft.channelName(channelId)
  if (!name) return t('dashboard.config.form.channels.notOnServer', { id: channelId })
  return props.setting.kind === 'roles' ? `@${name}` : props.setting.kind === 'categories' ? name : `#${name}`
}
const addable = computed(() => {
  const dir = draft.directory.value
  const all = props.setting.kind === 'roles'
    ? (dir?.roles ?? []).map(r => ({ id: r.id, name: r.name }))
    : (dir?.channels ?? []).filter(c => props.setting.kind === 'categories' ? c.kind === 'category' : true)
  return all.filter(c => !channelIds.value.includes(c.id))
})
async function addChannel() {
  if (!picked.value) {
    failed.value = t(`dashboard.config.form.settings.choose${noun.value}First`)
    return
  }
  const added = picked.value
  await write(idsRaw([...channelIds.value, added]))
  picked.value = ''
  if (!failed.value) said.value = t('dashboard.config.form.settings.addedChannel', { channel: channelLabel(added) })
  // Back to the list, so the next one can be chosen.
  await nextTick()
  document.getElementById(id.value)?.focus()
}
async function removeChannel(channelId: string) {
  const index = channelIds.value.indexOf(channelId)
  const label = channelLabel(channelId)
  await write(idsRaw(channelIds.value.filter(c => c !== channelId)))
  if (!failed.value) said.value = t('dashboard.config.form.settings.removedChannel', { channel: label })
  await nextTick()
  const buttons = document.querySelectorAll<HTMLButtonElement>(`#${id.value}-chips .rv-cfg-chip-remove`)
  ;(buttons[Math.min(index, buttons.length - 1)] ?? document.getElementById(id.value))?.focus()
}

// Keys with no default must be written: say so while one isn't.
const defaultLine = computed(() => {
  const { def } = props.setting
  if (def === null) return current.value.written ? '' : t(props.setting.optional ? 'dashboard.config.form.settings.notSet' : 'dashboard.config.form.settings.required')
  return t(current.value.written ? 'dashboard.config.form.settings.default' : 'dashboard.config.form.settings.usingDefault', { value: shown(def) })
})

// The "Use the default" button goes once pressed: focus moves to the setting's own control.
async function useDefault() {
  await write(null)
  await nextTick()
  const box = document.getElementById(id.value)
  const control = box?.matches('input, select, button') ? box : box?.querySelector<HTMLElement>('input, select, button')
  control?.focus()
}

const describedBy = computed(() => [
  `${id.value}-help`,
  problems.value.length ? `${id.value}-problem` : '',
  failed.value ? `${id.value}-failed` : '',
].filter(Boolean).join(' '))
const invalid = computed(() => problems.value.length || failed.value ? 'true' : undefined)
const grouped = computed(() => ['choice', 'flags', ...ID_KINDS].includes(props.setting.kind))
</script>

<template>
  <div
    class="rv-cfg-field"
    :role="grouped ? 'group' : undefined"
    :aria-labelledby="grouped ? `${id}-label` : undefined"
    :aria-describedby="grouped ? describedBy : undefined"
  >
    <div class="rv-cfg-field-head">
      <label
        v-if="!grouped"
        :id="`${id}-label`"
        :for="id"
      >{{ t(`${words}.label`, params ?? {}) }}</label>
      <span
        v-else
        :id="`${id}-label`"
      >{{ t(`${words}.label`, params ?? {}) }}</span>
      <code class="rv-code-inline">{{ key }}</code>
    </div>
    <span
      :id="`${id}-help`"
      class="rv-cfg-help"
    >
      {{ t(`${words}.help`, params ?? {}) }}
      {{ defaultLine }}
    </span>

    <div
      v-if="multiline"
      class="rv-cfg-field-row"
    >
      <textarea
        :id="id"
        v-model="typed"
        class="rv-input rv-cfg-textarea"
        rows="3"
        :aria-describedby="describedBy"
        :aria-invalid="invalid"
        spellcheck="true"
        @input="failed = ''"
        @focus="editingText = true"
        @blur="onBlur"
        @change="onChange"
      />
    </div>

    <div
      v-else-if="setting.kind === 'int' || setting.kind === 'decimal' || setting.kind === 'text' || setting.kind === 'durations'"
      class="rv-cfg-field-row"
    >
      <input
        :id="id"
        v-model="typed"
        class="rv-input"
        :class="{ 'rv-input-mono': setting.kind !== 'text' }"
        :type="setting.kind === 'int' ? 'number' : 'text'"
        :inputmode="setting.kind === 'int' ? 'numeric' : setting.kind === 'decimal' ? 'decimal' : undefined"
        :min="setting.min"
        :max="setting.max"
        :aria-describedby="describedBy"
        :aria-invalid="invalid"
        autocomplete="off"
        spellcheck="false"
        @input="failed = ''"
        @focus="editingText = true"
        @blur="onBlur"
        @change="onChange"
      >
    </div>

    <div
      v-else-if="setting.kind === 'duration'"
      class="rv-cfg-field-row"
    >
      <select
        :id="id"
        class="rv-input"
        :value="String(current.value)"
        :aria-describedby="describedBy"
        :aria-invalid="invalid"
        @change="write(stringRaw(($event.target as HTMLSelectElement).value))"
      >
        <option
          v-for="wait in waits"
          :key="wait"
          :value="wait"
        >
          {{ shown(wait) }}
        </option>
      </select>
    </div>

    <button
      v-else-if="setting.kind === 'bool'"
      :id="id"
      type="button"
      role="switch"
      class="rv-btn rv-btn-ghost rv-btn-s rv-cfg-switch"
      :aria-labelledby="`${id}-label`"
      :aria-describedby="describedBy"
      :aria-invalid="invalid"
      :aria-checked="current.value === true ? 'true' : 'false'"
      @click="toggle"
    >
      {{ shown(current.value) }}
    </button>

    <div
      v-else-if="setting.kind === 'choice'"
      :id="id"
    >
      <label
        v-for="choice in setting.choices"
        :key="choice"
        class="rv-cfg-choice"
      >
        <input
          type="radio"
          :name="id"
          :aria-invalid="invalid"
          :checked="current.value === choice"
          @change="write(stringRaw(choice))"
        >
        <span class="rv-cfg-choice-text">
          <strong>{{ t(`${words}.choices.${choice}`) }}</strong>
          <span class="rv-cfg-help">{{ t(`${words}.choiceHelp.${choice}`) }}</span>
        </span>
      </label>
    </div>

    <p
      v-else-if="setting.kind === 'flags' && !setting.choices?.length"
      :id="id"
      class="rv-text rv-text-s"
    >
      {{ t('dashboard.config.form.settings.noEntries') }}
    </p>
    <div
      v-else-if="setting.kind === 'flags'"
      :id="id"
      class="rv-cfg-grants"
    >
      <label
        v-for="flag in setting.choices"
        :key="flag"
        class="rv-cfg-check"
      >
        <input
          type="checkbox"
          :aria-invalid="invalid"
          :checked="(current.value as string[]).includes(flag)"
          @change="toggleFlag(flag, ($event.target as HTMLInputElement).checked)"
        >
        <span>{{ flagLabel(flag) }}</span>
      </label>
    </div>

    <template v-else-if="isIds">
      <p
        v-if="!channelIds.length"
        class="rv-text rv-text-s"
      >
        {{ t('dashboard.config.form.settings.empty') }}
      </p>
      <ul
        v-else
        :id="`${id}-chips`"
        class="rv-cfg-chips"
        role="list"
        :aria-labelledby="`${id}-label`"
      >
        <li
          v-for="channelId in channelIds"
          :key="channelId"
          class="rv-chip rv-cfg-chip"
        >
          {{ channelLabel(channelId) }}
          <button
            type="button"
            class="rv-cfg-chip-remove"
            :aria-label="t('dashboard.config.form.settings.removeChannel', { channel: channelLabel(channelId) })"
            @click="removeChannel(channelId)"
          >
            <span aria-hidden="true">×</span>
          </button>
        </li>
      </ul>
      <div class="rv-cfg-field-row">
        <label
          class="rv-sr"
          :for="id"
        >{{ t(`dashboard.config.form.settings.pick${noun}`) }}</label>
        <select
          :id="id"
          v-model="picked"
          class="rv-input"
          :aria-invalid="invalid"
          @change="failed = ''"
        >
          <option value="">
            {{ t(`dashboard.config.form.settings.pick${noun}`) }}
          </option>
          <option
            v-for="channel in addable"
            :key="channel.id"
            :value="channel.id"
          >
            {{ channelLabel(channel.id) }}
          </option>
        </select>
        <button
          type="button"
          class="rv-btn rv-btn-ghost rv-btn-s"
          :aria-disabled="picked ? undefined : 'true'"
          @click="addChannel"
        >
          {{ t(`dashboard.config.form.settings.add${noun}`) }}
        </button>
      </div>
    </template>

    <button
      v-if="current.written && (setting.def !== null || setting.optional)"
      type="button"
      class="rv-dash-textbtn"
      @click="useDefault"
    >
      {{ t(setting.optional ? 'dashboard.config.form.settings.clear' : 'dashboard.config.form.settings.useDefault', { setting: t(`${words}.label`, params ?? {}) }) }}
    </button>
    <p
      v-if="isIds"
      class="rv-sr"
      role="status"
    >
      {{ said }}
    </p>
    <p
      :id="`${id}-failed`"
      class="rv-dash-notice"
      role="alert"
    >
      {{ failed }}
    </p>
    <!-- Always there, so a problem the checker finds after an edit is read out. -->
    <div
      role="status"
      class="rv-cfg-problems"
    >
      <div
        v-if="problems.length"
        :id="`${id}-problem`"
        class="rv-cfg-problem"
      >
        <p
          v-for="problem in problems"
          :key="problem.message"
          class="rv-text rv-text-s"
        >
          <strong>{{ t('dashboard.config.form.channels.problemLabel') }}</strong> {{ problem.message }}
        </p>
      </div>
    </div>
  </div>
</template>
