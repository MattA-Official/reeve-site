<!-- Operator health (O1). Internal and staging-only, so it has no board of its own: it is built from
     Citation parts already in use (the dashboard head, cards, buttons and .rv-table). Not linked from the tabs. -->
<script setup lang="ts">
interface Health {
  gatewayConnected: boolean
  configVersion: number | null
  configLoadedAt: string | null
  lastBackupAt: string | null
  backupsReported: boolean
  measuredAt: string
  receivedAt: string
}
interface Runtime { provisioned: boolean, running: boolean, setup?: boolean | null, suspended: boolean, configVersion: number | null }
interface Row {
  id: string
  name: string
  state: string
  suspended: boolean
  watched: boolean
  health: Health | null
  liveVersion: number | null
  problems: { problem: string, since: string }[]
  now: string[]
  runtime: Runtime | 'unreachable' | null
}
interface Answer { runtimeLinked: boolean, checkedAt: string, servers: Row[] }

const { t } = useI18n()
const route = useRoute()

const answer = ref<Answer | null>(null)
const failed = ref<number | null>(null)
const loading = ref(false)

async function load() {
  loading.value = true
  try {
    answer.value = await $fetch<Answer>('/api/operator/health')
    failed.value = null
  }
  catch (error) {
    failed.value = (error as { statusCode?: number }).statusCode ?? 500
  }
  finally {
    loading.value = false
  }
}
onMounted(load)

const signInHref = computed(() => `/api/auth/discord?returnTo=${encodeURIComponent(route.fullPath)}`)
const timeFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const time = (iso: string) => timeFormat.format(new Date(iso))

function stateText(row: Row) {
  if (row.suspended) return t('dashboard.operator.states.suspended')
  const state = t(`dashboard.operator.states.${row.state}`)
  return row.watched ? state : `${state}, ${t('dashboard.operator.states.notWatched')}`
}
function botText(row: Row) {
  const runtime = row.runtime
  if (runtime === null) return t('dashboard.operator.bot.notAsked')
  if (runtime === 'unreachable') return t('dashboard.operator.bot.unreachable')
  if (!runtime.provisioned) return t('dashboard.operator.bot.notProvisioned')
  if (!runtime.running || runtime.suspended) return t('dashboard.operator.bot.stopped')
  return t(`dashboard.operator.bot.${runtime.setup ? 'setup' : 'running'}`)
}
function discordText(row: Row) {
  if (!row.health) return t('dashboard.operator.discord.none')
  return t(`dashboard.operator.discord.${row.health.gatewayConnected ? 'connected' : 'disconnected'}`)
}
function configLines(row: Row) {
  const lines = [
    row.health?.configVersion != null ? t('dashboard.operator.config.running', { version: row.health.configVersion }) : t('dashboard.operator.config.none'),
    row.liveVersion !== null ? t('dashboard.operator.config.live', { version: row.liveVersion }) : t('dashboard.operator.config.noLive'),
  ]
  if (row.health?.configLoadedAt) lines.push(t('dashboard.operator.config.loaded', { time: time(row.health.configLoadedAt) }))
  return lines
}
function backupText(row: Row) {
  if (!row.health?.backupsReported) return t('dashboard.operator.backup.notReported')
  return row.health.lastBackupAt ? time(row.health.lastBackupAt) : t('dashboard.operator.backup.none')
}
// Open alerts from the last check, plus anything this look sees that the next check will record.
function problemLines(row: Row) {
  const lines = row.problems.map(p => t('dashboard.operator.problems.since', { problem: t(`dashboard.operator.problems.${p.problem}`), time: time(p.since) }))
  for (const problem of row.now) {
    if (!row.problems.some(p => p.problem === problem)) lines.push(t(`dashboard.operator.problems.${problem}`))
  }
  return lines
}

useSeoMeta({ title: () => t('dashboard.operator.title'), description: () => t('dashboard.description'), robots: 'noindex' })
</script>

<template>
  <main
    id="content"
    tabindex="-1"
    class="rv-main rv-dash"
  >
    <div class="rv-dash-head">
      <span class="rv-kicker">{{ t('dashboard.kicker') }}</span>
      <div class="rv-dash-title">
        <h1 class="rv-h1 rv-dash-h1">
          {{ t('dashboard.operator.title') }}
        </h1>
      </div>
    </div>
    <p
      class="rv-sr"
      role="status"
    >
      {{ loading ? t('dashboard.state.loading') : answer ? t('dashboard.operator.checked', { time: time(answer.checkedAt) }) : '' }}
    </p>
    <div class="rv-dash-body">
      <div
        v-if="failed === 404"
        class="rv-card rv-tone-card rv-dash-state"
      >
        <h2 class="rv-title">
          {{ t('dashboard.operator.notOperator.title') }}
        </h2>
        <p class="rv-text">
          {{ t('dashboard.operator.notOperator.text') }}
        </p>
        <a
          class="rv-btn rv-btn-primary"
          :href="signInHref"
        >{{ t('dashboard.operator.notOperator.action') }}</a>
      </div>
      <p
        v-else-if="failed"
        class="rv-intro"
        role="alert"
      >
        {{ t('dashboard.state.error') }}
      </p>
      <p
        v-else-if="!answer"
        class="rv-intro"
      >
        {{ t('dashboard.state.loading') }}
      </p>
      <template v-else>
        <p class="rv-intro">
          {{ t('dashboard.operator.intro') }}
          {{ t('dashboard.operator.checked', { time: time(answer.checkedAt) }) }}
          <template v-if="!answer.runtimeLinked">
            {{ t('dashboard.operator.noLink') }}
          </template>
        </p>
        <div
          class="rv-table-wrap rv-op-table"
          role="region"
          tabindex="0"
          :aria-label="t('dashboard.operator.tableRegion')"
        >
          <table class="rv-table">
            <caption class="rv-sr">
              {{ t('dashboard.operator.caption') }}
            </caption>
            <thead>
              <tr>
                <th
                  v-for="column in ['server', 'bot', 'discord', 'report', 'config', 'backup', 'problems']"
                  :key="column"
                  scope="col"
                >
                  {{ t(`dashboard.operator.columns.${column}`) }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in answer.servers"
                :key="row.id"
              >
                <th scope="row">
                  {{ row.name }}
                  <span class="rv-op-sub">{{ row.id }}</span>
                  <span class="rv-op-sub">{{ stateText(row) }}</span>
                </th>
                <td>{{ botText(row) }}</td>
                <td>{{ discordText(row) }}</td>
                <td>{{ row.health ? time(row.health.receivedAt) : t('dashboard.operator.discord.none') }}</td>
                <td>
                  <span
                    v-for="line in configLines(row)"
                    :key="line"
                    class="rv-op-line"
                  >{{ line }}</span>
                </td>
                <td>{{ backupText(row) }}</td>
                <td>
                  <span
                    v-for="line in problemLines(row)"
                    :key="line"
                    class="rv-op-line"
                  >{{ line }}</span>
                  <template v-if="problemLines(row).length === 0">
                    {{ t('dashboard.operator.problems.none') }}
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <button
          type="button"
          class="rv-btn rv-btn-ghost rv-op-refresh"
          :disabled="loading"
          @click="load"
        >
          {{ t('dashboard.operator.refresh') }}
        </button>
      </template>
    </div>
  </main>
</template>

<style scoped>
.rv-op-sub,
.rv-op-line { display: block; }
.rv-op-sub { font-family: var(--font-mono); font-size: var(--type-body-s-size); font-weight: 400; color: var(--muted); }
.rv-op-refresh { margin-top: var(--space-16); }
</style>
