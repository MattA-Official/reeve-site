<!-- Boards: Site-Citation-Dashboard-Live and -Live-Phone, Status tab (hosted build plan D1) -->
<script setup lang="ts">
const { t } = useI18n()
const localePath = useLocalePath()
const { isBuilt } = useSiteLinks()
const { selectedId } = useDashboard()
const { overview, failed } = useServerOverview(selectedId)

const timeFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const time = (iso: string) => timeFormat.format(new Date(iso))
// A report older than this counts as the bot having gone quiet.
const SILENT_MS = 15 * 60 * 1000

const rows = computed(() => {
  const o = overview.value
  const health = o?.health
  if (!o || !health) return null
  const fresh = Date.now() - new Date(health.measuredAt).getTime() <= SILENT_MS
  const connected = fresh && health.gatewayConnected
  return {
    measured: t('dashboard.status.measured', { time: time(health.measuredAt) }),
    items: [
      {
        key: 'discord',
        text: t(`dashboard.status.discord.${connected ? 'connected' : 'disconnected'}`, { server: o.server.name }),
        state: t(`dashboard.status.discord.${connected ? 'on' : 'off'}`),
      },
      {
        key: 'screening',
        text: health.lastBatchAt ? t('dashboard.overview.screening.last', { time: time(health.lastBatchAt) }) : t('dashboard.overview.screening.none'),
        state: t(`dashboard.status.screening.${fresh ? 'on' : 'off'}`),
      },
      {
        key: 'review',
        text: health.lastReviewAt ? t('dashboard.status.review.last', { time: time(health.lastReviewAt) }) : t('dashboard.status.review.none'),
        state: t(`dashboard.status.review.${fresh ? 'on' : 'off'}`),
      },
    ],
  }
})
</script>

<template>
  <DashboardShell :title="t('dashboard.tabs.status')">
    <p
      v-if="failed"
      class="rv-intro"
      role="alert"
    >
      {{ t(failed === 403 ? 'dashboard.state.notManager' : 'dashboard.state.error') }}
    </p>
    <p
      v-else-if="!overview"
      class="rv-intro"
      role="status"
    >
      {{ t('dashboard.state.loading') }}
    </p>
    <template v-else>
      <p
        v-if="!rows"
        class="rv-intro"
      >
        {{ t('dashboard.status.waiting') }}
      </p>
      <template v-else>
        <ul
          class="rv-status-list"
          role="list"
        >
          <li
            v-for="row in rows.items"
            :key="row.key"
            class="rv-status-row"
          >
            <div class="rv-status-head">
              <span class="rv-status-name">
                <b>{{ t(`dashboard.status.${row.key}.name`) }}</b>
                <span>{{ row.text }}</span>
              </span>
              <span class="rv-status-state">{{ row.state }}</span>
            </div>
          </li>
        </ul>
        <p class="rv-dash-measured">
          {{ rows.measured }}
        </p>
      </template>
      <NuxtLink
        v-if="isBuilt('/status')"
        class="rv-dash-all"
        :to="localePath('/status')"
      >
        {{ t('dashboard.status.all') }}
      </NuxtLink>
    </template>
  </DashboardShell>
</template>
