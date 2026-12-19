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
  triageAllowed: boolean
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

// Letting an owner turn screening (learned triage) on, or no longer letting them. Each change needs a
// reason, which the operator log keeps.
const changing = ref<Row | null>(null)
const reason = ref('')
const sending = ref(false)
const triageMessage = ref('')
const triageProblem = ref('')
const triageForm = ref<HTMLElement | null>(null)
const MIN_REASON = 3

async function askTriage(row: Row) {
  changing.value = row
  reason.value = ''
  triageMessage.value = ''
  triageProblem.value = ''
  await nextTick()
  triageForm.value?.focus()
}

// The row as the table shows it now: a refresh while the form is open replaces the rows.
function setShown(id: string, allowed: boolean) {
  const shown = answer.value?.servers.find(server => server.id === id)
  if (shown) shown.triageAllowed = allowed
}

async function backToRow(id: string) {
  changing.value = null
  await nextTick()
  document.getElementById(`op-triage-${id}`)?.focus()
}

async function sendTriage() {
  const row = changing.value
  if (!row || sending.value) return
  if (reason.value.trim().length < MIN_REASON) {
    triageProblem.value = t('dashboard.operator.triage.reasonShort')
    document.getElementById('op-triage-reason')?.focus()
    return
  }
  const allowed = !row.triageAllowed
  sending.value = true
  triageProblem.value = ''
  try {
    await $fetch(`/api/operator/servers/${row.id}/triage`, { method: 'POST', body: { allowed, reason: reason.value.trim() } })
    setShown(row.id, allowed)
    triageMessage.value = t(`dashboard.operator.triage.done.${allowed ? 'allowed' : 'stopped'}`, { server: row.name })
    await backToRow(row.id)
  }
  catch (error) {
    const { statusCode: status, data } = error as { statusCode?: number, data?: { changed?: boolean } }
    if (status === 409 && data?.changed === false) {
      // It already was as asked: someone else changed it first.
      setShown(row.id, allowed)
      triageMessage.value = t(`dashboard.operator.triage.done.${allowed ? 'allowed' : 'stopped'}`, { server: row.name })
      await backToRow(row.id)
    }
    else {
      triageProblem.value = t(`dashboard.operator.triage.failed.${status === 409 ? 'gone' : 'other'}`)
      document.getElementById('op-triage-reason')?.focus()
    }
  }
  finally {
    sending.value = false
  }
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
                  v-for="column in ['server', 'bot', 'discord', 'report', 'config', 'backup', 'problems', 'triage']"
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
                <td>
                  <span class="rv-op-line">{{ t(`dashboard.operator.triage.${row.triageAllowed ? 'allowed' : 'notAllowed'}`) }}</span>
                  <button
                    :id="`op-triage-${row.id}`"
                    type="button"
                    class="rv-btn rv-btn-ghost rv-btn-s rv-op-act"
                    :aria-label="t(`dashboard.operator.triage.${row.triageAllowed ? 'stopFor' : 'allowFor'}`, { server: row.name })"
                    :aria-expanded="changing?.id === row.id"
                    :aria-controls="changing ? 'op-triage-form' : undefined"
                    @click="askTriage(row)"
                  >
                    {{ t(`dashboard.operator.triage.${row.triageAllowed ? 'stop' : 'allow'}`) }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <form
          v-if="changing"
          id="op-triage-form"
          ref="triageForm"
          class="rv-card rv-tone-card rv-op-form"
          tabindex="-1"
          aria-labelledby="op-triage-title"
          aria-describedby="op-triage-text"
          @submit.prevent="sendTriage"
        >
          <h2
            id="op-triage-title"
            class="rv-title"
          >
            {{ t(`dashboard.operator.triage.${changing.triageAllowed ? 'stopFor' : 'allowFor'}`, { server: changing.name }) }}
          </h2>
          <p
            id="op-triage-text"
            class="rv-text"
          >
            {{ t(`dashboard.operator.triage.${changing.triageAllowed ? 'stopText' : 'allowText'}`) }}
          </p>
          <label
            for="op-triage-reason"
            class="rv-op-label"
          >{{ t('dashboard.operator.triage.reason') }}</label>
          <span
            id="op-triage-reason-help"
            class="rv-cfg-help"
          >{{ t('dashboard.operator.triage.reasonHelp') }}</span>
          <textarea
            id="op-triage-reason"
            v-model="reason"
            class="rv-input rv-cfg-textarea"
            rows="2"
            maxlength="500"
            :aria-invalid="triageProblem !== ''"
            aria-describedby="op-triage-reason-help op-triage-problem"
            @input="triageProblem = ''"
          />
          <p
            id="op-triage-problem"
            class="rv-dash-notice"
            role="alert"
          >
            {{ triageProblem }}
          </p>
          <div class="rv-cfg-actions">
            <button
              type="submit"
              class="rv-btn rv-btn-primary rv-btn-s"
              :aria-disabled="sending"
            >
              {{ t(`dashboard.operator.triage.${changing.triageAllowed ? 'stop' : 'allow'}`) }}
            </button>
            <button
              type="button"
              class="rv-btn rv-btn-ghost rv-btn-s"
              @click="backToRow(changing.id)"
            >
              {{ t('dashboard.operator.triage.keep') }}
            </button>
          </div>
        </form>
        <p
          class="rv-dash-notice"
          role="status"
        >
          {{ triageMessage }}
        </p>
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
.rv-op-table { margin-top: var(--space-16); }
.rv-op-act { margin-top: var(--space-8); }
.rv-op-form { display: grid; gap: var(--space-8); margin-top: var(--space-16); max-width: 60ch; }
.rv-op-label { font-weight: 600; }
</style>
