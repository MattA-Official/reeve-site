<!-- Boards: Site-Citation-Status-Soon, Site-Citation-Status-Live, and their -Phone versions -->
<script setup lang="ts">
// Public status page (hosted build plan O2). Kept by hand in content/en-GB/status/status.json until
// monitoring feeds it, so the page says when it was last updated rather than "last checked".
import statusLog from '~~/content/en-GB/status/status.json'
import type { StatusComponent, StatusLog, Summary } from '~/utils/status'
import { allWorking, pausedDays, recentIncidents, summaryFor } from '~/utils/status'

const { t, locale } = useI18n()
const { reeve } = useAppConfig()

useSeoMeta({
  title: () => t('status.title'),
  description: () => t('status.description'),
})

const log = statusLog as unknown as StatusLog
const state = computed(() => (reeve.launched ? 'live' : 'soon'))
// Payments exist only once the site takes them, after launch.
const shown = computed<StatusComponent[]>(() =>
  reeve.launched ? ['discord', 'screening', 'review', 'website', 'payments'] : ['discord', 'screening', 'review', 'website'])
const working = computed(() => allWorking(log, shown.value))

const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))
const formatDate = (iso: string) => dateFormat.value.format(new Date(iso))

const summaryText = (summary: Summary) => {
  if (summary.kind === 'none') return t('status.components.summary.none')
  if (summary.kind === 'many') return t('status.components.summary.many', { count: summary.count })
  const { unit, n } = summary.duration
  return t('status.components.summary.once', { duration: t(`status.duration.${unit}.${n === 1 ? 'one' : 'other'}`, { n }) })
}

const rows = computed(() => shown.value.map(id => ({
  id,
  state: log.components[id],
  days: pausedDays(log, id),
  summary: summaryText(summaryFor(log, id)),
})))

const incidents = recentIncidents(log)
const openIncident = ref<string | null>(null)
const toggleIncident = (id: string) => {
  openIncident.value = openIncident.value === id ? null : id
}
const outcome = (value: string | null | undefined) => t(`status.incidents.${value ? `outcome.${value}` : 'ongoing'}`)
</script>

<template>
  <main
    id="content"
    tabindex="-1"
    class="rv-main"
  >
    <div class="rv-grid">
      <div class="rv-hero rv-span-4">
        <span class="rv-kicker">{{ t('status.kicker') }}</span>
        <h1 class="rv-h1">
          {{ t('status.heading') }}
        </h1>
        <p class="rv-lead">
          {{ t(`status.lead.${state}`) }}
        </p>
      </div>
    </div>

    <div class="rv-grid rv-status-now-row">
      <div class="rv-card rv-tone-accent rv-span-6 rv-status-now">
        <div class="rv-status-now-in">
          <span class="rv-tag">{{ t('status.now.label') }}</span>
          <span class="rv-title rv-title-2xl">{{ t(`status.now.${working ? 'working' : 'paused'}`) }}</span>
        </div>
        <span class="rv-status-now-time">{{ t('status.now.updated', { date: formatDate(log.updatedAt) }) }}</span>
      </div>
    </div>

    <section
      id="components"
      class="rv-section"
      aria-labelledby="components-heading"
    >
      <h2
        id="components-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[1]</span>{{ t('status.components.heading') }}
      </h2>
      <div class="rv-status-body">
        <div
          class="rv-legend"
          aria-hidden="true"
        >
          <span><i />{{ t('status.components.legend.working') }}</span>
          <span><i data-paused />{{ t('status.components.legend.paused') }}</span>
        </div>
        <ul
          class="rv-status-list"
          role="list"
        >
          <li
            v-for="row in rows"
            :key="row.id"
            class="rv-status-row"
          >
            <div class="rv-status-head">
              <span class="rv-status-name">
                <b>{{ t(`status.components.items.${row.id}.name`) }}</b>
                <span>{{ t(`status.components.items.${row.id}.desc`) }}</span>
              </span>
              <span class="rv-status-state">{{ t(`status.components.state.${row.state}`) }}</span>
            </div>
            <div
              class="rv-bars"
              aria-hidden="true"
            >
              <span
                v-for="(paused, day) in row.days"
                :key="day"
                :data-paused="paused || undefined"
              />
            </div>
            <div class="rv-status-foot">
              <span>{{ row.summary }}</span>
              <span aria-hidden="true">{{ t('status.components.days') }}</span>
            </div>
          </li>
        </ul>
      </div>
    </section>

    <div class="rv-grid rv-status-notes">
      <div class="rv-card rv-tone-ink rv-span-4 rv-callout">
        <span class="rv-tag">{{ t('status.pauses.label') }}</span>
        <p class="rv-callout-text">
          {{ t('status.pauses.text') }}
        </p>
      </div>
      <div class="rv-card rv-tone-card rv-span-2">
        <span class="rv-tag">{{ t('status.updates.label') }}</span>
        <span class="rv-title rv-title-s">{{ t('status.updates.title') }}</span>
        <p class="rv-text rv-text-s">
          {{ t('status.updates.text') }}
        </p>
      </div>
    </div>

    <section
      id="history"
      class="rv-section"
      aria-labelledby="history-heading"
    >
      <h2
        id="history-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[2]</span>{{ t('status.incidents.heading') }}
      </h2>
      <div
        v-if="incidents.length"
        class="rv-disclosures"
      >
        <div
          v-for="incident in incidents"
          :key="incident.id"
          class="rv-disclosure"
        >
          <button
            type="button"
            :aria-expanded="openIncident === incident.id ? 'true' : 'false'"
            :aria-controls="`incident-${incident.id}`"
            @click="toggleIncident(incident.id)"
          >
            <span>{{ formatDate(incident.start) }} · {{ incident.title }} · {{ outcome(incident.outcome) }}</span>
            <span
              class="rv-disclosure-sign"
              aria-hidden="true"
            />
          </button>
          <div
            :id="`incident-${incident.id}`"
            class="rv-disclosure-panel"
            :hidden="openIncident !== incident.id"
          >
            {{ incident.body }}
          </div>
        </div>
      </div>
      <p
        v-else
        class="rv-intro"
      >
        {{ t('status.incidents.none') }}
      </p>
    </section>
  </main>
</template>
