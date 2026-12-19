<!-- Board: Site-Citation-Dashboard-Config, TOML and sharing. The files themselves: what the form reads
and writes, for advanced edits and for copying a config to or from another server. -->
<script setup lang="ts">
import { CONFIG_FILES, useConfigDraft, type ConfigFileName } from '../../composables/useConfigDraft'
import { foreignIds, remapIds, suggestions, zipFiles, type ForeignId, type Suggestion } from '../../utils/config-share'

const { t } = useI18n()
const draft = useConfigDraft()
const current = ref<typeof CONFIG_FILES[number]>('warden.toml')

const tabId = (name: string) => `cfg-tab-${name.replace(/\W/g, '-')}`
function onTabKey(event: KeyboardEvent, index: number) {
  const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 }
  let next = index
  if (event.key in moves) next = (index + moves[event.key]! + CONFIG_FILES.length) % CONFIG_FILES.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = CONFIG_FILES.length - 1
  else return
  event.preventDefault()
  current.value = CONFIG_FILES[next]!
  document.getElementById(tabId(CONFIG_FILES[next]!))?.focus()
}

const fileIssues = computed(() => draft.issues.value.filter(issue => issue.file === current.value))

// Download: the files as last saved, not the edits in progress, so what's shared is what the bot runs.
const props = defineProps<{ version: number | null, server: string }>()
const saved = computed(() => Object.fromEntries(Object.entries(draft.live.value).filter(([, text]) => text.trim() !== '')))
function download() {
  if (!Object.keys(saved.value).length) return
  const zip = zipFiles(saved.value)
  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: 'application/zip' }))
  const link = document.createElement('a')
  link.href = url
  link.download = props.version ? `reeve-config-v${props.version}.zip` : 'reeve-config.zip'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

// Paste check: IDs in pasted text that this server has neither as a channel nor as a role, each with this
// server's best match by name. Nothing changes until Use these; Keep the IDs as pasted leaves the text.
const pasted = ref<{ file: ConfigFileName, foreign: ForeignId[] } | null>(null)
const choices = ref<Record<string, string>>({})
const noNames = ref(false)
const pasteDone = ref('')
const names = computed(() => draft.directory.value)
const options = (foreign: ForeignId) => (names.value ? suggestions(foreign, names.value) : [])

function onPaste(event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text') ?? ''
  pasteDone.value = ''
  noNames.value = false
  pasted.value = null
  if (!names.value) {
    noNames.value = foreignIds(text, { channels: [], roles: [] }).length > 0
    return
  }
  const foreign = foreignIds(text, names.value)
  if (!foreign.length) return
  choices.value = Object.fromEntries(foreign.map((item) => {
    const [best] = options(item)
    return [item.id, best?.match ? best.id : '']
  }))
  // Focus stays in the editor, where the text is landing; the status line says where to look.
  pasted.value = { file: current.value, foreign }
  pasteDone.value = t(`dashboard.config.form.paste.found.${foreign.length === 1 ? 'one' : 'other'}`, { count: foreign.length })
}

// The card is about the file it was pasted into: it goes when another file is shown.
watch(current, () => {
  pasted.value = null
})

function usePasteChoices() {
  if (!pasted.value) return
  const picked = pasted.value.foreign.flatMap((from) => {
    const to = options(from).find(option => option.id === choices.value[from.id])
    return to ? [{ from, to }] : []
  })
  const file = pasted.value.file
  draft.files[file] = remapIds(draft.files[file], picked)
  pasteDone.value = t(`dashboard.config.form.paste.done.${picked.length === 1 ? 'one' : 'other'}`, { count: picked.length })
  closePaste()
}

function closePaste() {
  pasted.value = null
  nextTick(() => document.getElementById('cfg-text')?.focus())
}

function optionText(option: Suggestion): string {
  const name = `${names.value?.roles.some(r => r.id === option.id) ? '@' : '#'}${option.name}`
  if (option.match === 'same') return t('dashboard.config.form.paste.same', { name })
  if (option.match === 'closest') return t('dashboard.config.form.paste.closest', { name })
  return name
}
</script>

<template>
  <section
    class="rv-dash-editor"
    aria-labelledby="cfg-files"
  >
    <span class="rv-tag">{{ t('dashboard.config.form.toml.tag') }}</span>
    <h2
      id="cfg-files"
      class="rv-title rv-title-s"
    >
      {{ t('dashboard.config.form.toml.title') }}
    </h2>
    <p class="rv-text rv-text-s">
      {{ t('dashboard.config.form.toml.text') }}
    </p>
    <div
      role="tablist"
      class="rv-dash-files"
      :aria-label="t('dashboard.config.files')"
    >
      <button
        v-for="(name, index) in CONFIG_FILES"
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
        v-model="draft.files[current]"
        class="rv-editor"
        spellcheck="false"
        autocomplete="off"
        rows="26"
        :aria-describedby="fileIssues.length ? 'cfg-file-issues' : (draft.files[current] === '' && current === 'automod.toml' ? 'cfg-empty' : undefined)"
        @paste="onPaste"
      />
      <p
        v-if="draft.files[current] === '' && current === 'automod.toml'"
        id="cfg-empty"
        class="rv-dash-files-note"
      >
        {{ t('dashboard.config.empty') }}
      </p>
      <div
        v-if="fileIssues.length"
        id="cfg-file-issues"
        class="rv-cfg-problem"
      >
        <p class="rv-text rv-text-s">
          {{ t('dashboard.config.form.toml.issues') }}
        </p>
        <ul class="rv-list rv-list-s">
          <li
            v-for="issue in fileIssues"
            :key="`${issue.key}:${issue.message}`"
          >
            {{ issue.key ? t('dashboard.config.form.toml.issueAt', { file: issue.file, key: issue.key, message: issue.message }) : t('dashboard.config.form.toml.issueIn', { file: issue.file, message: issue.message }) }}
          </li>
        </ul>
      </div>
    </div>
    <div class="rv-cfg-actions">
      <button
        type="button"
        class="rv-btn rv-btn-ghost rv-btn-s"
        :aria-disabled="Object.keys(saved).length ? undefined : 'true'"
        aria-describedby="cfg-download-note"
        @click="download"
      >
        {{ t('dashboard.config.form.toml.download') }}
      </button>
      <span
        id="cfg-download-note"
        class="rv-dash-files-note"
      >{{ t(Object.keys(saved).length ? 'dashboard.config.form.toml.downloadNote' : 'dashboard.config.form.toml.downloadNothing') }}</span>
    </div>
    <p
      class="rv-dash-notice"
      role="status"
    >
      {{ noNames ? t('dashboard.config.form.paste.noNames') : pasteDone }}
    </p>
  </section>
  <section
    v-if="pasted"
    class="rv-card rv-tone-tint rv-cfg-section"
    aria-labelledby="cfg-paste"
  >
    <span class="rv-tag">{{ t('dashboard.config.form.paste.tag') }}</span>
    <h2
      id="cfg-paste"
      class="rv-title rv-title-s"
      tabindex="-1"
    >
      {{ t(`dashboard.config.form.paste.title.${pasted.foreign.length === 1 ? 'one' : 'other'}`, { count: pasted.foreign.length }) }}
    </h2>
    <p class="rv-text rv-text-s">
      {{ t('dashboard.config.form.paste.text') }}
    </p>
    <div
      class="rv-table-wrap"
      role="region"
      :aria-label="t('dashboard.config.form.paste.from')"
      tabindex="0"
    >
      <table class="rv-table">
        <thead>
          <tr>
            <th scope="col">
              {{ t('dashboard.config.form.paste.from') }}
            </th>
            <th scope="col">
              {{ t('dashboard.config.form.paste.to', { server }) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="item in pasted.foreign"
            :key="item.id"
          >
            <th scope="row">
              <code>{{ item.key }}</code> {{ item.wasNamed ?? t('dashboard.config.form.paste.unnamed') }}
            </th>
            <td>
              <label
                class="rv-sr"
                :for="`cfg-remap-${item.id}`"
              >{{ t('dashboard.config.form.paste.chooseLabel', { server, key: item.key, was: item.wasNamed ?? item.id }) }}</label>
              <select
                :id="`cfg-remap-${item.id}`"
                v-model="choices[item.id]"
                class="rv-input"
              >
                <template
                  v-for="option in options(item).filter(o => o.match)"
                  :key="option.id"
                >
                  <option :value="option.id">
                    {{ optionText(option) }}
                  </option>
                </template>
                <option value="">
                  {{ t('dashboard.config.form.paste.leave') }}
                </option>
                <option
                  v-for="option in options(item).filter(o => !o.match)"
                  :key="option.id"
                  :value="option.id"
                >
                  {{ optionText(option) }}
                </option>
              </select>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="rv-cfg-actions">
      <button
        type="button"
        class="rv-btn rv-btn-primary rv-btn-s"
        @click="usePasteChoices"
      >
        {{ t('dashboard.config.form.paste.use') }}
      </button>
      <button
        type="button"
        class="rv-btn rv-btn-ghost rv-btn-s"
        @click="closePaste"
      >
        {{ t('dashboard.config.form.paste.keep') }}
      </button>
    </div>
  </section>
</template>
