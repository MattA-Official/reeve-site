<!-- Board: Site-Citation-Dashboard-Config, Channels. One picker per channel setting, by name, showing only
channels of the right kind, with Warden's problems under each. -->
<script setup lang="ts">
import { CHANNEL_FIELDS, CHANNEL_GROUPS, channelValue, idRaw, type ChannelField } from '../../utils/config-form'
import { useConfigDraft } from '../../composables/useConfigDraft'

defineProps<{ guild: string, server: string }>()
const { t } = useI18n()
const draft = useConfigDraft()
const failed = ref('')
// The channel Reeve is making from a row's Create it, with the panel open above the sections.
const creating = ref<ChannelField | null>(null)
async function closeCreate() {
  const field = creating.value
  creating.value = null
  await nextTick()
  if (field) document.getElementById(fieldId(field))?.focus()
}

const options = (field: ChannelField) => {
  const kinds = field.kind === 'forum' ? ['forum'] : ['text', 'announcement']
  return (draft.directory.value?.channels ?? []).filter(c => kinds.includes(c.kind))
}
const value = (field: ChannelField) => channelValue(draft.main.value, field.key)
const known = (field: ChannelField) => {
  const id = value(field)
  return id === null || options(field).some(c => c.id === id)
}
const problems = (field: ChannelField) => draft.issuesFor(`channels.${field.key}`)

// Each row's state in words: a problem from Reeve's checks, missing (needed to start) or not set, checked
// (the bot passed this same channel on the last Check or Save), or set and not checked since.
type RowState = 'problem' | 'missing' | 'unset' | 'checked' | 'set'
function state(field: ChannelField): RowState {
  if (problems(field).length) return 'problem'
  const id = value(field)
  if (id === null) return field.required ? 'missing' : 'unset'
  return draft.checked.value && channelValue(draft.checked.value, field.key) === id ? 'checked' : 'set'
}

async function pick(field: ChannelField, event: Event) {
  const id = (event.target as HTMLSelectElement).value
  // Unsetting a required one writes 0, as the example files do, so the key stays where it was; an
  // optional one is removed, since Warden refuses 0 there.
  const raw = id ? idRaw(id) : field.required ? '0' : null
  const reason = await draft.setValue(['channels', field.key], raw)
  failed.value = !reason ? '' : reason === 'checker' ? t('dashboard.config.form.checker.failed') : t('dashboard.config.form.editFailed', { reason })
}

const fieldId = (field: ChannelField) => `cfg-ch-${field.key}`
const describedBy = (field: ChannelField) => [`${fieldId(field)}-help`, `${fieldId(field)}-state`, problems(field).length ? `${fieldId(field)}-problem` : ''].filter(Boolean).join(' ')
</script>

<template>
  <div class="rv-cfg-stack">
    <ConfigCreate
      v-if="creating"
      :fields="[creating]"
      :guild="guild"
      :server="server"
      @done="closeCreate"
    />
    <p class="rv-text rv-text-s">
      {{ t('dashboard.config.form.channels.intro') }}
    </p>
    <p
      class="rv-dash-notice"
      role="status"
    >
      {{ draft.directoryFailed.value ? t('dashboard.config.form.channels.noDirectory') : '' }}
    </p>
    <p
      class="rv-dash-notice"
      role="alert"
    >
      {{ failed }}
    </p>
    <section
      v-for="group in CHANNEL_GROUPS"
      :key="group"
      class="rv-card rv-tone-card rv-cfg-section"
      :aria-labelledby="`cfg-chg-${group}`"
    >
      <span class="rv-tag">{{ t(`dashboard.config.form.channels.groupTags.${group}`) }}</span>
      <h2
        :id="`cfg-chg-${group}`"
        class="rv-title rv-title-s"
      >
        {{ t(`dashboard.config.form.channels.groups.${group}`) }}
      </h2>
      <div
        v-for="field in CHANNEL_FIELDS.filter(f => f.group === group)"
        :key="field.key"
        class="rv-cfg-field"
      >
        <div class="rv-cfg-field-head">
          <label :for="fieldId(field)">{{ t(`dashboard.config.form.channels.fields.${field.key}.label`) }}</label>
          <code class="rv-code-inline">channels.{{ field.key }}</code>
        </div>
        <span
          :id="`${fieldId(field)}-help`"
          class="rv-cfg-help"
        >
          {{ t(`dashboard.config.form.channels.fields.${field.key}.help`) }}
          {{ t(field.required ? 'dashboard.config.form.channels.required' : 'dashboard.config.form.channels.optional') }}.
        </span>
        <div class="rv-cfg-field-row">
          <select
            :id="fieldId(field)"
            class="rv-input"
            :value="value(field) ?? ''"
            :aria-describedby="describedBy(field)"
            :aria-invalid="problems(field).length ? 'true' : undefined"
            @change="pick(field, $event)"
          >
            <option value="">
              {{ t('dashboard.config.form.channels.notSet') }}
            </option>
            <option
              v-if="!known(field)"
              :value="value(field) ?? ''"
            >
              {{ t('dashboard.config.form.channels.notOnServer', { id: value(field) }) }}
            </option>
            <option
              v-for="channel in options(field)"
              :key="channel.id"
              :value="channel.id"
            >
              #{{ channel.name }}
            </option>
          </select>
        </div>
        <div class="rv-cfg-row-actions">
          <span
            :id="`${fieldId(field)}-state`"
            class="rv-chip rv-chip-status"
          >{{ t(`dashboard.config.form.channels.state.${state(field)}`) }}</span>
          <button
            v-if="value(field) === null && !creating"
            type="button"
            class="rv-btn rv-btn-ghost rv-btn-s"
            :aria-label="t('dashboard.config.form.channels.createFor', { setting: t(`dashboard.config.form.channels.fields.${field.key}.label`) })"
            @click="creating = field"
          >
            {{ t('dashboard.config.form.channels.create') }}
          </button>
        </div>
        <div
          v-if="problems(field).length"
          :id="`${fieldId(field)}-problem`"
          class="rv-cfg-problem"
        >
          <p
            v-for="problem in problems(field)"
            :key="problem.message"
            class="rv-text rv-text-s"
          >
            <strong>{{ t('dashboard.config.form.channels.problemLabel') }}</strong> {{ problem.message }}
          </p>
        </div>
      </div>
    </section>
  </div>
</template>
