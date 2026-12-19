<!-- Boards: Site-Citation-Dashboard-Config and -Config-Phone (Warden ADR 0041). The form and the TOML view
edit the same working copy; Check asks the server's bot, Save and apply checks again, stores a version and
makes it live once the bot has applied it (the C4 routes). Needs owner or Administrator, which the routes
enforce. -->
<script setup lang="ts">
import { CONFIG_DRAFT, CONFIG_FILES, createConfigDraft } from '../../composables/useConfigDraft'
import { readToml, setupStatus } from '../../utils/config-form'

const { t } = useI18n()
const localePath = useLocalePath()
const { isBuilt } = useSiteLinks()
const { selectedId, selected, user, statusOf, announcement } = useDashboard()

const draft = createConfigDraft()
provide(CONFIG_DRAFT, draft)

// The board's sections, in its order.
const SECTIONS = ['setup', 'staff', 'channels', 'logging', 'tickets', 'reports', 'appeals', 'restrictions', 'retention', 'ai', 'rules', 'automod', 'toml', 'history'] as const
type Section = typeof SECTIONS[number]
// The plain sections, all settings and no lists of tables.
const PLAIN = ['logging', 'reports', 'appeals', 'restrictions', 'retention'] as const
const isPlain = (name: Section): name is typeof PLAIN[number] => (PLAIN as readonly string[]).includes(name)
// The warden.toml tables each section edits, for its count of problems.
const TABLES: Partial<Record<Section, string[]>> = { staff: ['staff'], channels: ['channels'], logging: ['logging'], tickets: ['tickets'], reports: ['reports'], appeals: ['appeals'], restrictions: ['restrictions', 'durations'], retention: ['retention'], ai: ['llm', 'channels.llm_admin_review'] }
const section = ref<Section>('setup')
const reviewing = ref(false)

type Phase = 'edit' | 'checking' | 'checked' | 'problems' | 'saving' | 'saved'
const loaded = ref(false)
const failed = ref<number | null>(null)
const basedOn = ref<number | null>(null)
const phase = ref<Phase>('edit')
const problems = ref<string[]>([])
const notice = ref('')
const savedAt = ref('')
const replaced = ref(false)
// Problems from the last check stay in view while they are fixed, marked as out of date once edited.
const stale = ref(false)
const sideState = ref<HTMLElement | null>(null)
const main = ref<HTMLElement | null>(null)

// "13 December 2026, 21:27", the brand book's form.
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const stamp = (at: Date) => `${dateFormat.format(at)}, ${clockFormat.format(at)}`

watch(selectedId, async (id) => {
  loaded.value = false
  failed.value = null
  phase.value = 'edit'
  notice.value = ''
  reviewing.value = false
  draft.checked.value = null
  if (!id) return
  announcement.value = t('dashboard.state.loadingServer', { server: selected.value?.name ?? '' })
  try {
    const answer = await $fetch<{ live: { version: number, files: Record<string, string> } | null }>(`/api/servers/${id}/config`)
    basedOn.value = answer.live?.version ?? null
    const live = answer.live?.files ?? {}
    draft.live.value = { ...live }
    for (const name of CONFIG_FILES) draft.files[name] = live[name] ?? ''
    loaded.value = true
    announcement.value = t('dashboard.state.loaded', { server: selected.value?.name ?? '' })
    // The pickers' names; the form still works on IDs if Discord can't be reached.
    void draft.loadDirectory(id)
  }
  catch (error) {
    failed.value = statusOf(error) ?? 500
    announcement.value = ''
  }
}, { immediate: true })

// Warden can't start without these (warden-rules files.rs reads all three rules files), so an empty one is
// reported here rather than sent to the bot. automod.toml and warden.local.toml are optional.
const REQUIRED = ['warden.toml', 'rules/public.toml', 'rules/internal.toml', 'rules/ethics.md'] as const
function emptyRequired(): boolean {
  const empty = REQUIRED.filter(name => (draft.files[name] ?? '').trim() === '')
  if (!empty.length) return false
  notice.value = ''
  problems.value = empty.map(file => t('dashboard.config.emptyFile', { file }))
  stale.value = false
  phase.value = 'problems'
  showResult()
  return true
}

// Files outside the form's five (warden.local.toml) go back unchanged; optional files left empty are left out.
const bundle = () => {
  const out: Record<string, string> = Object.fromEntries(Object.entries(draft.live.value).filter(([name]) => !(CONFIG_FILES as readonly string[]).includes(name)))
  for (const name of CONFIG_FILES) {
    if (name === 'warden.toml' || draft.files[name].trim() !== '') out[name] = draft.files[name]
  }
  return out
}

// Any edit makes an earlier check or save out of date. A problems list stays, marked as from the last check.
watch(() => draft.files, () => {
  if (phase.value === 'problems') stale.value = true
  else if (phase.value !== 'checking' && phase.value !== 'saving') phase.value = 'edit'
}, { deep: true })

// The result sits beside the form on a wide screen and above it on a phone: bring it into view when it arrives.
function showResult() {
  nextTick(() => {
    const box = sideState.value?.getBoundingClientRect()
    if (box && (box.top < 0 || box.bottom > window.innerHeight)) sideState.value?.scrollIntoView({ block: 'nearest' })
  })
}

function failure(error: unknown) {
  const status = statusOf(error)
  const data = (error as { data?: { error?: string, errors?: string[] } } | null)?.data
  if (status === 422 && data?.error === 'invalid') {
    problems.value = data.errors ?? []
    stale.value = false
    phase.value = 'problems'
    showResult()
    return
  }
  phase.value = 'edit'
  // Learned triage's mode is the owner's choice (screening tab): the save is refused with a reason.
  const triage = data?.error && ['triage_owner_only', 'triage_not_allowed', 'triage_unreadable'].includes(data.error) ? data.error : null
  if (triage) notice.value = t(`dashboard.config.${triage}`)
  else if (status === 409) notice.value = t('dashboard.config.changed')
  else if (status === 422) notice.value = t('dashboard.config.notApplied')
  else if (status === 503) notice.value = t('dashboard.config.unavailable')
  else if (status === 403) notice.value = t('dashboard.config.notAdmin')
  else notice.value = t('dashboard.state.error')
  showResult()
}

async function check() {
  if (!selectedId.value || busy.value || emptyRequired()) return
  notice.value = ''
  phase.value = 'checking'
  try {
    const files = bundle()
    const result = await $fetch<{ ok: boolean, errors?: string[] }>(`/api/servers/${selectedId.value}/config/check`, { method: 'POST', body: { files } })
    problems.value = result.errors ?? []
    stale.value = false
    phase.value = result.ok ? 'checked' : 'problems'
    if (result.ok) draft.checked.value = readToml(files['warden.toml'])
    showResult()
  }
  catch (error) {
    failure(error)
  }
}

async function save() {
  if (!selectedId.value || busy.value || emptyRequired()) return
  notice.value = ''
  phase.value = 'saving'
  const files = bundle()
  try {
    const result = await $fetch<{ version: number, replaced?: number | null }>(`/api/servers/${selectedId.value}/config`, { method: 'POST', body: { files, basedOn: basedOn.value } })
    basedOn.value = result.version
    draft.live.value = files
    // Saving checks with Discord first, so what was saved has passed.
    draft.checked.value = readToml(files['warden.toml'])
    replaced.value = result.replaced != null
    savedAt.value = stamp(new Date())
    phase.value = 'saved'
    reviewing.value = false
    // The Save button has gone with the review: focus the result that replaced it.
    nextTick(() => sideState.value?.querySelector<HTMLElement>('h2')?.focus())
    showResult()
  }
  catch (error) {
    failure(error)
  }
}

const busy = computed(() => phase.value === 'checking' || phase.value === 'saving')

// Focus moves to the new section's heading, except from the phone's select: moving through its options
// must not take the person away from it (WCAG 3.2.2).
function go(next: string, options: { focus?: boolean } = {}) {
  if (!(SECTIONS as readonly string[]).includes(next)) return
  section.value = next as Section
  reviewing.value = false
  if (options.focus !== false) nextTick(focusHeading)
}

function focusHeading() {
  const heading = [...(main.value?.querySelectorAll<HTMLElement>('h2') ?? [])].find(h => !sideState.value?.contains(h))
  if (!heading) return
  heading.tabIndex = -1
  heading.focus()
}

const reviewButton = ref<HTMLButtonElement | null>(null)
function closeReview() {
  reviewing.value = false
  nextTick(() => reviewButton.value?.focus())
}

function openReview() {
  reviewing.value = true
  nextTick(() => document.getElementById('cfg-review')?.focus())
}

// What each section still needs, in words beside its name.
const status = computed(() => setupStatus(draft.files))
function badge(name: Section): string {
  if (name === 'setup') {
    const missing = status.value.channels.missing.length + (status.value.hasConfigGrant ? 0 : 1) + (status.value.rules.public ? 0 : 1)
    return missing ? t('dashboard.config.form.badge.missing', { count: missing }) : ''
  }
  // The rules files' problems name no key, so they're counted by file.
  const count = name === 'rules'
    ? draft.issues.value.filter(issue => issue.file.startsWith('rules/')).length
    : name === 'automod'
      ? draft.issues.value.filter(issue => issue.file === 'automod.toml').length
      : (TABLES[name] ?? []).reduce((sum, table) => sum + draft.issuesFor(table).length, 0)
  return count ? t('dashboard.config.form.badge.problems', { count }) : ''
}
</script>

<template>
  <DashboardShell :title="t('dashboard.tabs.config')">
    <p
      v-if="failed"
      class="rv-intro"
      role="alert"
    >
      {{ t(failed === 403 ? 'dashboard.config.notAdmin' : failed === 503 ? 'dashboard.config.unavailable' : 'dashboard.state.error') }}
    </p>
    <p
      v-else-if="!loaded"
      class="rv-intro"
    >
      {{ t('dashboard.state.loading') }}
    </p>
    <div
      v-else
      class="rv-cfg"
    >
      <div class="rv-cfg-layout">
        <nav
          class="rv-cfg-nav"
          :aria-label="t('dashboard.config.form.sections.label')"
        >
          <div class="rv-cfg-nav-select">
            <label
              class="rv-cfg-legend"
              for="cfg-section"
            >{{ t('dashboard.config.form.sections.select') }}</label>
            <select
              id="cfg-section"
              class="rv-input"
              :value="section"
              @change="go(($event.target as HTMLSelectElement).value, { focus: false })"
            >
              <option
                v-for="name in SECTIONS"
                :key="name"
                :value="name"
              >
                {{ badge(name) ? `${t(`dashboard.config.form.sections.${name}`)} (${badge(name)})` : t(`dashboard.config.form.sections.${name}`) }}
              </option>
            </select>
          </div>
          <ul
            class="rv-cfg-nav-list"
            role="list"
          >
            <li
              v-for="name in SECTIONS"
              :key="name"
            >
              <button
                type="button"
                :aria-current="section === name ? 'true' : undefined"
                @click="go(name)"
              >
                <span>{{ t(`dashboard.config.form.sections.${name}`) }}</span>
                <span
                  v-if="badge(name)"
                  class="rv-cfg-badge"
                >{{ badge(name) }}</span>
              </button>
            </li>
          </ul>
        </nav>

        <div
          ref="main"
          class="rv-cfg-main"
        >
          <div class="rv-cfg-bar">
            <span class="rv-cfg-bar-count">{{ draft.pending.value.length ? t(`dashboard.config.form.bar.some.${draft.pending.value.length === 1 ? 'one' : 'other'}`, { count: draft.pending.value.length }) : t('dashboard.config.form.bar.none') }}</span>
            <span class="rv-dash-editor-gap" />
            <button
              type="button"
              class="rv-btn rv-btn-ghost rv-btn-s"
              :aria-disabled="busy ? 'true' : undefined"
              @click="check"
            >
              {{ t('dashboard.config.form.bar.checkDiscord') }}
            </button>
            <button
              ref="reviewButton"
              type="button"
              class="rv-btn rv-btn-primary rv-btn-s"
              :aria-disabled="busy ? 'true' : undefined"
              @click="openReview"
            >
              {{ t('dashboard.config.form.bar.review') }}
            </button>
          </div>
          <p
            class="rv-dash-notice"
            role="alert"
          >
            {{ notice }}
          </p>
          <p
            v-if="draft.checkerFailed.value"
            class="rv-dash-files-note"
          >
            {{ t('dashboard.config.form.checker.failed') }}
          </p>
          <div
            ref="sideState"
            role="status"
            class="rv-dash-side-state"
          >
            <p
              v-if="busy"
              class="rv-intro"
            >
              {{ t(phase === 'saving' ? 'dashboard.config.saving' : 'dashboard.config.working') }}
            </p>
            <div
              v-else-if="phase === 'checked'"
              class="rv-card rv-tone-tint"
            >
              <span class="rv-tag">{{ t('dashboard.config.checked.label') }}</span>
              <h2 class="rv-title rv-title-s">
                {{ t('dashboard.config.checked.title') }}
              </h2>
              <p class="rv-text rv-text-s">
                {{ t('dashboard.config.checked.text', { server: selected?.name ?? '' }) }}
              </p>
            </div>
            <div
              v-else-if="phase === 'problems'"
              class="rv-card rv-tone-ink"
            >
              <span class="rv-tag">{{ t('dashboard.config.problems.label') }}</span>
              <h2 class="rv-title rv-title-s">
                {{ t('dashboard.config.problems.title') }}
              </h2>
              <p class="rv-text rv-text-s">
                {{ t(stale ? 'dashboard.config.problems.stale' : 'dashboard.config.problems.text') }}
              </p>
              <ol class="rv-list rv-list-s">
                <li
                  v-for="problem in problems"
                  :key="problem"
                >
                  {{ problem }}
                </li>
              </ol>
            </div>
            <div
              v-else-if="phase === 'saved'"
              class="rv-card rv-tone-accent"
            >
              <span class="rv-tag">{{ t('dashboard.config.saved.label') }}</span>
              <h2
                class="rv-title rv-title-s"
                tabindex="-1"
              >
                {{ t('dashboard.config.saved.title') }}
              </h2>
              <p class="rv-text rv-text-s">
                {{ t('dashboard.config.saved.text', { time: savedAt, name: user?.name ?? '' }) }}
              </p>
              <p
                v-if="replaced"
                class="rv-text rv-text-s"
              >
                {{ t('dashboard.config.saved.replaced') }}
              </p>
            </div>
          </div>

          <ConfigReview
            v-if="reviewing"
            :busy="busy"
            @save="save"
            @back="closeReview"
          />
          <ConfigSetup
            v-else-if="section === 'setup'"
            :guild="selectedId ?? ''"
            :server="selected?.name ?? ''"
            @go="go"
          />
          <ConfigStaff v-else-if="section === 'staff'" />
          <ConfigChannels
            v-else-if="section === 'channels'"
            :guild="selectedId ?? ''"
            :server="selected?.name ?? ''"
          />
          <ConfigTickets
            v-else-if="section === 'tickets'"
            @go="go"
          />
          <ConfigAi
            v-else-if="section === 'ai'"
            @go="go"
          />
          <ConfigRules v-else-if="section === 'rules'" />
          <ConfigAutomod v-else-if="section === 'automod'" />
          <ConfigSettings
            v-else-if="isPlain(section)"
            :section="section"
          />
          <ConfigFiles
            v-else-if="section === 'toml'"
            :version="basedOn"
            :server="selected?.name ?? ''"
          />
          <ConfigHistory
            v-else-if="section === 'history'"
            :guild="selectedId ?? ''"
            @restored="openReview"
          />

          <div
            v-if="section === 'toml' && !reviewing"
            class="rv-card rv-tone-card"
          >
            <span class="rv-tag">{{ t('dashboard.config.covers.label') }}</span>
            <ol class="rv-list rv-list-s">
              <li
                v-for="item in ($tm('dashboard.config.covers.items') as unknown as string[])"
                :key="item"
              >
                {{ $rt(item) }}
              </li>
            </ol>
            <NuxtLink
              v-if="isBuilt('/docs/reference/configuration')"
              :to="localePath('/docs/reference/configuration')"
            >
              {{ t('dashboard.config.covers.reference') }}
            </NuxtLink>
          </div>
        </div>
      </div>
    </div>
  </DashboardShell>
</template>
