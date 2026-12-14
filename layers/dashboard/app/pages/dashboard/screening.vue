<!-- Boards: Site-Citation-Dashboard-Screening and -Screening-Phone (learned triage, Warden ADR 0040) -->
<script setup lang="ts">
// Learned triage for one server: the allowance card once 80% is used, the mode, every day of the last 31,
// and the usage rows the bill is worked out from. Counts only. Anyone who manages the server sees it and
// may turn screening off; only the owner may choose test or on, and only once Reeve's operators allow it
// (the routes enforce both).
import type { DayRow } from '~~/server/utils/screening'
import type { ScreeningLedgerRow } from '~~/server/utils/runtime'
import type { TriageMode, TriageNeed } from '~~/server/utils/triage-mode'

interface Screening {
  mode: TriageMode | null
  liveVersion: number | null
  needs: TriageNeed[]
  allowed: boolean
  isOwner: boolean
  // Daily safeguarding counts come only to the owner and Administrators.
  showSafeguarding: boolean
  near: { used: number, total: number } | null
  periodEnd: string
  span: 1 | 7 | 31
  days: Array<Omit<DayRow, 'safeguarding'> & { safeguarding: number | null }>
  ledger: ScreeningLedgerRow[]
  truncated: boolean
}

const MODES = ['off', 'shadow', 'on'] as const
const SPANS = [1, 7, 31] as const
// Days shown before "Show all".
const FIRST_DAYS = 8

const { t, n } = useI18n()
const localePath = useLocalePath()
const { selectedId, selected, statusOf, announcement, tabLink } = useDashboard()
// The legal drafts aren't in production builds, so the links to them appear only where they exist.
const legalDrafts = useRuntimeConfig().public.legalDrafts

const data = ref<Screening | null>(null)
const failed = ref<number | null>(null)
const span = ref<1 | 7 | 31>(7)
const picked = ref<TriageMode>('off')
const busy = ref(false)
const notice = ref('')
const problems = ref<string[]>([])
const allDays = ref(false)
const spanBusy = ref(false)

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const minuteFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' })

async function load(id: string) {
  data.value = await $fetch<Screening>(`/api/servers/${id}/screening`, { query: { days: span.value } })
  picked.value = data.value.mode ?? 'off'
}

watch(selectedId, async (id) => {
  data.value = null
  failed.value = null
  notice.value = ''
  problems.value = []
  allDays.value = false
  if (!id) return
  const server = selected.value?.name ?? ''
  announcement.value = t('dashboard.state.loadingServer', { server })
  try {
    await load(id)
    announcement.value = t('dashboard.state.loaded', { server })
  }
  catch (error) {
    failed.value = statusOf(error) ?? 500
    announcement.value = ''
  }
}, { immediate: true })

const server = computed(() => selected.value?.name ?? '')

// Off is always open. Test and on need the operators' switch, then the owner.
const canPick = (mode: TriageMode) => mode === 'off' || mode === data.value?.mode || Boolean(data.value?.allowed && data.value.isOwner)
const options = computed(() => MODES.map((mode) => {
  const marks = [
    data.value?.mode === mode ? t('dashboard.screening.mode.current') : '',
    canPick(mode) ? '' : t('dashboard.screening.mode.ownerOnly'),
  ].filter(Boolean)
  return { mode, open: canPick(mode), mark: marks.join(' · ') }
}))
const changed = computed(() => data.value !== null && picked.value !== (data.value.mode ?? 'off'))

function pick(mode: TriageMode) {
  if (canPick(mode)) picked.value = mode
}

async function save() {
  const id = selectedId.value
  const current = data.value
  if (!id || !current || busy.value || !changed.value) return
  if (current.liveVersion === null) {
    notice.value = t('dashboard.screening.save.noConfig')
    return
  }
  busy.value = true
  problems.value = []
  notice.value = t('dashboard.screening.save.saving')
  try {
    await $fetch(`/api/servers/${id}/screening/mode`, { method: 'POST', body: { mode: picked.value, basedOn: current.liveVersion } })
    await load(id).catch(() => undefined)
    notice.value = t('dashboard.screening.save.saved', { mode: t(`dashboard.screening.mode.word.${picked.value}`) })
  }
  catch (error) {
    const status = statusOf(error)
    const body = (error as { data?: { error?: string, errors?: string[] } } | null)?.data
    if (status === 422 && body?.error === 'invalid') {
      problems.value = body.errors ?? []
      notice.value = t('dashboard.screening.save.invalid')
    }
    else if (body?.error && ['triage_owner_only', 'triage_not_allowed', 'triage_unreadable'].includes(body.error)) notice.value = t(`dashboard.config.${body.error}`)
    else if (status === 409) notice.value = t('dashboard.screening.save.changed')
    else if (status === 422) notice.value = t('dashboard.config.notApplied')
    else if (status === 503) notice.value = t('dashboard.config.unavailable')
    else notice.value = t('dashboard.state.error')
  }
  finally {
    busy.value = false
  }
}

async function chooseSpan(value: 1 | 7 | 31) {
  const id = selectedId.value
  if (!id || spanBusy.value || span.value === value) return
  const before = span.value
  span.value = value
  spanBusy.value = true
  try {
    const answer = await $fetch<Screening>(`/api/servers/${id}/screening`, { query: { days: value } })
    if (data.value) {
      data.value.ledger = answer.ledger
      data.value.truncated = answer.truncated
    }
  }
  catch {
    span.value = before
    notice.value = t('dashboard.state.error')
  }
  finally {
    spanBusy.value = false
  }
}

const near = computed(() => {
  const value = data.value?.near
  if (!value || !data.value) return null
  return {
    percent: Math.floor((value.used / value.total) * 100),
    used: n(value.used),
    total: n(value.total),
    date: dateFormat.format(new Date(data.value.periodEnd)),
  }
})

const shownDays = computed(() => {
  const days = data.value?.days ?? []
  return allDays.value ? days : days.slice(0, FIRST_DAYS)
})
const hasTestDays = computed(() => data.value?.days.some(day => day.mode === 'shadow') ?? false)
const failedDays = computed(() => data.value?.days.filter(day => day.failed > 0).length ?? 0)
const dayLabel = (day: string) => dayFormat.format(new Date(`${day}T00:00:00Z`))
const shortLease = (lease: string | null) => (lease === null ? t('dashboard.screening.usage.noLease') : lease.length > 8 ? `${lease.slice(0, 4)}…${lease.slice(-2)}` : lease)
const csvHref = computed(() => (selectedId.value ? `/api/servers/${selectedId.value}/screening.csv?days=${span.value}` : undefined))
</script>

<template>
  <DashboardShell :title="t('dashboard.tabs.screening')">
    <p
      v-if="failed"
      class="rv-intro"
      role="alert"
    >
      {{ t(failed === 403 ? 'dashboard.state.notManager' : failed === 503 ? 'dashboard.screening.unavailable' : 'dashboard.state.error') }}
    </p>
    <p
      v-else-if="!data"
      class="rv-intro"
    >
      {{ t('dashboard.state.loading') }}
    </p>
    <div
      v-else
      class="rv-grid"
    >
      <section
        v-if="near"
        class="rv-card rv-tone-ink rv-span-6"
        aria-labelledby="screening-near"
      >
        <span class="rv-tag">{{ t('dashboard.screening.near.label') }}</span>
        <h2
          id="screening-near"
          class="rv-title"
        >
          {{ t('dashboard.screening.near.title', { percent: near.percent }) }}
        </h2>
        <p class="rv-text rv-measure">
          {{ t('dashboard.screening.near.text', { used: near.used, total: near.total, date: near.date }) }}
        </p>
      </section>

      <section
        class="rv-card rv-tone-card rv-span-6"
        aria-labelledby="screening-mode"
      >
        <span class="rv-tag">{{ t('dashboard.screening.mode.label') }}</span>
        <h2
          id="screening-mode"
          class="rv-title"
        >
          {{ data.mode ? t('dashboard.screening.mode.title', { mode: t(`dashboard.screening.mode.word.${data.mode}`) }) : t('dashboard.screening.mode.unreadable') }}
        </h2>
        <i18n-t
          v-if="legalDrafts"
          keypath="dashboard.screening.mode.text"
          tag="p"
          class="rv-text rv-measure"
        >
          <template #who>
            <NuxtLink :to="localePath('/legal/sub-processors')">{{ t('dashboard.screening.mode.who') }}</NuxtLink>
          </template>
          <template #notice>
            <NuxtLink :to="localePath('/legal/member-privacy-notice')">{{ t('dashboard.screening.mode.notice') }}</NuxtLink>
          </template>
        </i18n-t>
        <p
          v-else
          class="rv-text rv-measure"
        >
          {{ t('dashboard.screening.mode.textPlain') }}
        </p>
        <div
          class="rv-options"
          role="group"
          :aria-label="t('dashboard.screening.mode.group')"
        >
          <button
            v-for="option in options"
            :key="option.mode"
            type="button"
            class="rv-option"
            :class="{ 'rv-screen-locked': !option.open }"
            :aria-pressed="picked === option.mode ? 'true' : 'false'"
            :aria-disabled="option.open ? undefined : 'true'"
            @click="pick(option.mode)"
          >
            <span class="rv-option-title">
              {{ t(`dashboard.screening.mode.name.${option.mode}`) }}
              <span
                v-if="option.mark"
                class="rv-screen-mark"
              >{{ option.mark }}</span>
            </span>
            <span class="rv-option-sub">{{ t(`dashboard.screening.mode.sub.${option.mode}`) }}</span>
          </button>
        </div>
        <p
          v-if="data.needs.length && (data.mode !== 'off' || picked !== 'off')"
          class="rv-screen-note"
        >
          {{ t(`dashboard.screening.needs.${data.needs.length === 2 ? 'both' : data.needs[0]}`) }}
          <NuxtLink :to="tabLink(localePath('/dashboard/configuration'))">{{ t('dashboard.screening.needs.action') }}</NuxtLink>
        </p>
        <p
          v-if="!data.allowed"
          class="rv-screen-note"
        >
          {{ t('dashboard.screening.mode.locked', { server }) }}
        </p>
        <p
          v-else-if="!data.isOwner"
          class="rv-screen-note"
        >
          {{ t('dashboard.screening.mode.ownerNote') }}
        </p>
        <div class="rv-dash-actions">
          <button
            type="button"
            class="rv-btn rv-btn-primary"
            :aria-disabled="!changed || busy ? 'true' : undefined"
            @click="save"
          >
            {{ t('dashboard.screening.save.action') }}
          </button>
          <span class="rv-dash-files-note">{{ t('dashboard.screening.save.note') }}</span>
        </div>
        <p
          class="rv-dash-notice"
          role="status"
        >
          {{ notice }}
        </p>
        <ul
          v-if="problems.length"
          class="rv-text rv-text-s"
        >
          <li
            v-for="problem in problems"
            :key="problem"
          >
            {{ problem }}
          </li>
        </ul>
      </section>

      <section
        class="rv-card rv-tone-card rv-span-6"
        aria-labelledby="screening-days"
      >
        <span class="rv-tag">{{ t('dashboard.screening.days.label') }}</span>
        <h2
          id="screening-days"
          class="rv-title"
        >
          {{ t('dashboard.screening.days.title') }}
        </h2>
        <p class="rv-text rv-measure">
          {{ t('dashboard.screening.days.text') }}
          <template v-if="hasTestDays">
            {{ t('dashboard.screening.days.test') }}
          </template>
        </p>
        <div
          class="rv-table-wrap"
          role="region"
          tabindex="0"
          :aria-label="t('dashboard.screening.days.region')"
        >
          <table class="rv-table">
            <caption class="rv-sr">
              {{ t('dashboard.screening.days.caption') }}
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  {{ t('dashboard.screening.days.columns.day') }}
                </th>
                <th scope="col">
                  {{ t('dashboard.screening.days.columns.mode') }}
                </th>
                <th scope="col">
                  {{ t('dashboard.screening.days.columns.screened') }}
                </th>
                <th scope="col">
                  {{ t('dashboard.screening.days.columns.checked') }}
                </th>
                <th scope="col">
                  {{ t('dashboard.screening.days.columns.flagged') }}
                </th>
                <th
                  v-if="data.showSafeguarding"
                  scope="col"
                >
                  {{ t('dashboard.screening.days.columns.safeguarding') }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="day in shownDays"
                :key="day.day"
              >
                <th scope="row">
                  {{ dayLabel(day.day) }}
                </th>
                <td>{{ t(`dashboard.screening.mode.name.${day.mode}`) }}</td>
                <td>{{ n(day.messages) }}</td>
                <td>{{ n(day.checked) }}</td>
                <td>{{ n(day.flagged) }}</td>
                <td v-if="data.showSafeguarding">
                  {{ n(day.safeguarding ?? 0) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="rv-dash-actions">
          <span
            v-if="!data.showSafeguarding"
            class="rv-dash-files-note"
          >
            {{ t('dashboard.screening.days.columns.safeguardingHidden') }}
          </span>
          <span class="rv-dash-files-note">
            {{ t('dashboard.screening.days.showing', { shown: shownDays.length, total: data.days.length }) }}
            <template v-if="failedDays">
              {{ t('dashboard.screening.days.failed', { days: failedDays }) }}
            </template>
          </span>
          <button
            v-if="!allDays && data.days.length > shownDays.length"
            type="button"
            class="rv-dash-textbtn"
            @click="allDays = true"
          >
            {{ t('dashboard.screening.days.all', { total: data.days.length }) }}
          </button>
        </div>
      </section>

      <section
        class="rv-card rv-tone-card rv-span-6"
        aria-labelledby="screening-usage"
      >
        <span class="rv-tag">{{ t('dashboard.screening.usage.label') }}</span>
        <h2
          id="screening-usage"
          class="rv-title"
        >
          {{ t('dashboard.screening.usage.title') }}
        </h2>
        <div
          class="rv-seg rv-screen-seg"
          role="group"
          :aria-label="t('dashboard.screening.usage.spans')"
        >
          <button
            v-for="value in SPANS"
            :key="value"
            type="button"
            :aria-pressed="span === value ? 'true' : 'false'"
            @click="chooseSpan(value)"
          >
            {{ t(`dashboard.screening.usage.span.${value}`) }}
          </button>
        </div>
        <p class="rv-text rv-measure">
          {{ t('dashboard.screening.usage.text') }}
        </p>
        <p
          v-if="data.truncated"
          class="rv-screen-note"
          role="status"
        >
          {{ t('dashboard.screening.usage.truncated') }}
        </p>
        <p
          v-if="!data.ledger.length"
          class="rv-text"
        >
          {{ t('dashboard.screening.usage.empty') }}
        </p>
        <div
          v-else
          class="rv-table-wrap"
          role="region"
          tabindex="0"
          :aria-label="t('dashboard.screening.usage.region')"
        >
          <table class="rv-table">
            <caption class="rv-sr">
              {{ t('dashboard.screening.usage.caption') }}
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  {{ t('dashboard.screening.usage.columns.minute') }}
                </th>
                <th scope="col">
                  {{ t('dashboard.screening.usage.columns.source') }}
                </th>
                <th scope="col">
                  {{ t('dashboard.screening.usage.columns.screened') }}
                </th>
                <th scope="col">
                  {{ t('dashboard.screening.usage.columns.checks') }}
                </th>
                <th scope="col">
                  {{ t('dashboard.screening.usage.columns.lease') }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in data.ledger"
                :key="`${row.at}-${row.source}-${row.leaseId}`"
              >
                <th scope="row">
                  {{ minuteFormat.format(new Date(row.at)) }}
                </th>
                <td>{{ t(`dashboard.screening.usage.source.${row.source}`) }}</td>
                <td>{{ n(row.screened) }}</td>
                <td>{{ n(row.checks) }}</td>
                <td class="rv-screen-lease">
                  {{ shortLease(row.leaseId) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <a
          v-if="data.ledger.length"
          class="rv-btn rv-btn-ghost rv-dash-start"
          :href="csvHref"
          download
        >{{ t('dashboard.screening.usage.download') }}</a>
      </section>
    </div>
  </DashboardShell>
</template>

<style scoped>
.rv-measure { max-width: var(--prose-measure); }
.rv-screen-locked { border-style: dashed; color: var(--muted); cursor: not-allowed; }
.rv-screen-mark { margin-left: var(--space-8); font-family: var(--font-mono); font-size: var(--type-fine-size); font-weight: 500; }
.rv-screen-note { margin: 0; padding: var(--space-12) var(--space-16); border: 1px solid var(--tint-border); border-radius: var(--radius-card); background: var(--tint-bg); color: var(--tint-fg); font-size: var(--type-body-s-size); line-height: 1.55; }
.rv-screen-seg { align-self: flex-start; }
.rv-screen-lease { font-family: var(--font-mono); }
.rv-table tbody th { white-space: nowrap; }
</style>
