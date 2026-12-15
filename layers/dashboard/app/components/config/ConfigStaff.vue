<!-- Board: Site-Citation-Dashboard-Config, Staff. The staff role entries, and one entry's roles, preset,
extra grants and whether it counts as staff. -->
<script setup lang="ts">
import { countsAsStaff, ENTRY_NAME, GRANT_AREAS, idsRaw, PRESET_GRANTS, PRESETS, staffEntries, stringRaw, stringsRaw, type Preset, type StaffEntry } from '../../utils/config-form'
import { useConfigDraft } from '../../composables/useConfigDraft'

const { t } = useI18n()
const draft = useConfigDraft()
const entries = computed(() => staffEntries(draft.main.value))
const editing = ref<string | null>(null)
const entry = computed<StaffEntry | null>(() => entries.value.find(e => e.name === editing.value) ?? null)
const failed = ref('')
const newName = ref('')
const nameProblem = ref('')

watch(entries, (now) => {
  if (editing.value === null && now[0]) editing.value = now[0].name
}, { immediate: true })

const roleLabel = (id: string) => {
  const name = draft.roleName(id)
  return name ? `@${name}` : t('dashboard.config.form.staff.unknownRole', { id })
}
const presetName = (preset: Preset | null) => t(`dashboard.config.form.staff.presets.${preset ?? 'none'}`)
const grantName = (grant: string) => t(`dashboard.config.form.staff.grantNames.${grant}`)

// Roles a member can be given: not @everyone (left out already) and not an integration's own.
const addable = computed(() => (draft.directory.value?.roles ?? []).filter(r => !r.managed && !entry.value?.roles.includes(r.id)).sort((a, b) => b.position - a.position))

async function write(field: string, raw: string | null) {
  if (!entry.value) return
  const reason = await draft.setValue(['staff', 'roles', entry.value.name, field], raw)
  failed.value = !reason ? '' : reason === 'checker' ? t('dashboard.config.form.checker.failed') : t('dashboard.config.form.editFailed', { reason })
}

const setRoles = (roles: string[]) => write('roles', idsRaw(roles))
// Chosen in the select, added by its button, so moving through the list changes nothing (WCAG 3.2.2).
const picked = ref('')
// Said politely after a role is added or removed, since the list changes out of view.
const said = ref('')
async function addRole() {
  if (!entry.value || !picked.value) return
  const added = picked.value
  await setRoles([...entry.value.roles, added])
  picked.value = ''
  said.value = t('dashboard.config.form.staff.addedRole', { role: roleLabel(added) })
  await nextTick()
  document.getElementById('cfg-entry-add')?.focus()
}
// The button pressed is gone afterwards: focus goes to the next role's, or to the role picker.
async function removeRole(role: string) {
  if (!entry.value) return
  const index = entry.value.roles.indexOf(role)
  said.value = t('dashboard.config.form.staff.removedRole', { role: roleLabel(role) })
  await setRoles(entry.value.roles.filter(r => r !== role))
  await nextTick()
  const buttons = document.querySelectorAll<HTMLButtonElement>('#cfg-entry-chips .rv-cfg-chip-remove')
  ;(buttons[Math.min(index, buttons.length - 1)] ?? document.getElementById('cfg-entry-add'))?.focus()
}
// The Edit button becomes a label, so focus moves to the entry it opened.
async function edit(name: string) {
  editing.value = name
  await nextTick()
  document.getElementById('cfg-entry')?.focus()
}
const setPreset = (preset: Preset | null) => write('preset', preset ? stringRaw(preset) : null)
function toggleGrant(grant: string, on: boolean) {
  if (!entry.value) return
  const grants = on ? [...entry.value.grants, grant] : entry.value.grants.filter(g => g !== grant)
  write('grants', grants.length ? stringsRaw(grants) : null)
}
// Written only when it differs from the default, which follows the preset.
function toggleStaff() {
  if (!entry.value) return
  const now = !countsAsStaff(entry.value)
  write('staff', now === (entry.value.preset !== null) ? null : String(now))
}

async function addEntry() {
  const name = newName.value.trim()
  if (!ENTRY_NAME.test(name)) nameProblem.value = t('dashboard.config.form.staff.addInvalid')
  else if (entries.value.some(e => e.name === name)) nameProblem.value = t('dashboard.config.form.staff.addTaken', { name })
  else nameProblem.value = ''
  if (nameProblem.value) return
  const reason = await draft.setValue(['staff', 'roles', name, 'roles'], idsRaw([]))
  failed.value = !reason ? '' : reason === 'checker' ? t('dashboard.config.form.checker.failed') : t('dashboard.config.form.editFailed', { reason })
  if (!reason) {
    editing.value = name
    newName.value = ''
  }
}

const fromPreset = (grant: string) => entry.value?.preset ? PRESET_GRANTS[entry.value.preset].includes(grant) : false
const extraGrants = (e: StaffEntry) => e.grants.length ? e.grants.map(grantName).join(', ') : t('dashboard.config.form.staff.none')
const entryIssues = computed(() => entry.value ? draft.issuesFor(`staff.roles.${entry.value.name}`) : [])
</script>

<template>
  <div class="rv-cfg-stack">
    <section
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-staff"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.staff.tag') }}</span>
      <h2
        id="cfg-staff"
        class="rv-title rv-title-s"
      >
        {{ t('dashboard.config.form.staff.title') }}
      </h2>
      <p class="rv-text rv-text-s">
        {{ t('dashboard.config.form.staff.text') }}
      </p>
      <div
        class="rv-table-wrap"
        role="region"
        :aria-label="t('dashboard.config.form.staff.tableLabel')"
        tabindex="0"
      >
        <table class="rv-table">
          <thead>
            <tr>
              <th scope="col">
                {{ t('dashboard.config.form.staff.entry') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.staff.roles') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.staff.preset') }}
              </th>
              <th scope="col">
                {{ t('dashboard.config.form.staff.grants') }}
              </th>
              <th scope="col">
                <span class="rv-sr">{{ t('dashboard.config.form.staff.editing') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="e in entries"
              :key="e.name"
            >
              <th scope="row">
                {{ e.name }}
              </th>
              <td>{{ e.roles.map(roleLabel).join(', ') || t('dashboard.config.form.staff.none') }}</td>
              <td>{{ presetName(e.preset) }}</td>
              <td>{{ extraGrants(e) }}</td>
              <td>
                <strong v-if="editing === e.name">{{ t('dashboard.config.form.staff.editing') }}</strong>
                <button
                  v-else
                  type="button"
                  class="rv-btn rv-btn-ghost rv-btn-s"
                  @click="edit(e.name)"
                >
                  {{ t('dashboard.config.form.staff.edit', { name: e.name }) }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="rv-cfg-field">
        <label for="cfg-staff-new">{{ t('dashboard.config.form.staff.addName') }}</label>
        <span
          id="cfg-staff-new-help"
          class="rv-cfg-help"
        >{{ t('dashboard.config.form.staff.addHelp') }}</span>
        <div class="rv-cfg-field-row">
          <input
            id="cfg-staff-new"
            v-model="newName"
            class="rv-input rv-input-mono"
            autocomplete="off"
            spellcheck="false"
            :aria-describedby="nameProblem ? 'cfg-staff-new-help cfg-staff-new-problem' : 'cfg-staff-new-help'"
            :aria-invalid="nameProblem ? 'true' : undefined"
            @keydown.enter.prevent="addEntry"
          >
          <button
            type="button"
            class="rv-btn rv-btn-ghost rv-btn-s"
            @click="addEntry"
          >
            {{ t('dashboard.config.form.staff.addGo') }}
          </button>
        </div>
        <p
          id="cfg-staff-new-problem"
          class="rv-dash-notice"
          role="alert"
        >
          {{ nameProblem }}
        </p>
      </div>
    </section>

    <section
      v-if="entry"
      class="rv-card rv-tone-card rv-cfg-section"
      aria-labelledby="cfg-entry"
    >
      <span class="rv-tag">{{ t('dashboard.config.form.staff.entryTag') }}</span>
      <h2
        id="cfg-entry"
        class="rv-title rv-title-s"
        tabindex="-1"
      >
        {{ entry.name }}
      </h2>
      <p
        class="rv-dash-notice"
        role="alert"
      >
        {{ failed }}
      </p>
      <div
        v-if="entryIssues.length"
        class="rv-cfg-problem"
      >
        <p
          v-for="issue in entryIssues"
          :key="issue.message"
          class="rv-text rv-text-s"
        >
          <strong>{{ t('dashboard.config.form.channels.problemLabel') }}</strong> {{ issue.message }}
        </p>
      </div>

      <div class="rv-cfg-field">
        <div class="rv-cfg-field-head">
          <span id="cfg-entry-roles">{{ t('dashboard.config.form.staff.roles') }}</span>
          <code class="rv-code-inline">staff.roles.{{ entry.name }}.roles</code>
        </div>
        <span
          id="cfg-entry-roles-help"
          class="rv-cfg-help"
        >{{ t('dashboard.config.form.staff.rolesHelp') }}</span>
        <p
          v-if="!entry.roles.length"
          class="rv-text rv-text-s"
        >
          {{ t('dashboard.config.form.staff.none') }}
        </p>
        <ul
          v-else
          id="cfg-entry-chips"
          class="rv-cfg-chips"
          role="list"
          aria-labelledby="cfg-entry-roles"
        >
          <li
            v-for="role in entry.roles"
            :key="role"
            class="rv-chip rv-cfg-chip"
          >
            {{ roleLabel(role) }}
            <button
              type="button"
              class="rv-cfg-chip-remove"
              :aria-label="t('dashboard.config.form.staff.removeRole', { role: roleLabel(role) })"
              @click="removeRole(role)"
            >
              <span aria-hidden="true">×</span>
            </button>
          </li>
        </ul>
        <label
          class="rv-sr"
          for="cfg-entry-add"
        >{{ t('dashboard.config.form.staff.pickRole') }}</label>
        <div class="rv-cfg-field-row">
          <select
            id="cfg-entry-add"
            v-model="picked"
            class="rv-input"
            aria-describedby="cfg-entry-roles-help"
          >
            <option value="">
              {{ t('dashboard.config.form.staff.pickRole') }}
            </option>
            <option
              v-for="role in addable"
              :key="role.id"
              :value="role.id"
            >
              @{{ role.name }}
            </option>
          </select>
          <button
            type="button"
            class="rv-btn rv-btn-ghost rv-btn-s"
            :aria-disabled="picked ? undefined : 'true'"
            @click="addRole"
          >
            {{ t('dashboard.config.form.staff.addRole') }}
          </button>
        </div>
        <p
          class="rv-sr"
          role="status"
        >
          {{ said }}
        </p>
      </div>

      <fieldset class="rv-cfg-field rv-cfg-fieldset">
        <legend class="rv-cfg-field-head">
          {{ t('dashboard.config.form.staff.preset') }}
          <code class="rv-code-inline">staff.roles.{{ entry.name }}.preset</code>
        </legend>
        <span class="rv-cfg-help">{{ t('dashboard.config.form.staff.presetHelp') }}</span>
        <label
          v-for="preset in [...PRESETS, null]"
          :key="preset ?? 'none'"
          class="rv-cfg-choice"
        >
          <input
            type="radio"
            name="cfg-entry-preset"
            :checked="entry.preset === preset"
            @change="setPreset(preset)"
          >
          <span class="rv-cfg-choice-text">
            <strong>{{ presetName(preset) }}</strong>
            <span class="rv-cfg-help">{{ t(`dashboard.config.form.staff.presets.${preset ?? 'none'}Sub`) }}</span>
          </span>
        </label>
      </fieldset>

      <div class="rv-cfg-field">
        <div class="rv-cfg-field-head">
          <span>{{ t('dashboard.config.form.staff.grants') }}</span>
          <code class="rv-code-inline">staff.roles.{{ entry.name }}.grants</code>
        </div>
        <span class="rv-cfg-help">{{ t('dashboard.config.form.staff.grantsHelp') }}</span>
        <div class="rv-cfg-grants">
          <fieldset
            v-for="area in GRANT_AREAS"
            :key="area.area"
            class="rv-cfg-fieldset"
          >
            <legend class="rv-cfg-legend">
              {{ t(`dashboard.config.form.staff.areas.${area.area}`) }}
            </legend>
            <label
              v-for="grant in area.grants"
              :key="grant"
              class="rv-cfg-check"
            >
              <input
                type="checkbox"
                :checked="fromPreset(grant) || entry.grants.includes(grant)"
                :disabled="fromPreset(grant)"
                @change="toggleGrant(grant, ($event.target as HTMLInputElement).checked)"
              >
              <span>{{ grantName(grant) }}<span
                v-if="fromPreset(grant)"
                class="rv-cfg-help"
              >, {{ t('dashboard.config.form.staff.fromPreset') }}</span></span>
            </label>
          </fieldset>
        </div>
      </div>

      <div class="rv-cfg-field">
        <div class="rv-cfg-field-head">
          <span id="cfg-entry-staff-l">{{ t('dashboard.config.form.staff.isStaff') }}</span>
          <code class="rv-code-inline">staff.roles.{{ entry.name }}.staff</code>
        </div>
        <span
          id="cfg-entry-staff-help"
          class="rv-cfg-help"
        >{{ t('dashboard.config.form.staff.isStaffHelp') }}</span>
        <button
          type="button"
          role="switch"
          class="rv-btn rv-btn-ghost rv-btn-s rv-cfg-switch"
          aria-labelledby="cfg-entry-staff-l"
          aria-describedby="cfg-entry-staff-help"
          :aria-checked="countsAsStaff(entry) ? 'true' : 'false'"
          @click="toggleStaff"
        >
          {{ t(countsAsStaff(entry) ? 'dashboard.config.form.staff.on' : 'dashboard.config.form.staff.off') }}
        </button>
      </div>
      <p class="rv-cfg-help">
        {{ t('dashboard.config.form.staff.removeNote') }}
      </p>
    </section>
  </div>
</template>
