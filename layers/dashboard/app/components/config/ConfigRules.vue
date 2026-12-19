<!-- Board: Site-Citation-Dashboard-Config, Rules. Each public rule with the internal rules under it, where each
rule is used, and the ethics notes. Removing a rule is done in TOML, so nothing that cites it breaks unseen. -->
<script setup lang="ts">
import { stringRaw } from '../../utils/config-form'
import { automodCiting, internalRules, nextRef, publicRules, settingKey, valueAt, type Setting } from '../../utils/config-settings'
import { useConfigDraft } from '../../composables/useConfigDraft'

const { t } = useI18n()
const draft = useConfigDraft()
const failed = ref('')
const editing = ref<string | null>(null)

const publics = computed(() => publicRules(draft.table('rules/public.toml')))
const internals = computed(() => internalRules(draft.table('rules/internal.toml')))
const under = (ref: string) => internals.value.filter(r => r.ref.startsWith(`${ref}.`))
const fileProblems = computed(() => draft.issues.value.filter(i => i.file.startsWith('rules/')))

const PUBLIC = 'rules/public.toml'
const INTERNAL = 'rules/internal.toml'
const publicSettings = (ref: string): Setting[] => [
  { path: ['rule', ref, 'title'], kind: 'text', def: null, file: PUBLIC },
  { path: ['rule', ref, 'text'], kind: 'para', def: null, file: PUBLIC },
]
const internalSettings = (ref: string): Setting[] => [
  { path: ['rule', ref, 'title'], kind: 'text', def: null, file: INTERNAL },
  { path: ['rule', ref, 'guidance'], kind: 'para', def: null, file: INTERNAL },
  { path: ['rule', ref, 'examples'], kind: 'lines', def: [], file: INTERNAL },
  { path: ['rule', ref, 'not_examples'], kind: 'lines', def: [], file: INTERNAL },
  { path: ['rule', ref, 'escalation'], kind: 'lines', def: [], file: INTERNAL },
  { path: ['rule', ref, 'llm_hint'], kind: 'para', def: null, file: INTERNAL, optional: true },
  { path: ['rule', ref, 'llm_enabled'], kind: 'bool', def: null, file: INTERNAL },
  { path: ['rule', ref, 'safeguarding'], kind: 'bool', def: false, file: INTERNAL },
]
const words = (kind: 'public' | 'internal', setting: Setting) => `dashboard.config.form.rules.${kind}.${setting.path.at(-1)}`

const status = (rule: { llmEnabled: boolean, safeguarding: boolean }) => t(rule.safeguarding
  ? 'dashboard.config.form.rules.status.safeguarding'
  : rule.llmEnabled ? 'dashboard.config.form.rules.status.ai' : 'dashboard.config.form.rules.status.noAi')

// Where a public rule is used: AutoMod rules that cite it or a rule under it, and AI modes set under it.
function usedBy(ref: string): string {
  const automod = automodCiting(draft.table('automod.toml'), ref)
  const modes = [{ ref }, ...under(ref)]
    .filter((r) => {
      const mode = valueAt(draft.main.value, ['llm', 'rules', r.ref, 'mode'])
      return mode === 'act' || mode === 'off'
    })
    .map(r => r.ref)
  const parts = [
    automod ? t(automod === 1 ? 'dashboard.config.form.rules.usedAutomod.one' : 'dashboard.config.form.rules.usedAutomod.other', { count: automod }) : '',
    modes.length ? t('dashboard.config.form.rules.usedModes', { rules: modes.join(', ') }) : '',
  ].filter(Boolean)
  return parts.length ? t('dashboard.config.form.rules.usedBy', { uses: parts.join(', ') }) : t('dashboard.config.form.rules.usedByNothing')
}

function report(reason: string | null): boolean {
  failed.value = !reason ? '' : reason === 'checker' ? t('dashboard.config.form.checker.failed') : t('dashboard.config.form.editFailed', { reason })
  return !reason
}

async function edit(ref: string) {
  editing.value = ref
  await nextTick()
  document.getElementById('cfg-rule-editing')?.focus()
}

// A new rule starts with words to replace, so the files still pass; an internal one starts closed to AI.
async function addPublic() {
  const ref = nextRef(publics.value.map(r => r.ref))
  if (!report(await draft.setValue(['rule', ref, 'title'], stringRaw(t('dashboard.config.form.rules.newTitle')), PUBLIC))) return
  if (!report(await draft.setValue(['rule', ref, 'text'], stringRaw(t('dashboard.config.form.rules.newText')), PUBLIC))) return
  await nextTick()
  document.getElementById(`cfg-rule-${ref}`)?.focus()
}
async function addInternal(parent: string) {
  const ref = nextRef(internals.value.map(r => r.ref), parent)
  const writes: [string, string][] = [
    ['title', stringRaw(t('dashboard.config.form.rules.newInternalTitle'))],
    ['guidance', stringRaw(t('dashboard.config.form.rules.newGuidance'))],
    ['llm_enabled', 'false'],
  ]
  for (const [field, raw] of writes) {
    if (!report(await draft.setValue(['rule', ref, field], raw, INTERNAL))) return
  }
  await edit(ref)
}
</script>

<template>
  <div class="rv-cfg-stack">
    <p class="rv-text rv-text-s">
      {{ t('dashboard.config.form.rules.intro') }}
    </p>
    <div
      role="status"
      class="rv-cfg-problems"
    >
      <div
        v-if="fileProblems.length"
        class="rv-cfg-problem"
      >
        <p
          v-for="problem in fileProblems"
          :key="`${problem.file}${problem.message}`"
          class="rv-text rv-text-s"
        >
          <strong>{{ t('dashboard.config.form.channels.problemLabel') }}</strong> {{ problem.file }}: {{ problem.message }}
        </p>
      </div>
    </div>
    <p
      class="rv-dash-notice"
      role="alert"
    >
      {{ failed }}
    </p>

    <template
      v-for="rule in publics"
      :key="rule.ref"
    >
      <section
        class="rv-card rv-tone-card rv-cfg-section"
        :aria-labelledby="`cfg-rule-${rule.ref}`"
      >
        <span class="rv-tag">{{ t('dashboard.config.form.rules.tag', { rule: rule.ref }) }}</span>
        <h2
          :id="`cfg-rule-${rule.ref}`"
          class="rv-title rv-title-s"
          tabindex="-1"
        >
          {{ rule.title || t('dashboard.config.form.rules.untitled', { rule: rule.ref }) }}
        </h2>
        <ConfigSetting
          v-for="setting in publicSettings(rule.ref)"
          :key="settingKey(setting)"
          :setting="setting"
          :words="words('public', setting)"
        />
        <div class="rv-cfg-field">
          <h3
            :id="`cfg-rule-${rule.ref}-internal`"
            class="rv-cfg-subhead"
          >
            {{ t('dashboard.config.form.rules.internalHead') }}
          </h3>
          <p
            v-if="!under(rule.ref).length"
            class="rv-text rv-text-s"
          >
            {{ t('dashboard.config.form.rules.noInternal') }}
          </p>
          <ul
            v-else
            class="rv-cfg-rules"
            role="list"
            :aria-labelledby="`cfg-rule-${rule.ref}-internal`"
          >
            <li
              v-for="sub in under(rule.ref)"
              :key="sub.ref"
            >
              <div class="rv-cfg-rule-head">
                <span class="rv-mono">{{ sub.ref }}</span>
                <strong>{{ sub.title }}</strong>
                <span class="rv-chip">{{ status(sub) }}</span>
              </div>
              <p class="rv-cfg-help">
                {{ sub.guidance }}
              </p>
              <strong v-if="editing === sub.ref">{{ t('dashboard.config.form.rules.editingBelow', { rule: sub.ref }) }}</strong>
              <button
                v-else
                type="button"
                class="rv-btn rv-btn-ghost rv-btn-s"
                @click="edit(sub.ref)"
              >
                {{ t('dashboard.config.form.rules.edit', { rule: sub.ref }) }}
              </button>
            </li>
          </ul>
          <div class="rv-cfg-field-row">
            <button
              type="button"
              class="rv-btn rv-btn-ghost rv-btn-s"
              @click="addInternal(rule.ref)"
            >
              {{ t('dashboard.config.form.rules.addInternal', { rule: nextRef(internals.map(r => r.ref), rule.ref) }) }}
            </button>
          </div>
          <p class="rv-cfg-help">
            {{ usedBy(rule.ref) }}
          </p>
        </div>
      </section>

      <section
        v-if="editing && editing.startsWith(`${rule.ref}.`) && internals.some(r => r.ref === editing)"
        class="rv-card rv-tone-card rv-cfg-section"
        aria-labelledby="cfg-rule-editing"
      >
        <span class="rv-tag">{{ t('dashboard.config.form.rules.internalTag', { rule: editing }) }}</span>
        <h2
          id="cfg-rule-editing"
          class="rv-title rv-title-s"
          tabindex="-1"
        >
          {{ internals.find(r => r.ref === editing)?.title || editing }}
        </h2>
        <ConfigSetting
          v-for="setting in internalSettings(editing)"
          :key="settingKey(setting)"
          :setting="setting"
          :words="words('internal', setting)"
        />
      </section>
    </template>

    <div class="rv-cfg-field-row">
      <button
        type="button"
        class="rv-btn rv-btn-ghost rv-btn-s"
        @click="addPublic"
      >
        {{ t('dashboard.config.form.rules.addPublic', { rule: nextRef(publics.map(r => r.ref)) }) }}
      </button>
    </div>

    <section
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-rule-ethics"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.rules.ethicsTag') }}</span>
      <h2
        id="cfg-rule-ethics"
        class="rv-title rv-title-s"
      >
        {{ t('dashboard.config.form.rules.ethicsTitle') }}
      </h2>
      <div class="rv-cfg-field">
        <div class="rv-cfg-field-head">
          <label for="cfg-rule-ethics-text">{{ t('dashboard.config.form.rules.ethicsLabel') }}</label>
          <code class="rv-code-inline">rules/ethics.md</code>
        </div>
        <span
          id="cfg-rule-ethics-help"
          class="rv-cfg-help"
        >{{ t('dashboard.config.form.rules.ethicsHelp') }}</span>
        <textarea
          id="cfg-rule-ethics-text"
          v-model="draft.files['rules/ethics.md']"
          class="rv-input rv-cfg-textarea rv-cfg-textarea-tall"
          rows="10"
          aria-describedby="cfg-rule-ethics-help"
        />
      </div>
    </section>
  </div>
</template>
