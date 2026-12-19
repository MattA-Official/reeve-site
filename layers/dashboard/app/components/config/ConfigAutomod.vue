<!-- Board: Site-Citation-Dashboard-Config, AutoMod ("built from the same parts"). The exemptions every rule
inherits, the managed rules, and one rule's settings and actions. Removing a rule stays in TOML. -->
<script setup lang="ts">
import {
  AUTOMOD_ACTIONS,
  AUTOMOD_MAX,
  AUTOMOD_SHARED,
  AUTOMOD_TRIGGERS,
  TIMEOUT_MAX_MINUTES,
  actionsRaw,
  automodRuleSettings,
  automodRules,
  compareRefs,
  internalRules,
  newAutomodRuleRaw,
  newManagedKey,
  publicRules,
  settingKey,
  valueAt,
  type AutomodAction,
  type AutomodActionType,
  type AutomodTrigger,
  type Setting,
} from '../../utils/config-settings'
import { useConfigDraft } from '../../composables/useConfigDraft'

const { t } = useI18n()
const draft = useConfigDraft()
const FILE = 'automod.toml'
const automod = computed(() => draft.table(FILE))
const rules = computed(() => automodRules(automod.value))
const managed = computed(() => draft.files[FILE].trim() !== '')
const failed = ref('')
const said = ref('')

const editing = ref<number | null>(null)
const rule = computed(() => rules.value.find(r => r.index === editing.value) ?? null)
watch(rules, (now) => {
  if ((editing.value === null || !now.some(r => r.index === editing.value)) && now[0]) editing.value = now[0].index
}, { immediate: true })

// Every rule number, for what a hit breaks.
const refs = computed(() => [
  ...publicRules(draft.table('rules/public.toml')).map(r => r.ref),
  ...internalRules(draft.table('rules/internal.toml')).map(r => r.ref),
].sort(compareRefs))

// A rule's exempt_staff follows [automod]'s while it inherits, and is on otherwise.
const staffDefault = (inherits: boolean) => inherits ? valueAt(automod.value, ['automod', 'exempt_staff']) !== false : true
const ruleSettings = computed<Setting[]>(() => rule.value ? automodRuleSettings(rule.value, refs.value, staffDefault(rule.value.inheritExemptions)) : [])
const fieldWords = (setting: Setting) => `dashboard.config.form.automod.fields.${setting.path.at(-1)}`
const sharedWords = (setting: Setting) => `dashboard.config.form.automod.shared.${setting.path.at(-1)}`

// Problems not tied to one field: the file's syntax, and too many rules of a trigger.
const fileProblems = computed(() => draft.issues.value.filter(i => i.file === FILE && (i.key === '' || i.key === 'automod.toml rule')))
const ruleKey = (r: { managedKey: string, index: number }) => r.managedKey ? `automod.toml rule.${r.managedKey}` : `automod.toml rule[${r.index}]`
const problemCount = (r: { managedKey: string, index: number }) => draft.issuesFor(ruleKey(r)).length
const actionProblems = computed(() => rule.value ? draft.issuesFor(`${ruleKey(rule.value)}.actions`) : [])

const triggerName = (trigger: AutomodTrigger | null) => trigger ? t(`dashboard.config.form.automod.triggers.${trigger}`) : t('dashboard.config.form.automod.triggerUnknown')
const actionSummary = (actions: AutomodAction[]) => actions.length
  ? actions.map(a => t(`dashboard.config.form.automod.actions.${a.type}`)).join(', ')
  : t('dashboard.config.form.automod.noActions')

// The [channels] keys of warden.toml, where an alert can go.
const alertChannels = computed(() => {
  const channels = valueAt(draft.main.value, ['channels'])
  return channels && typeof channels === 'object' && !Array.isArray(channels) ? Object.keys(channels).sort() : []
})

// Each new action clears what an earlier one said went wrong.
function report(reason: string | null): boolean {
  failed.value = !reason ? '' : reason === 'checker' ? t('dashboard.config.form.checker.failed') : t('dashboard.config.form.editFailed', { reason })
  return !reason
}

// The actions are one value in the file, so each change writes them all. The new list is worked out
// when the write's turn comes, from the actions the writes before it left, so two quick changes (an
// alert ticked, then a message typed) both stay.
const minutesError = ref('')
function writeActions(change: (now: AutomodAction[]) => AutomodAction[]) {
  failed.value = ''
  if (!rule.value) return Promise.resolve(false)
  // The form never renumbers rules (it only appends them), so the number taken now still names this
  // rule when the write's turn comes.
  const index = rule.value.index
  return draft.setValue(['rule', String(index), 'actions'], () => actionsRaw(change(rules.value.find(r => r.index === index)?.actions ?? [])), FILE).then(report)
}
const has = (type: AutomodActionType) => rule.value?.actions.find(a => a.type === type)
function toggleAction(type: AutomodActionType, on: boolean) {
  const added: AutomodAction = type === 'send_alert'
    ? { type, channel: alertChannels.value.includes('log_automod') ? 'log_automod' : alertChannels.value[0] }
    : type === 'timeout' ? { type, minutes: 10 } : { type }
  return writeActions(now => on ? [...now.filter(a => a.type !== type), added] : now.filter(a => a.type !== type))
}
function changeAction(type: AutomodActionType, change: Partial<AutomodAction>) {
  return writeActions(now => now.map(a => a.type === type ? { ...a, ...change } : a))
}

// What is typed in the message and minutes fields stays as typed while the field has focus, even when
// another change redraws the rule; otherwise it follows the file.
const typing = ref<'message' | 'minutes' | null>(null)
const typedMessage = ref('')
const typedMinutes = ref('')
watchEffect(() => {
  if (typing.value !== 'message') typedMessage.value = has('block_message')?.customMessage ?? ''
})
watchEffect(() => {
  // While a number is refused, what was typed stays so it can be put right.
  if (typing.value !== 'minutes' && !minutesError.value) typedMinutes.value = String(has('timeout')?.minutes ?? 10)
})
function onMinutes(event: Event) {
  const text = (event.target as HTMLInputElement).value.trim()
  const minutes = Number(text)
  if (!/^\d+$/.test(text) || minutes < 1 || minutes > TIMEOUT_MAX_MINUTES) {
    minutesError.value = t('dashboard.config.form.settings.between', { min: 1, max: TIMEOUT_MAX_MINUTES })
    return
  }
  minutesError.value = ''
  return changeAction('timeout', { minutes })
}
const onMessage = (event: Event) => changeAction('block_message', { customMessage: (event.target as HTMLInputElement).value.trim() || undefined })

async function edit(index: number) {
  failed.value = ''
  minutesError.value = ''
  editing.value = index
  await nextTick()
  document.getElementById('cfg-automod-rule')?.focus()
}

// A new rule: the triggers with room left, the first rule number as what a hit breaks, and the alert
// channel when warden.toml has one. Keyword, profile, preset and mention rules then need their words,
// presets or limit, as Warden's check says.
const counts = computed(() => Object.fromEntries(AUTOMOD_TRIGGERS.map(tr => [tr, rules.value.filter(r => r.trigger === tr).length])) as Record<AutomodTrigger, number>)
const addable = computed(() => AUTOMOD_TRIGGERS.filter(tr => counts.value[tr] < AUTOMOD_MAX[tr]))
const newTrigger = ref<AutomodTrigger | ''>('')
async function addRule() {
  if (!newTrigger.value) {
    failed.value = t('dashboard.config.form.automod.chooseTriggerFirst')
    return
  }
  const trigger = newTrigger.value
  const key = newManagedKey(trigger, rules.value.map(r => r.managedKey))
  const raw = newAutomodRuleRaw(trigger, key, refs.value[0] ?? '1', alertChannels.value.includes('log_automod') ? 'log_automod' : null)
  const added = await draft.appendTable(['rule'], raw, FILE)
  if ('error' in added) {
    report(added.error)
    return
  }
  failed.value = ''
  newTrigger.value = ''
  said.value = t('dashboard.config.form.automod.added', { rule: triggerName(trigger) })
  await edit(added.index)
}
</script>

<template>
  <div class="rv-cfg-stack">
    <section
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-sec-automod"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.automod.tag') }}</span>
      <h2
        id="cfg-sec-automod"
        class="rv-title rv-title-s"
      >
        {{ t('dashboard.config.form.sections.automod') }}
      </h2>
      <p class="rv-text rv-text-s">
        {{ t(managed ? 'dashboard.config.form.automod.intro' : 'dashboard.config.form.automod.unmanaged') }}
      </p>
      <div
        v-if="fileProblems.length"
        class="rv-cfg-problem"
        role="status"
      >
        <p
          v-for="problem in fileProblems"
          :key="problem.message"
          class="rv-text rv-text-s"
        >
          <strong>{{ t('dashboard.config.form.channels.problemLabel') }}</strong> {{ problem.message }}
        </p>
      </div>
      <p
        v-if="!rules.length"
        class="rv-text rv-text-s"
      >
        {{ t('dashboard.config.form.automod.noRules') }}
      </p>
      <div
        v-else
        class="rv-table-wrap"
        role="region"
        :aria-label="t('dashboard.config.form.automod.tableLabel')"
        tabindex="0"
      >
        <table class="rv-table">
          <thead>
            <tr>
              <th scope="col">
                {{ t('dashboard.config.form.automod.rule') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.automod.trigger') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.automod.does') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.automod.state') }}
              </th>
              <th scope="col">
                <span class="rv-sr">{{ t('dashboard.config.form.automod.editColumn') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="r in rules"
              :key="r.index"
            >
              <th scope="row">
                {{ r.name || r.managedKey }}
              </th>
              <td>{{ triggerName(r.trigger) }}</td>
              <td>{{ actionSummary(r.actions) }}</td>
              <td>
                {{ t(r.enabled ? 'dashboard.config.form.automod.on' : 'dashboard.config.form.automod.off') }}
                <span v-if="problemCount(r)">{{ t('dashboard.config.form.badge.problems', { count: problemCount(r) }) }}</span>
              </td>
              <td>
                <strong v-if="editing === r.index">{{ t('dashboard.config.form.automod.editingBelow') }}</strong>
                <button
                  v-else
                  type="button"
                  class="rv-btn rv-btn-ghost rv-btn-s"
                  @click="edit(r.index)"
                >
                  {{ t('dashboard.config.form.automod.edit', { rule: r.name || r.managedKey }) }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="rv-cfg-field-row">
        <label
          class="rv-sr"
          for="cfg-automod-new"
        >{{ t('dashboard.config.form.automod.newTrigger') }}</label>
        <select
          id="cfg-automod-new"
          v-model="newTrigger"
          class="rv-input"
          :aria-describedby="'cfg-automod-new-help'"
          @change="failed = ''"
        >
          <option value="">
            {{ t('dashboard.config.form.automod.newTrigger') }}
          </option>
          <option
            v-for="trigger in addable"
            :key="trigger"
            :value="trigger"
          >
            {{ triggerName(trigger) }}
          </option>
        </select>
        <button
          type="button"
          class="rv-btn rv-btn-ghost rv-btn-s"
          :aria-disabled="newTrigger ? undefined : 'true'"
          @click="addRule"
        >
          {{ t('dashboard.config.form.automod.add') }}
        </button>
      </div>
      <p
        id="cfg-automod-new-help"
        class="rv-cfg-help"
      >
        {{ t('dashboard.config.form.automod.addHelp') }}
      </p>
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
    </section>

    <section
      v-if="rule"
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-automod-rule"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.automod.ruleTag', { trigger: triggerName(rule.trigger) }) }}</span>
      <h2
        id="cfg-automod-rule"
        class="rv-title rv-title-s"
        tabindex="-1"
      >
        {{ rule.name || rule.managedKey }}
      </h2>
      <p class="rv-cfg-help">
        {{ t('dashboard.config.form.automod.keyHelp') }}
        <code class="rv-code-inline">managed_key = "{{ rule.managedKey }}"</code>
      </p>
      <ConfigSetting
        v-for="setting in ruleSettings.slice(0, -5)"
        :key="settingKey(setting)"
        :setting="setting"
        :words="fieldWords(setting)"
      />

      <fieldset
        v-if="rule.trigger"
        class="rv-cfg-field rv-cfg-fieldset"
        :aria-describedby="actionProblems.length ? 'cfg-automod-actions-help cfg-automod-actions-problem' : 'cfg-automod-actions-help'"
      >
        <legend class="rv-cfg-field-head">
          {{ t('dashboard.config.form.automod.actionsLabel') }}
          <code class="rv-code-inline">actions</code>
        </legend>
        <span
          id="cfg-automod-actions-help"
          class="rv-cfg-help"
        >{{ t('dashboard.config.form.automod.actionsHelp') }}</span>
        <div
          v-for="type in AUTOMOD_ACTIONS[rule.trigger]"
          :key="type"
          class="rv-cfg-action"
        >
          <label class="rv-cfg-check">
            <input
              type="checkbox"
              :checked="!!has(type)"
              @change="toggleAction(type, ($event.target as HTMLInputElement).checked)"
            >
            <span>{{ t(`dashboard.config.form.automod.actions.${type}`) }}</span>
          </label>
          <div
            v-if="type === 'block_message' && has(type)"
            class="rv-cfg-field-row"
          >
            <label
              class="rv-cfg-help"
              for="cfg-automod-message"
            >{{ t('dashboard.config.form.automod.messageLabel') }}</label>
            <input
              id="cfg-automod-message"
              v-model="typedMessage"
              class="rv-input"
              type="text"
              maxlength="150"
              aria-describedby="cfg-automod-message-help"
              @focus="typing = 'message'"
              @blur="typing = null"
              @change="onMessage"
            >
            <span
              id="cfg-automod-message-help"
              class="rv-cfg-help"
            >{{ t('dashboard.config.form.automod.messageHelp') }}</span>
          </div>
          <div
            v-if="type === 'send_alert' && has(type)"
            class="rv-cfg-field-row"
          >
            <label
              class="rv-cfg-help"
              for="cfg-automod-alert"
            >{{ t('dashboard.config.form.automod.alertLabel') }}</label>
            <select
              id="cfg-automod-alert"
              class="rv-input"
              :value="has(type)?.channel"
              @change="changeAction('send_alert', { channel: ($event.target as HTMLSelectElement).value })"
            >
              <option
                v-for="key in alertChannels"
                :key="key"
                :value="key"
              >
                {{ key }}
              </option>
            </select>
          </div>
          <div
            v-if="type === 'timeout' && has(type)"
            class="rv-cfg-field-row"
          >
            <label
              class="rv-cfg-help"
              for="cfg-automod-minutes"
            >{{ t('dashboard.config.form.automod.minutesLabel') }}</label>
            <input
              id="cfg-automod-minutes"
              v-model="typedMinutes"
              class="rv-input rv-input-mono"
              type="text"
              inputmode="numeric"
              autocomplete="off"
              :aria-invalid="minutesError ? 'true' : undefined"
              aria-describedby="cfg-automod-minutes-error"
              @focus="typing = 'minutes'"
              @blur="typing = null"
              @input="minutesError = ''"
              @change="onMinutes"
            >
            <p
              id="cfg-automod-minutes-error"
              class="rv-dash-notice"
              role="alert"
            >
              {{ minutesError }}
            </p>
          </div>
        </div>
        <div
          role="status"
          class="rv-cfg-problems"
        >
          <div
            v-if="actionProblems.length"
            id="cfg-automod-actions-problem"
            class="rv-cfg-problem"
          >
            <p
              v-for="problem in actionProblems"
              :key="problem.message"
              class="rv-text rv-text-s"
            >
              <strong>{{ t('dashboard.config.form.channels.problemLabel') }}</strong> {{ problem.message }}
            </p>
          </div>
        </div>
      </fieldset>

      <h3 class="rv-cfg-subhead">
        {{ t('dashboard.config.form.automod.exemptionsHead') }}
      </h3>
      <ConfigSetting
        v-for="setting in ruleSettings.slice(-5)"
        :key="settingKey(setting)"
        :setting="setting"
        :words="fieldWords(setting)"
      />
      <p class="rv-cfg-help">
        {{ t('dashboard.config.form.automod.removeHelp') }}
      </p>
    </section>

    <section
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-sec-automod-shared"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.automod.sharedTag') }}</span>
      <h2
        id="cfg-sec-automod-shared"
        class="rv-title rv-title-s"
      >
        {{ t('dashboard.config.form.automod.sharedTitle') }}
      </h2>
      <p class="rv-text rv-text-s">
        {{ t('dashboard.config.form.automod.sharedText') }}
      </p>
      <ConfigSetting
        v-for="setting in AUTOMOD_SHARED"
        :key="settingKey(setting)"
        :setting="setting"
        :words="sharedWords(setting)"
      />
    </section>
  </div>
</template>
