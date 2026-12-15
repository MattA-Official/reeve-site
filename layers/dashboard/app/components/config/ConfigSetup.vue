<!-- Board: Site-Citation-Dashboard-Config, Setup. What the bot needs before it can start, each item with
its state in words and a way to finish it. -->
<script setup lang="ts">
import { setupStatus } from '../../utils/config-form'
import { useConfigDraft } from '../../composables/useConfigDraft'

defineProps<{ guild: string, server: string }>()
defineEmits<{ go: [section: string] }>()
const { t } = useI18n()
const draft = useConfigDraft()
const creating = ref(false)
// The panel's own button is gone once it closes: focus goes back to this section's heading.
async function closeCreate() {
  creating.value = false
  await nextTick()
  document.getElementById('cfg-setup')?.focus()
}

const status = computed(() => setupStatus(draft.files))
const staffDone = computed(() => status.value.entries.length > 0 && status.value.hasConfigGrant)
const channelsDone = computed(() => status.value.channels.missing.length === 0)
const rulesDone = computed(() => status.value.rules.public > 0)
const missingList = computed(() => status.value.channels.missing.map(f => t(`dashboard.config.form.channels.fields.${f.key}.label`)).join(', '))
const staffLine = computed(() => {
  const s = status.value
  if (!s.entries.length) return t('dashboard.config.form.setup.staffNone')
  if (!s.hasConfigGrant) return t('dashboard.config.form.setup.staffNoConfig')
  return t(`dashboard.config.form.setup.staffDone.${s.entries.length === 1 ? 'one' : 'other'}`, { count: s.entries.length, names: s.entries.map(e => e.name).join(', ') })
})
</script>

<template>
  <div class="rv-cfg-stack">
    <ConfigCreate
      v-if="creating"
      :fields="status.channels.missing"
      :guild="guild"
      :server="server"
      @done="closeCreate"
    />
    <section
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-setup"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.setup.tag') }}</span>
      <h2
        id="cfg-setup"
        class="rv-title rv-title-s"
        tabindex="-1"
      >
        {{ t('dashboard.config.form.setup.title') }}
      </h2>
      <p class="rv-text rv-text-s">
        {{ t('dashboard.config.form.setup.text') }}
      </p>
      <ul
        class="rv-cfg-checklist"
        role="list"
        :aria-label="t('dashboard.config.form.setup.listLabel')"
      >
        <li>
          <span class="rv-chip rv-chip-status">{{ t(staffDone ? 'dashboard.config.form.setup.done' : 'dashboard.config.form.setup.missing', { count: 1 }) }}</span>
          <div class="rv-cfg-checklist-body">
            <p class="rv-text rv-text-s">
              <strong>{{ t('dashboard.config.form.setup.staffTitle') }}</strong><br>{{ staffLine }}
            </p>
            <button
              type="button"
              class="rv-btn rv-btn-ghost rv-btn-s"
              @click="$emit('go', 'staff')"
            >
              {{ t('dashboard.config.form.setup.openStaff') }}
            </button>
          </div>
        </li>
        <li>
          <span class="rv-chip rv-chip-status">{{ channelsDone ? t('dashboard.config.form.setup.done') : t('dashboard.config.form.setup.missing', { count: status.channels.missing.length }) }}</span>
          <div class="rv-cfg-checklist-body">
            <p class="rv-text rv-text-s">
              <strong>{{ t('dashboard.config.form.setup.channelsTitle') }}</strong><br>
              {{ t('dashboard.config.form.setup.channelsText', { set: status.channels.set, total: status.channels.total }) }}
              <template v-if="!channelsDone">
                {{ t('dashboard.config.form.setup.channelsMissing', { list: missingList }) }}
              </template>
            </p>
            <div class="rv-cfg-actions">
              <button
                v-if="!channelsDone"
                type="button"
                class="rv-btn rv-btn-primary rv-btn-s"
                @click="creating = true"
              >
                {{ t(`dashboard.config.form.setup.create.${status.channels.missing.length === 1 ? 'one' : 'other'}`, { count: status.channels.missing.length }) }}
              </button>
              <button
                type="button"
                class="rv-btn rv-btn-ghost rv-btn-s"
                @click="$emit('go', 'channels')"
              >
                {{ t('dashboard.config.form.setup.openChannels') }}
              </button>
            </div>
          </div>
        </li>
        <li>
          <span class="rv-chip rv-chip-status">{{ t(rulesDone ? 'dashboard.config.form.setup.done' : 'dashboard.config.form.setup.missing', { count: 1 }) }}</span>
          <div class="rv-cfg-checklist-body">
            <p class="rv-text rv-text-s">
              <strong>{{ t('dashboard.config.form.setup.rulesTitle') }}</strong><br>
              {{ rulesDone ? t('dashboard.config.form.setup.rulesText', status.rules) : t('dashboard.config.form.setup.rulesNone') }}
            </p>
            <button
              type="button"
              class="rv-btn rv-btn-ghost rv-btn-s"
              @click="$emit('go', 'toml')"
            >
              {{ t('dashboard.config.form.setup.openRules') }}
            </button>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
