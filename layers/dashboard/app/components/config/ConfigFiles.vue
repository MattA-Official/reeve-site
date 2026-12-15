<!-- Board: Site-Citation-Dashboard-Config, TOML and sharing. The files themselves: what the form reads
and writes, for advanced edits and for copying a config to or from another server. -->
<script setup lang="ts">
import { CONFIG_FILES, useConfigDraft } from '../../composables/useConfigDraft'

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
  </section>
</template>
