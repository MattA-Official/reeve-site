<!-- Board: Site-Citation-Dashboard-Config, Setup. What the bot needs before it can start, each item with
its state in words and a way to finish it. -->
<script setup lang="ts">
import { featureStatus, setupStatus, type ChannelField } from '../../utils/config-form'
import { useConfigDraft } from '../../composables/useConfigDraft'

defineProps<{ guild: string, server: string }>()
defineEmits<{ go: [section: string] }>()
const { t } = useI18n()
const draft = useConfigDraft()
// The channels Reeve is making, with the panel open above the cards. Its button is gone once it closes:
// focus goes back to the heading of the card that opened it.
const creating = ref<{ fields: ChannelField[], from: string } | null>(null)
async function closeCreate() {
  const from = creating.value?.from ?? 'cfg-setup'
  creating.value = null
  await nextTick()
  document.getElementById(from)?.focus()
}
const create = (fields: ChannelField[], from: string) => {
  creating.value = { fields, from }
}

const status = computed(() => setupStatus(draft.files))
const staffDone = computed(() => status.value.entries.length > 0 && status.value.hasConfigGrant)
const channelsDone = computed(() => status.value.channels.missing.length === 0)
const rulesDone = computed(() => status.value.rules.public > 0)
const features = computed(() => featureStatus(draft.files))
const fieldNames = (fields: ChannelField[]) => fields.map(f => t(`dashboard.config.form.channels.fields.${f.key}.label`)).join(', ')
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
      :key="`${creating.from}:${creating.fields.map(f => f.key).join()}`"
      :fields="creating.fields"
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
                @click="create(status.channels.missing, 'cfg-setup')"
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
              @click="$emit('go', 'rules')"
            >
              {{ t('dashboard.config.form.setup.openRules') }}
            </button>
          </div>
        </li>
      </ul>
    </section>
    <section
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-features"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.features.tag') }}</span>
      <h2
        id="cfg-features"
        class="rv-title rv-title-s"
        tabindex="-1"
      >
        {{ t('dashboard.config.form.features.title') }}
      </h2>
      <p class="rv-text rv-text-s">
        {{ t('dashboard.config.form.features.text') }}
      </p>
      <ul
        class="rv-cfg-checklist"
        role="list"
        :aria-label="t('dashboard.config.form.features.listLabel')"
      >
        <li>
          <span class="rv-chip rv-chip-status">{{ !features.ai.on ? t('dashboard.config.form.features.off') : features.ai.missing.length ? t('dashboard.config.form.setup.missing', { count: features.ai.missing.length }) : t('dashboard.config.form.setup.done') }}</span>
          <div class="rv-cfg-checklist-body">
            <p class="rv-text rv-text-s">
              <strong>{{ t('dashboard.config.form.features.aiTitle') }}</strong><br>
              {{ t(!features.ai.on ? 'dashboard.config.form.features.aiOff' : features.ai.missing.length ? 'dashboard.config.form.features.aiMissing' : 'dashboard.config.form.features.aiDone') }}
            </p>
            <div class="rv-cfg-actions">
              <button
                v-if="features.ai.missing.length"
                type="button"
                class="rv-btn rv-btn-primary rv-btn-s"
                @click="create(features.ai.missing, 'cfg-features')"
              >
                {{ t('dashboard.config.form.features.aiCreate') }}
              </button>
              <button
                type="button"
                class="rv-btn rv-btn-ghost rv-btn-s"
                @click="$emit('go', 'ai')"
              >
                {{ t('dashboard.config.form.features.openAi') }}
              </button>
            </div>
          </div>
        </li>
        <li>
          <span class="rv-chip rv-chip-status">{{ features.tickets.missing.length ? t('dashboard.config.form.setup.missing', { count: features.tickets.missing.length }) : features.tickets.categories ? t('dashboard.config.form.setup.done') : t('dashboard.config.form.features.optional') }}</span>
          <div class="rv-cfg-checklist-body">
            <p class="rv-text rv-text-s">
              <strong>{{ t('dashboard.config.form.features.ticketsTitle') }}</strong><br>
              {{ t(`dashboard.config.form.features.tickets.${features.tickets.categories === 1 ? 'one' : 'other'}`, { count: features.tickets.categories }) }}
              <template v-if="features.tickets.missing.length">
                {{ t('dashboard.config.form.features.needs', { list: fieldNames(features.tickets.missing) }) }}
              </template>
            </p>
            <div class="rv-cfg-actions">
              <button
                v-if="features.tickets.missing.length"
                type="button"
                class="rv-btn rv-btn-primary rv-btn-s"
                @click="create(features.tickets.missing, 'cfg-features')"
              >
                {{ t(`dashboard.config.form.features.ticketsCreate.${features.tickets.missing.length === 1 ? 'one' : 'other'}`, { count: features.tickets.missing.length }) }}
              </button>
              <button
                type="button"
                class="rv-btn rv-btn-ghost rv-btn-s"
                @click="$emit('go', 'tickets')"
              >
                {{ t('dashboard.config.form.features.openTickets') }}
              </button>
            </div>
          </div>
        </li>
        <li>
          <span class="rv-chip rv-chip-status">{{ features.staffReports.missing.length ? t('dashboard.config.form.setup.missing', { count: 1 }) : t('dashboard.config.form.setup.done') }}</span>
          <div class="rv-cfg-checklist-body">
            <p class="rv-text rv-text-s">
              <strong>{{ t('dashboard.config.form.features.staffReportsTitle') }}</strong><br>
              {{ features.staffReports.missing.length ? t('dashboard.config.form.features.staffReports.missing') : t(`dashboard.config.form.features.staffReports.${['same_forum', 'concerns'].includes(features.staffReports.mode) ? features.staffReports.mode : 'own_forum'}`) }}
            </p>
            <div class="rv-cfg-actions">
              <button
                v-if="features.staffReports.missing.length"
                type="button"
                class="rv-btn rv-btn-primary rv-btn-s"
                @click="create(features.staffReports.missing, 'cfg-features')"
              >
                {{ t('dashboard.config.form.features.staffReportsCreate') }}
              </button>
              <button
                type="button"
                class="rv-btn rv-btn-ghost rv-btn-s"
                @click="$emit('go', 'reports')"
              >
                {{ t('dashboard.config.form.features.openReports') }}
              </button>
            </div>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
