<!-- Board: Site-Citation-Dashboard-Config, Tickets. The ticket settings, the categories, and one category's
settings. Questions stay in TOML: a list of tables can't be written one value at a time. -->
<script setup lang="ts">
import { ENTRY_NAME, staffEntries, stringRaw, stringsRaw } from '../../utils/config-form'
import { SETTINGS, settingKey, ticketCategories, type Setting } from '../../utils/config-settings'
import { useConfigDraft } from '../../composables/useConfigDraft'

const emit = defineEmits<{ go: [section: string] }>()
const { t } = useI18n()
const draft = useConfigDraft()
const categories = computed(() => ticketCategories(draft.main.value))
const editing = ref<string | null>(null)
const category = computed(() => categories.value.find(c => c.key === editing.value) ?? null)
const newKey = ref('')
const keyProblem = ref('')
const failed = ref('')

watch(categories, (now) => {
  if ((editing.value === null || !now.some(c => c.key === editing.value)) && now[0]) editing.value = now[0].key
}, { immediate: true })

const entryNames = computed(() => staffEntries(draft.main.value).map(e => e.name))

// One category's settings, in the reference's order, with its name in the path.
const categorySettings = computed<Setting[]>(() => {
  const key = category.value?.key
  if (!key) return []
  const path = (field: string) => ['tickets', 'categories', key, field]
  return [
    { path: path('label'), kind: 'text', def: null },
    { path: path('description'), kind: 'text', def: null },
    { path: path('handled_by'), kind: 'flags', def: null, choices: entryNames.value, rawChoices: true },
    { path: path('claimable_by'), kind: 'flags', def: null, choices: entryNames.value, rawChoices: true },
    { path: path('admin_only'), kind: 'bool', def: false },
    { path: path('safeguarding'), kind: 'bool', def: false },
    { path: path('llm_enabled'), kind: 'bool', def: null },
    { path: path('send_transcript'), kind: 'bool', def: null },
    { path: path('retention_days'), kind: 'int', def: null, min: 1 },
    { path: path('max_open_per_user'), kind: 'int', def: null, min: 1, max: 255, optional: true },
    { path: path('open'), kind: 'bool', def: true },
  ]
})
const fieldWords = (setting: Setting) => `dashboard.config.form.tickets.fields.${setting.path.at(-1)}`

const handling = (c: typeof categories.value[number]) => t(c.safeguarding
  ? 'dashboard.config.form.tickets.safeguarding'
  : c.adminOnly ? 'dashboard.config.form.tickets.adminOnly' : 'dashboard.config.form.tickets.staff')

async function edit(key: string) {
  editing.value = key
  await nextTick()
  document.getElementById('cfg-category')?.focus()
}

// A new category starts closed to members and to AI, with no transcript, so nothing reaches anyone
// until it's set up. Warden needs a description, a retention and at least one question, so it gets
// those too: questions are edited in TOML.
async function addCategory() {
  const key = newKey.value.trim()
  if (!ENTRY_NAME.test(key)) keyProblem.value = t('dashboard.config.form.tickets.addInvalid')
  else if (categories.value.some(c => c.key === key)) keyProblem.value = t('dashboard.config.form.tickets.addTaken', { key })
  else keyProblem.value = ''
  if (keyProblem.value) return
  const writes: [string, string][] = [
    ['label', stringRaw(key)],
    ['description', stringRaw('')],
    ['handled_by', stringsRaw([])],
    ['claimable_by', stringsRaw([])],
    ['llm_enabled', 'false'],
    ['send_transcript', 'false'],
    ['open', 'false'],
    ['retention_days', '365'],
    ['questions', `[{ id = "details", label = ${stringRaw(t('dashboard.config.form.tickets.starterQuestion'))}, style = "paragraph", required = true }]`],
  ]
  for (const [field, raw] of writes) {
    const reason = await draft.setValue(['tickets', 'categories', key, field], raw)
    if (reason) {
      failed.value = reason === 'checker' ? t('dashboard.config.form.checker.failed') : t('dashboard.config.form.editFailed', { reason })
      return
    }
  }
  failed.value = ''
  newKey.value = ''
  await edit(key)
}
</script>

<template>
  <div class="rv-cfg-stack">
    <section
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-sec-tickets"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.settings.sections.tickets.tag') }}</span>
      <h2
        id="cfg-sec-tickets"
        class="rv-title rv-title-s"
      >
        {{ t('dashboard.config.form.sections.tickets') }}
      </h2>
      <p class="rv-text rv-text-s">
        {{ t('dashboard.config.form.settings.sections.tickets.text') }}
      </p>
      <ConfigSetting
        v-for="setting in SETTINGS.tickets"
        :key="settingKey(setting)"
        :setting="setting"
      />
      <div
        class="rv-table-wrap"
        role="region"
        :aria-label="t('dashboard.config.form.tickets.tableLabel')"
        tabindex="0"
      >
        <table class="rv-table">
          <thead>
            <tr>
              <th scope="col">
                {{ t('dashboard.config.form.tickets.category') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.tickets.handledBy') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.tickets.handling') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.tickets.state') }}
              </th>
              <th scope="col">
                <span class="rv-sr">{{ t('dashboard.config.form.tickets.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="c in categories"
              :key="c.key"
            >
              <th scope="row">
                {{ c.label || c.key }}
              </th>
              <td>{{ c.handledBy.join(', ') || t('dashboard.config.form.staff.none') }}</td>
              <td>{{ handling(c) }}</td>
              <td>{{ t(c.open ? 'dashboard.config.form.tickets.open' : 'dashboard.config.form.tickets.closed') }}</td>
              <td>
                <strong v-if="editing === c.key">{{ t('dashboard.config.form.staff.editing') }}</strong>
                <button
                  v-else
                  type="button"
                  class="rv-btn rv-btn-ghost rv-btn-s"
                  @click="edit(c.key)"
                >
                  {{ t('dashboard.config.form.tickets.edit', { name: c.label || c.key }) }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="rv-cfg-field">
        <label for="cfg-category-new">{{ t('dashboard.config.form.tickets.addKey') }}</label>
        <span
          id="cfg-category-new-help"
          class="rv-cfg-help"
        >{{ t('dashboard.config.form.tickets.addHelp') }}</span>
        <div class="rv-cfg-field-row">
          <input
            id="cfg-category-new"
            v-model="newKey"
            class="rv-input rv-input-mono"
            autocomplete="off"
            spellcheck="false"
            :aria-describedby="keyProblem ? 'cfg-category-new-help cfg-category-new-problem' : 'cfg-category-new-help'"
            :aria-invalid="keyProblem ? 'true' : undefined"
            @keydown.enter.prevent="addCategory"
          >
          <button
            type="button"
            class="rv-btn rv-btn-ghost rv-btn-s"
            @click="addCategory"
          >
            {{ t('dashboard.config.form.tickets.addGo') }}
          </button>
        </div>
        <p
          id="cfg-category-new-problem"
          class="rv-dash-notice"
          role="alert"
        >
          {{ keyProblem || failed }}
        </p>
      </div>
    </section>

    <section
      v-if="category"
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-category"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.tickets.categoryTag') }}</span>
      <h2
        id="cfg-category"
        class="rv-title rv-title-s"
        tabindex="-1"
      >
        {{ category.label || category.key }}
      </h2>
      <ConfigSetting
        v-for="setting in categorySettings"
        :key="settingKey(setting)"
        :setting="setting"
        :words="fieldWords(setting)"
      />
      <div class="rv-cfg-field">
        <div class="rv-cfg-field-head">
          <span>{{ t('dashboard.config.form.tickets.questions') }}</span>
          <code class="rv-code-inline">tickets.categories.{{ category.key }}.questions</code>
        </div>
        <p class="rv-cfg-help">
          {{ t('dashboard.config.form.tickets.questionsText', { count: category.questions }) }}
        </p>
        <button
          type="button"
          class="rv-dash-textbtn"
          @click="emit('go', 'toml')"
        >
          {{ t('dashboard.config.form.later.open') }}
        </button>
      </div>
    </section>
  </div>
</template>
