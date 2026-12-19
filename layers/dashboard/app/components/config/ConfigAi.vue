<!-- Board: Site-Citation-Dashboard-Config, AI. The hosted model's switch and budget, the screen's mode (shown,
changed on the Screening tab), what AI does for each rule, and actions taken without a person. -->
<script setup lang="ts">
import { channelValue, stringRaw } from '../../utils/config-form'
import { SETTINGS, aiAllowed, internalRules, settingKey, valueAt, type Setting } from '../../utils/config-settings'
import { useConfigDraft } from '../../composables/useConfigDraft'

const emit = defineEmits<{ go: [section: string] }>()
const { t } = useI18n()
const localePath = useLocalePath()
const { tabLink } = useDashboard()
const draft = useConfigDraft()
const failed = ref('')

const MODES = ['advise', 'act', 'off'] as const
type Mode = typeof MODES[number]

const triage = computed(() => {
  const mode = valueAt(draft.main.value, ['llm', 'triage', 'mode'])
  return mode === 'shadow' || mode === 'on' ? mode : 'off'
})
const adminForum = computed(() => {
  const id = channelValue(draft.main.value, 'llm_admin_review')
  return id ? (draft.channelName(id) ? `#${draft.channelName(id)}` : t('dashboard.config.form.channels.notOnServer', { id })) : null
})
const forumProblems = computed(() => draft.issuesFor('channels.llm_admin_review'))

// Every internal rule, with its mode as written (advise when left out) and whether AI may see it at all.
const rules = computed(() => {
  const all = internalRules(draft.table('rules/internal.toml'))
  return all.map((rule) => {
    const written = valueAt(draft.main.value, ['llm', 'rules', rule.ref, 'mode'])
    const threshold = valueAt(draft.main.value, ['llm', 'rules', rule.ref, 'act_threshold'])
    return {
      ...rule,
      allowed: aiAllowed(all, rule.ref),
      mode: (MODES as readonly unknown[]).includes(written) ? written as Mode : 'advise',
      threshold: typeof threshold === 'number' ? threshold : null,
    }
  })
})
const thresholdSetting = (ref: string): Setting => ({ path: ['llm', 'rules', ref, 'act_threshold'], kind: 'decimal', def: null, min: 0, max: 1, optional: true })
// The rule's own problems and its mode's: the threshold's are shown on its field.
const modeProblems = (ref: string) => draft.issues.value.filter(i => i.key === `llm.rules."${ref}"` || i.key === `llm.rules."${ref}".mode`)

const said = ref('')
async function setMode(ref: string, mode: Mode) {
  // Advise is the default, so it's written by leaving the key out.
  const reason = await draft.setValue(['llm', 'rules', ref, 'mode'], mode === 'advise' ? null : stringRaw(mode))
  failed.value = !reason ? '' : reason === 'checker' ? t('dashboard.config.form.checker.failed') : t('dashboard.config.form.editFailed', { reason })
  // The threshold field appears below the table, out of sight of the list: say where it is.
  said.value = !reason && mode === 'act' ? t('dashboard.config.form.ai.thresholdBelow', { rule: ref }) : ''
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
                <span v-if="!rule.allowed">{{ t(rule.safeguarding ? 'dashboard.config.form.ai.safeguarding' : 'dashboard.config.form.ai.notAllowed') }}</span>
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
                    :aria-describedby="[rule.mode === 'act' ? `cfg-ai-mode-${rule.ref}-next` : '', modeProblems(rule.ref).length ? `cfg-ai-mode-${rule.ref}-problem` : ''].filter(Boolean).join(' ') || undefined"
                    @change="setMode(rule.ref, ($event.target as HTMLSelectElement).value as Mode)"
                  >
                    <option
                      v-for="mode in MODES"
                      :key="mode"
                      :value="mode"
                    >
                      {{ t(`dashboard.config.form.ai.modes.${mode}`) }}
                    </option>
                  </select>
                  <p
                    v-if="rule.mode === 'act'"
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
        v-for="rule in rules.filter(r => r.allowed && r.mode === 'act')"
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
