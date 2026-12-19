<!-- Board: Site-Citation-Dashboard-Config, Setup with "create channels" open. Reeve makes the missing
channels in Discord (owner's choice, 15 December), then fills them in here for the admin to review and
save. -->
<script setup lang="ts">
import { countsAsStaff, idRaw, staffEntries, type ChannelField } from '../../utils/config-form'
import { useConfigDraft } from '../../composables/useConfigDraft'

const props = defineProps<{ fields: ChannelField[], guild: string, server: string }>()
const emit = defineEmits<{ done: [] }>()
const { t } = useI18n()
const draft = useConfigDraft()

const names = reactive<Record<string, string>>(Object.fromEntries(props.fields.map(f => [f.key, f.suggested])))
const results = ref<string[]>([])
const working = ref('')

const entries = computed(() => staffEntries(draft.main.value))
// Who may see a staff-only channel: every role in an entry that counts as staff. An admin-only one: the
// entries with the Admin preset or the config grant.
const staffRoles = computed(() => [...new Set(entries.value.filter(countsAsStaff).flatMap(e => e.roles))])
const adminRoles = computed(() => [...new Set(entries.value.filter(e => e.preset === 'admin' || e.grants.includes('config')).flatMap(e => e.roles))])
const needsStaff = computed(() => props.fields.some(f => f.audience !== 'everyone') && staffRoles.value.length === 0)

const kindText = (field: ChannelField) => field.kind === 'forum'
  ? t('dashboard.config.form.create.forumKind', { tags: (field.tags ?? []).join(', ') })
  : t('dashboard.config.form.create.textKind')

// The panel opens above the button that opened it, so focus moves to its heading. It stays open, with
// its results, until it's closed, even once nothing is left to create.
onMounted(() => document.getElementById('cfg-create')?.focus())

async function create() {
  if (working.value || needsStaff.value) return
  results.value = []
  for (const field of props.fields) {
    const name = (names[field.key] ?? '').trim() || field.suggested
    working.value = t('dashboard.config.form.create.working', { name })
    // Made by an earlier run whose IDs weren't saved: use it rather than make a second one.
    const kinds = field.kind === 'forum' ? ['forum'] : ['text', 'announcement']
    const existing = draft.directory.value?.channels.find(c => c.name === name && kinds.includes(c.kind))
    if (existing) {
      await draft.setValue(['channels', field.key], idRaw(existing.id))
      results.value.push(t('dashboard.config.form.create.reused', { name }))
      continue
    }
    const staffOnly = field.audience === 'staff' ? staffRoles.value : field.audience === 'admins' ? adminRoles.value : []
    try {
      const answer = await $fetch<{ created: true, channel: { id: string, name: string } } | { created: false, reason: 'limit', limit: number } | { created: false, reason: string, missing?: string[] }>(
        `/api/servers/${props.guild}/config/channel`,
        { method: 'POST', body: { kind: field.kind, name, staffOnly, tags: field.tags ?? [] } },
      )
      if (answer.created) {
        // Known from now on, so its picker and the name beside its ID show it before the list reloads.
        draft.directory.value?.channels.push({ id: answer.channel.id, name: answer.channel.name, kind: field.kind, parent: null, position: 0 })
        await draft.setValue(['channels', field.key], idRaw(answer.channel.id))
        results.value.push(t('dashboard.config.form.create.made', { name: answer.channel.name }))
      }
      else if ('limit' in answer) {
        results.value.push(t('dashboard.config.form.create.limit', { name, limit: answer.limit }))
        break
      }
      else if (answer.reason === 'missing_permissions') {
        results.value.push(t('dashboard.config.form.create.missingPermissions', { name, permissions: (answer.missing ?? []).join(', ') }))
        break
      }
      else {
        results.value.push(t('dashboard.config.form.create.refused', { name }))
      }
    }
    catch {
      results.value.push(t('dashboard.config.form.create.failed', { name }))
    }
  }
  working.value = ''
  await draft.loadDirectory(props.guild)
}
</script>

<template>
  <section
    class="rv-card rv-tone-tint rv-cfg-section"
    aria-labelledby="cfg-create"
  >
    <span class="rv-tag">{{ t('dashboard.config.form.create.tag') }}</span>
    <h2
      id="cfg-create"
      class="rv-title rv-title-s"
      tabindex="-1"
    >
      {{ t(`dashboard.config.form.create.title.${fields.length === 1 ? 'one' : 'other'}`, { count: fields.length, server }) }}
    </h2>
    <p class="rv-text rv-text-s">
      {{ t('dashboard.config.form.create.text') }}
    </p>
    <div
      class="rv-table-wrap"
      role="region"
      :aria-label="t('dashboard.config.form.create.tableLabel')"
      tabindex="0"
    >
      <table class="rv-table">
        <thead>
          <tr>
            <th scope="col">
              {{ t('dashboard.config.form.create.setting') }}
            </th>
            <th scope="col">
              {{ t('dashboard.config.form.create.name') }}
            </th>
            <th scope="col">
              {{ t('dashboard.config.form.create.type') }}
            </th>
            <th scope="col">
              {{ t('dashboard.config.form.create.who') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="field in fields"
            :key="field.key"
          >
            <th scope="row">
              {{ t(`dashboard.config.form.channels.fields.${field.key}.label`) }}
            </th>
            <td>
              <input
                v-model="names[field.key]"
                class="rv-input rv-input-mono"
                maxlength="100"
                autocomplete="off"
                spellcheck="false"
                :aria-label="t('dashboard.config.form.create.nameFor', { setting: t(`dashboard.config.form.channels.fields.${field.key}.label`) })"
              >
            </td>
            <td>{{ kindText(field) }}</td>
            <td>{{ t(`dashboard.config.form.create.${field.audience}`) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="rv-text rv-text-s">
      {{ t(needsStaff ? 'dashboard.config.form.create.noStaff' : 'dashboard.config.form.create.needs') }}
    </p>
    <div
      role="status"
      class="rv-cfg-results"
    >
      <p
        v-if="working"
        class="rv-text rv-text-s"
      >
        {{ working }}
      </p>
      <ul
        v-if="results.length"
        class="rv-list rv-list-s"
      >
        <li
          v-for="line in results"
          :key="line"
        >
          {{ line }}
        </li>
      </ul>
    </div>
    <div class="rv-cfg-actions">
      <button
        type="button"
        class="rv-btn rv-btn-primary rv-btn-s"
        :aria-disabled="working || needsStaff ? 'true' : undefined"
        @click="create"
      >
        {{ t(`dashboard.config.form.create.go.${fields.length === 1 ? 'one' : 'other'}`, { count: fields.length }) }}
      </button>
      <button
        type="button"
        class="rv-btn rv-btn-ghost rv-btn-s"
        @click="emit('done')"
      >
        {{ t('dashboard.config.form.create.cancel') }}
      </button>
    </div>
  </section>
</template>
