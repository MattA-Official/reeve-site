<!-- Board: Site-Citation-Dashboard-Config, History. Every saved version, newest first, with what changed in
words. Restore loads an old version into the form; it is reviewed and saved like any edit, so it becomes a
new version and the old ones stay. -->
<script setup lang="ts">
import type { Change } from '../../utils/config-form'
import { CONFIG_FILES, useConfigDraft } from '../../composables/useConfigDraft'

interface HistoryRow {
  version: number
  savedFrom: 'website' | 'discord' | 'expiry'
  savedBy: string | null
  changedKey: string | null
  savedAt: string
  live: boolean
  changes: Change[] | null
  more: number
}

const props = defineProps<{ guild: string }>()
const emit = defineEmits<{ restored: [version: number] }>()
const { t } = useI18n()
const draft = useConfigDraft()
const describe = useChangeWords()
const { user } = useDashboard()

const rows = ref<HistoryRow[] | null>(null)
const failed = ref(false)
const open = ref<number | null>(null)
const asking = ref<number | null>(null)
const working = ref<number | null>(null)
const message = ref('')
const problem = ref('')

onMounted(load)

async function load() {
  failed.value = false
  try {
    const url: string = `/api/servers/${props.guild}/config/history`
    rows.value = (await $fetch<{ versions: HistoryRow[] }>(url)).versions
  }
  catch {
    failed.value = true
  }
}

// "13 December 2026, 21:27", the brand book's form.
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const stamp = (iso: string) => `${dateFormat.format(new Date(iso))}, ${clockFormat.format(new Date(iso))}`

// Who saved it. Only the signed-in person's own name is known here; others show their Discord ID.
function by(row: HistoryRow): string {
  if (row.savedFrom === 'expiry' || !row.savedBy) return t('dashboard.config.form.history.byReeve')
  if (user.value && row.savedBy === user.value.id) return user.value.name
  return t('dashboard.config.form.history.byOther', { id: row.savedBy })
}

function summary(row: HistoryRow): string {
  if (row.savedFrom === 'expiry' && row.changedKey) return t('dashboard.config.form.history.expired', { key: row.changedKey })
  if (row.changes === null) return t('dashboard.config.form.history.unknown')
  if (row.version === 1) return t('dashboard.config.form.history.first')
  const [first] = row.changes
  if (!first) return t('dashboard.config.form.history.nothing')
  const rest = row.changes.length - 1 + row.more
  return rest ? t(`dashboard.config.form.history.andMore.${rest === 1 ? 'one' : 'other'}`, { first: describe(first), count: rest }) : describe(first)
}

const canShow = (row: HistoryRow) => row.version !== 1 && (row.changes?.length ?? 0) > 1

function restore(version: number) {
  message.value = ''
  problem.value = ''
  if (draft.pending.value.length) {
    asking.value = version
    nextTick(() => document.getElementById('cfg-history-ask')?.focus())
    return
  }
  void load1(version)
}

function keep() {
  const version = asking.value
  asking.value = null
  nextTick(() => document.getElementById(`cfg-restore-${version}`)?.focus())
}

async function load1(version: number) {
  asking.value = null
  working.value = version
  message.value = t('dashboard.config.form.history.restoring', { version })
  try {
    const url: string = `/api/servers/${props.guild}/config/versions/${version}`
    const answer = await $fetch<{ version: number, files: Record<string, string> }>(url)
    // The form's files. Others in the bundle (warden.local.toml) stay as saved now.
    for (const name of CONFIG_FILES) draft.files[name] = answer.files[name] ?? ''
    message.value = t('dashboard.config.form.history.restored', { version })
    emit('restored', version)
  }
  catch {
    message.value = ''
    problem.value = t('dashboard.config.form.history.restoreFailed', { version })
    // The button that started it may have gone with the question: put focus back on this version's.
    nextTick(() => document.getElementById(`cfg-restore-${version}`)?.focus())
  }
  finally {
    working.value = null
  }
}
</script>

<template>
  <section
    class="rv-card rv-tone-card rv-cfg-section"
    aria-labelledby="cfg-history"
  >
    <span class="rv-tag">{{ t('dashboard.config.form.history.tag') }}</span>
    <h2
      id="cfg-history"
      class="rv-title rv-title-s"
    >
      {{ t('dashboard.config.form.history.title') }}
    </h2>
    <p class="rv-text rv-text-s">
      {{ t('dashboard.config.form.history.text') }}
    </p>
    <p
      v-if="failed"
      class="rv-text rv-text-s"
      role="alert"
    >
      {{ t('dashboard.config.form.history.failed') }}
    </p>
    <p
      v-else-if="rows === null"
      class="rv-text rv-text-s"
    >
      {{ t('dashboard.config.form.history.loading') }}
    </p>
    <p
      v-else-if="!rows.length"
      class="rv-text rv-text-s"
    >
      {{ t('dashboard.config.form.history.none') }}
    </p>
    <template v-else>
      <div
        v-if="asking !== null"
        id="cfg-history-ask"
        class="rv-cfg-problem"
        tabindex="-1"
        role="group"
        :aria-label="t('dashboard.config.form.history.restore', { version: asking })"
        aria-describedby="cfg-history-ask-text"
      >
        <p
          id="cfg-history-ask-text"
          class="rv-text rv-text-s"
        >
          {{ t(`dashboard.config.form.history.replace.${draft.pending.value.length === 1 ? 'one' : 'other'}`, { version: asking, count: draft.pending.value.length }) }}
        </p>
        <div class="rv-cfg-actions">
          <button
            type="button"
            class="rv-btn rv-btn-primary rv-btn-s"
            @click="load1(asking)"
          >
            {{ t('dashboard.config.form.history.replaceYes') }}
          </button>
          <button
            type="button"
            class="rv-btn rv-btn-ghost rv-btn-s"
            @click="keep"
          >
            {{ t('dashboard.config.form.history.replaceNo') }}
          </button>
        </div>
      </div>
      <p
        class="rv-dash-notice"
        role="status"
      >
        {{ message }}
      </p>
      <p
        class="rv-dash-notice"
        role="alert"
      >
        {{ problem }}
      </p>
      <div
        class="rv-table-wrap"
        role="region"
        :aria-label="t('dashboard.config.form.history.label')"
        tabindex="0"
      >
        <table class="rv-table rv-cfg-history-table">
          <thead>
            <tr>
              <th scope="col">
                {{ t('dashboard.config.form.history.version') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.history.saved') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.history.where') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.history.by') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.history.what') }}
              </th>
              <th scope="col">
                <span class="rv-sr">{{ t('dashboard.config.form.history.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <template
              v-for="row in rows"
              :key="row.version"
            >
              <tr>
                <th scope="row">
                  {{ row.live ? t('dashboard.config.form.history.live', { version: row.version }) : row.version }}
                </th>
                <td>{{ stamp(row.savedAt) }}</td>
                <td>{{ t(`dashboard.config.form.history.from.${row.savedFrom}`) }}</td>
                <td>{{ by(row) }}</td>
                <td>{{ summary(row) }}</td>
                <td>
                  <div class="rv-cfg-row-actions">
                    <button
                      v-if="canShow(row)"
                      type="button"
                      class="rv-textbtn"
                      :aria-expanded="open === row.version ? 'true' : 'false'"
                      :aria-controls="`cfg-changes-${row.version}`"
                      :aria-label="t('dashboard.config.form.history.show', { version: row.version })"
                      @click="open = open === row.version ? null : row.version"
                    >
                      {{ t('dashboard.config.form.history.showShort') }}
                    </button>
                    <span
                      v-if="canShow(row) && !row.live"
                      aria-hidden="true"
                    >·</span>
                    <button
                      v-if="!row.live"
                      :id="`cfg-restore-${row.version}`"
                      type="button"
                      class="rv-textbtn"
                      :aria-label="t('dashboard.config.form.history.restore', { version: row.version })"
                      :aria-disabled="working !== null ? 'true' : undefined"
                      @click="working === null && restore(row.version)"
                    >
                      {{ t('dashboard.config.form.history.restoreShort') }}
                    </button>
                  </div>
                </td>
              </tr>
              <tr
                v-if="canShow(row)"
                v-show="open === row.version"
                :id="`cfg-changes-${row.version}`"
              >
                <td colspan="6">
                  <ol class="rv-list rv-list-s">
                    <li
                      v-for="change in row.changes ?? []"
                      :key="`${change.file}:${change.path}`"
                    >
                      {{ describe(change) }}
                    </li>
                  </ol>
                  <p
                    v-if="row.more"
                    class="rv-text rv-text-s"
                  >
                    {{ t(`dashboard.config.form.history.more.${row.more === 1 ? 'one' : 'other'}`, { count: row.more }) }}
                  </p>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
