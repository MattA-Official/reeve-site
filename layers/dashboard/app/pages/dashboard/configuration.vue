<!-- Boards: Site-Citation-Dashboard-Live and -Live-Phone, Configuration tab (hosted build plan D2) -->
<script setup lang="ts">
// The server's config bundle, one tab per file. Check asks the server's bot; Save and reload checks again,
// stores a version and makes it live once the bot has applied it (the C4 routes). Needs owner or
// Administrator, which the routes enforce.
const { t } = useI18n()
const localePath = useLocalePath()
const { isBuilt } = useSiteLinks()
const { selectedId, selected, user, statusOf, announcement } = useDashboard()

// The files the board shows, in its order. warden.toml is required; the rest may be left empty.
const FILES = ['warden.toml', 'automod.toml', 'rules/public.toml', 'rules/internal.toml', 'rules/ethics.md'] as const
type FileName = typeof FILES[number]

type Phase = 'edit' | 'checking' | 'checked' | 'problems' | 'saving' | 'saved'
const loaded = ref(false)
const failed = ref<number | null>(null)
const basedOn = ref<number | null>(null)
const files = reactive<Record<FileName, string>>(Object.fromEntries(FILES.map(name => [name, ''])) as Record<FileName, string>)
// Files outside the board's five (warden.local.toml) are kept as they are and sent back unchanged.
const otherFiles = ref<Record<string, string>>({})
const current = ref<FileName>('warden.toml')
const phase = ref<Phase>('edit')
const problems = ref<string[]>([])
const notice = ref('')
const savedAt = ref('')
const replaced = ref(false)
// Problems from the last check stay in view while they are fixed, marked as out of date once edited.
const stale = ref(false)
const sideState = ref<HTMLElement | null>(null)

// "13 December 2026, 21:27", the brand book's form.
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const stamp = (at: Date) => `${dateFormat.format(at)}, ${clockFormat.format(at)}`

watch(selectedId, async (id) => {
  loaded.value = false
  failed.value = null
  phase.value = 'edit'
  notice.value = ''
  if (!id) return
  announcement.value = t('dashboard.state.loadingServer', { server: selected.value?.name ?? '' })
  try {
    const answer = await $fetch<{ live: { version: number, files: Record<string, string> } | null }>(`/api/servers/${id}/config`)
    basedOn.value = answer.live?.version ?? null
    const live = answer.live?.files ?? {}
    for (const name of FILES) files[name] = live[name] ?? ''
    otherFiles.value = Object.fromEntries(Object.entries(live).filter(([name]) => !(FILES as readonly string[]).includes(name)))
    loaded.value = true
    announcement.value = t('dashboard.state.loaded', { server: selected.value?.name ?? '' })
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
  const empty = REQUIRED.filter(name => (files[name] ?? '').trim() === '')
  if (!empty.length) return false
  notice.value = ''
  problems.value = empty.map(file => t('dashboard.config.emptyFile', { file }))
  stale.value = false
  phase.value = 'problems'
  showResult()
  return true
}

// Optional files left empty are left out of the bundle.
const bundle = () => ({
  ...otherFiles.value,
  ...Object.fromEntries(FILES.filter(name => name === 'warden.toml' || files[name].trim() !== '').map(name => [name, files[name]])),
})

// Any edit makes an earlier check or save out of date. A problems list stays, marked as from the last check.
watch(files, () => {
  if (phase.value === 'problems') stale.value = true
  else if (phase.value !== 'checking' && phase.value !== 'saving') phase.value = 'edit'
})

// On a phone the result sits below the editor, so bring it into view when it arrives.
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
    const result = await $fetch<{ ok: boolean, errors?: string[] }>(`/api/servers/${selectedId.value}/config/check`, { method: 'POST', body: { files: bundle() } })
    problems.value = result.errors ?? []
    stale.value = false
    phase.value = result.ok ? 'checked' : 'problems'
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
  try {
    const result = await $fetch<{ version: number, replaced?: number | null }>(`/api/servers/${selectedId.value}/config`, { method: 'POST', body: { files: bundle(), basedOn: basedOn.value } })
    basedOn.value = result.version
    replaced.value = result.replaced != null
    savedAt.value = stamp(new Date())
    phase.value = 'saved'
    showResult()
  }
  catch (error) {
    failure(error)
  }
}

const busy = computed(() => phase.value === 'checking' || phase.value === 'saving')

// Tabs: Left, Right, Home and End move between files, as the horizontal tabs pattern expects.
const tabId = (name: string) => `cfg-tab-${name.replace(/\W/g, '-')}`
function onTabKey(event: KeyboardEvent, index: number) {
  const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 }
  let next = index
  if (event.key in moves) next = (index + moves[event.key]! + FILES.length) % FILES.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = FILES.length - 1
  else return
  event.preventDefault()
  current.value = FILES[next]!
  document.getElementById(tabId(FILES[next]!))?.focus()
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
      class="rv-grid rv-grid-side"
    >
      <div class="rv-dash-editor">
        <div class="rv-dash-editor-bar">
          <span class="rv-chip rv-chip-ref">{{ t('dashboard.config.label') }}</span>
          <span class="rv-dash-editor-gap" />
          <button
            type="button"
            class="rv-btn rv-btn-ghost rv-btn-s"
            :aria-disabled="busy ? 'true' : undefined"
            @click="check"
          >
            {{ t('dashboard.config.check') }}
          </button>
          <button
            type="button"
            class="rv-btn rv-btn-primary rv-btn-s"
            :aria-disabled="busy ? 'true' : undefined"
            @click="save"
          >
            {{ t('dashboard.config.save') }}
          </button>
        </div>
        <div
          role="tablist"
          class="rv-dash-files"
          :aria-label="t('dashboard.config.files')"
        >
          <button
            v-for="(name, index) in FILES"
            :id="tabId(name)"
            :key="name"
            type="button"
            role="tab"
            :aria-selected="current === name ? 'true' : 'false'"
            aria-controls="cfg-panel"
            :tabindex="current === name ? 0 : -1"
            @click="current = name"
            @keydown="onTabKey($event, index)"
          >
            {{ name }}
          </button>
        </div>
        <p class="rv-dash-files-note">
          {{ t('dashboard.config.filesNote') }}
        </p>
        <div
          id="cfg-panel"
          role="tabpanel"
          :aria-labelledby="tabId(current)"
        >
          <label
            class="rv-sr"
            for="cfg-text"
          >{{ current }}</label>
          <textarea
            id="cfg-text"
            v-model="files[current]"
            class="rv-editor"
            spellcheck="false"
            autocomplete="off"
            rows="26"
            :aria-describedby="files[current] === '' && current === 'automod.toml' ? 'cfg-empty' : undefined"
          />
          <p
            v-if="files[current] === '' && current === 'automod.toml'"
            id="cfg-empty"
            class="rv-dash-files-note"
          >
            {{ t('dashboard.config.empty') }}
          </p>
        </div>
        <p
          class="rv-dash-notice"
          role="alert"
        >
          {{ notice }}
        </p>
      </div>

      <div class="rv-dash-side">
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
            <h2 class="rv-title rv-title-s">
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
          <div
            v-else
            class="rv-card rv-tone-card"
          >
            <span class="rv-tag">{{ t('dashboard.config.before.label') }}</span>
            <p class="rv-text rv-text-s">
              {{ t('dashboard.config.before.text') }}
            </p>
          </div>
        </div>
        <div class="rv-card rv-tone-card">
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
  </DashboardShell>
</template>
