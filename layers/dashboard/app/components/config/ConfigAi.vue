<!-- Board: Site-Citation-Dashboard-Config, AI. The hosted model's switch and budget, the screen's mode (shown,
changed on the Screening tab), what AI does for each rule, and actions taken without a person. -->
<script setup lang="ts">
import { channelValue, stringRaw } from '../../utils/config-form'
import { AI_MODES, SETTINGS, aiAllowed, compareRefs, effectiveMode, internalRules, parentRef, publicRules, safeguarded, settingKey, valueAt, type AiMode, type Setting } from '../../utils/config-settings'
import { useConfigDraft } from '../../composables/useConfigDraft'

const emit = defineEmits<{ go: [section: string] }>()
const { t } = useI18n()
const localePath = useLocalePath()
const { tabLink } = useDashboard()
const draft = useConfigDraft()
const failed = ref('')

const MODES = AI_MODES
type Mode = AiMode

const triage = computed(() => {
  const mode = valueAt(draft.main.value, ['llm', 'triage', 'mode'])
  return mode === 'shadow' || mode === 'on' ? mode : 'off'
})
const adminForum = computed(() => {
  const id = channelValue(draft.main.value, 'llm_admin_review')
  return id ? (draft.channelName(id) ? `#${draft.channelName(id)}` : t('dashboard.config.form.channels.notOnServer', { id })) : null
})
const forumProblems = computed(() => draft.issuesFor('channels.llm_admin_review'))

// Every rule, public numbers first under their own number, with what AI does under it (its own entry in
// [llm.rules], or the closest one above it) and whether AI may see it at all. A public number takes only
// Advise or Off: Warden refuses more there, as subsections may hold what AI must not see.
const llmRules = computed(() => valueAt(draft.main.value, ['llm', 'rules']))
const rules = computed(() => {
  const internal = internalRules(draft.table('rules/internal.toml'))
  const all = [
    ...publicRules(draft.table('rules/public.toml')).map(r => ({ ref: r.ref, title: r.title, isPublic: true })),
    ...internal.map(r => ({ ref: r.ref, title: r.title, isPublic: false })),
  ].sort((a, b) => compareRefs(a.ref, b.ref))
  return all.map((rule) => {
    const own = valueAt(draft.main.value, ['llm', 'rules', rule.ref])
    const effective = effectiveMode(llmRules.value, rule.ref)
    return {
      ...rule,
      allowed: rule.isPublic || aiAllowed(internal, rule.ref),
      safeguarding: safeguarded(internal, rule.ref),
      // A public number written as Act keeps the choice, so the select shows it beside Warden's problem.
      choices: rule.isPublic ? MODES.filter(m => m !== 'act' || effective.mode === 'act') : [...MODES],
      hasEntry: own !== undefined,
      ownMode: own && typeof own === 'object' ? (own as Record<string, unknown>).mode : undefined,
      ...effective,
    }
  })
})
const thresholdSetting = (ref: string): Setting => ({ path: ['llm', 'rules', ref, 'act_threshold'], kind: 'decimal', def: null, above: 0, max: 1, optional: true })
// The rule's own problems and its mode's: the threshold's are shown on its field.
const modeProblems = (ref: string) => draft.issues.value.filter(i => i.key === `llm.rules."${ref}"` || i.key === `llm.rules."${ref}".mode`)

const said = ref('')
async function setMode(ref: string, mode: Mode) {
  // A rule with no entry of its own follows the rule above it, so nothing is written while that gives the
  // mode picked. Otherwise the mode is written: an entry, once there, decides the mode for its rule.
  const row = rules.value.find(r => r.ref === ref)
  const parent = parentRef(ref)
  const inherited = parent ? effectiveMode(llmRules.value, parent).mode : 'advise'
  if (row && !row.hasEntry && mode === inherited) return
  // A public number has nothing above it, and Warden takes no mode there but Off: Advise is no entry at all.
  // Removing its keys removes the table with them.
  const reason = row?.isPublic && mode === 'advise'
    ? (await draft.setValue(['llm', 'rules', ref, 'act_threshold'], null)) ?? await draft.setValue(['llm', 'rules', ref, 'mode'], null)
    : await draft.setValue(['llm', 'rules', ref, 'mode'], stringRaw(mode))
  failed.value = !reason ? '' : reason === 'checker' ? t('dashboard.config.form.checker.failed') : t('dashboard.config.form.editFailed', { reason })
  // The threshold field appears below the table, out of sight of the list: say where it is.
  said.value = !reason && mode === 'act' && !rules.value.find(r => r.ref === ref)?.isPublic ? t('dashboard.config.form.ai.thresholdBelow', { rule: ref }) : ''
}
</script>

<template>
  <div class="rv-cfg-stack">
    <section
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-sec-ai"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.settings.sections.ai.tag') }}</span>
      <h2
        id="cfg-sec-ai"
        class="rv-title rv-title-s"
      >
        {{ t('dashboard.config.form.sections.ai') }}
      </h2>
      <ConfigSetting
        v-for="setting in SETTINGS.ai"
        :key="settingKey(setting)"
        :setting="setting"
      />
      <div class="rv-cfg-field">
        <div class="rv-cfg-field-head">
          <span>{{ t('dashboard.config.form.ai.screening') }}</span>
          <code class="rv-code-inline">llm.triage.mode</code>
        </div>
        <p class="rv-cfg-help">
          {{ t('dashboard.config.form.ai.screeningIs', { mode: t(`dashboard.config.form.ai.triage.${triage}`) }) }}
        </p>
        <NuxtLink
          class="rv-dash-textbtn"
          :to="tabLink(localePath('/dashboard/screening'))"
        >
          {{ t('dashboard.config.form.ai.goScreening') }}
        </NuxtLink>
      </div>
      <div class="rv-cfg-field">
        <div class="rv-cfg-field-head">
          <span>{{ t('dashboard.config.form.ai.adminForum') }}</span>
          <code class="rv-code-inline">channels.llm_admin_review</code>
        </div>
        <p
          id="cfg-ai-forum-help"
          class="rv-cfg-help"
        >
          {{ t('dashboard.config.form.ai.adminForumHelp') }}
          {{ adminForum ? t('dashboard.config.form.ai.adminForumNow', { channel: adminForum }) : t('dashboard.config.form.ai.notSet') }}
        </p>
        <button
          type="button"
          class="rv-dash-textbtn"
          @click="emit('go', 'channels')"
        >
          {{ t('dashboard.config.form.ai.goChannels') }}
        </button>
        <div
          role="status"
          class="rv-cfg-problems"
        >
          <div
            v-if="forumProblems.length"
            class="rv-cfg-problem"
          >
            <p
              v-for="problem in forumProblems"
              :key="problem.message"
              class="rv-text rv-text-s"
            >
              <strong>{{ t('dashboard.config.form.channels.problemLabel') }}</strong> {{ problem.message }}
            </p>
          </div>
        </div>
      </div>
    </section>

    <section
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-sec-ai-rules"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.ai.rulesTag') }}</span>
      <h2
        id="cfg-sec-ai-rules"
        class="rv-title rv-title-s"
      >
        {{ t('dashboard.config.form.ai.rulesTitle') }}
      </h2>
      <p class="rv-text rv-text-s">
        {{ t('dashboard.config.form.ai.rulesText') }}
      </p>
      <p
        v-if="!rules.length"
        class="rv-text rv-text-s"
      >
        {{ t('dashboard.config.form.ai.noRules') }}
      </p>
      <div
        v-else
        class="rv-table-wrap"
        role="region"
        :aria-label="t('dashboard.config.form.ai.rulesTitle')"
        tabindex="0"
      >
        <table class="rv-table">
          <thead>
            <tr>
              <th scope="col">
                {{ t('dashboard.config.form.ai.rule') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.ai.title') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.ai.mode') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="rule in rules"
              :key="rule.ref"
            >
              <th
                scope="row"
                class="rv-mono"
              >
                {{ rule.ref }}
              </th>
              <td>{{ rule.title }}</td>
              <td>
                <template v-if="!rule.allowed">
                  <span>{{ t(rule.safeguarding ? 'dashboard.config.form.ai.safeguarding' : 'dashboard.config.form.ai.notAllowed') }}</span>
                  <button
                    v-if="rule.hasEntry && rule.ownMode !== 'off'"
                    type="button"
                    class="rv-btn rv-btn-ghost rv-btn-s"
                    @click="setMode(rule.ref, 'off')"
                  >
                    {{ t('dashboard.config.form.ai.setOff', { rule: rule.ref }) }}
                  </button>
                </template>
                <template v-else>
                  <label
                    class="rv-sr"
                    :for="`cfg-ai-mode-${rule.ref}`"
                  >{{ t('dashboard.config.form.ai.modeFor', { rule: rule.ref }) }}</label>
                  <select
                    :id="`cfg-ai-mode-${rule.ref}`"
                    class="rv-input"
                    :value="rule.mode"
                    :aria-invalid="modeProblems(rule.ref).length ? 'true' : undefined"
                    :aria-describedby="[rule.from && rule.from !== rule.ref ? `cfg-ai-mode-${rule.ref}-from` : '', rule.mode === 'act' && rule.from === rule.ref ? `cfg-ai-mode-${rule.ref}-next` : '', modeProblems(rule.ref).length ? `cfg-ai-mode-${rule.ref}-problem` : ''].filter(Boolean).join(' ') || undefined"
                    @change="setMode(rule.ref, ($event.target as HTMLSelectElement).value as Mode)"
                  >
                    <option
                      v-for="mode in rule.choices"
                      :key="mode"
                      :value="mode"
                    >
                      {{ t(`dashboard.config.form.ai.modes.${mode}`) }}
                    </option>
                  </select>
                  <p
                    v-if="rule.from && rule.from !== rule.ref"
                    :id="`cfg-ai-mode-${rule.ref}-from`"
                    class="rv-cfg-help"
                  >
                    {{ t('dashboard.config.form.ai.fromRule', { rule: rule.from }) }}
                  </p>
                  <p
                    v-if="rule.mode === 'act' && rule.from === rule.ref"
                    :id="`cfg-ai-mode-${rule.ref}-next`"
                    class="rv-cfg-help"
                  >
                    {{ t('dashboard.config.form.ai.thresholdBelow', { rule: rule.ref }) }}
                  </p>
                </template>
                <p
                  v-if="modeProblems(rule.ref).length"
                  :id="`cfg-ai-mode-${rule.ref}-problem`"
                  class="rv-text rv-text-s"
                >
                  <strong>{{ t('dashboard.config.form.channels.problemLabel') }}</strong>
                  {{ modeProblems(rule.ref).map(p => p.message).join(' ') }}
                </p>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p
        class="rv-dash-notice"
        role="alert"
      >
        {{ failed }}
      </p>
      <p
        class="rv-sr"
        role="status"
      >
        {{ said }}
      </p>
      <ConfigSetting
        v-for="rule in rules.filter(r => r.allowed && r.mode === 'act' && r.from === r.ref)"
        :key="rule.ref"
        :setting="thresholdSetting(rule.ref)"
        words="dashboard.config.form.ai.threshold"
        :params="{ rule: rule.ref }"
      />
    </section>

    <section
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-sec-ai-actions"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.ai.actionsTag') }}</span>
      <h2
        id="cfg-sec-ai-actions"
        class="rv-title rv-title-s"
      >
        {{ t('dashboard.config.form.ai.actionsTitle') }}
      </h2>
      <ConfigSetting
        v-for="setting in SETTINGS.actions"
        :key="settingKey(setting)"
        :setting="setting"
      />
    </section>
  </div>
</template>
