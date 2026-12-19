<!-- Boards: Site-Citation-Dashboard-Live and -Live-Phone, Data tab (hosted build plan D4) -->
<script setup lang="ts">
// A server's exports, how long its message log keeps messages, and removing Reeve. Owner or Administrator,
// which the routes enforce.
import type { OwnerData } from '~~/server/utils/owner-data'

type Wire<T> = T extends Date ? string : T extends object ? { [K in keyof T]: Wire<T[K]> } : T

const { t } = useI18n()
const localePath = useLocalePath()
const { isBuilt } = useSiteLinks()
const { selectedId, selected, statusOf, announcement, tabLink } = useDashboard()

const data = ref<Wire<OwnerData> | null>(null)
const failed = ref<number | null>(null)
const exportNotice = ref('')
const removalOpen = ref(false)
const removalNotice = ref('')
const busy = ref(false)
const removedHeading = ref<HTMLElement | null>(null)
const exportLine = ref<HTMLElement | null>(null)
const howButton = ref<HTMLButtonElement | null>(null)

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const day = (value: string | Date) => dateFormat.format(new Date(value))

async function load(id: string) {
  data.value = await $fetch<Wire<OwnerData>>(`/api/servers/${id}/data`)
}

watch(selectedId, async (id) => {
  data.value = null
  failed.value = null
  exportNotice.value = ''
  removalNotice.value = ''
  removalOpen.value = false
  if (!id) return
  const server = selected.value?.name ?? ''
  announcement.value = t('dashboard.state.loadingServer', { server })
  try {
    await load(id)
    announcement.value = t('dashboard.state.loaded', { server })
  }
  catch (error) {
    failed.value = statusOf(error) ?? 500
    announcement.value = ''
  }
}, { immediate: true })

const server = computed(() => selected.value?.name ?? '')
// The newest export, if one is still worth showing.
const latest = computed(() => data.value?.exports[0] ?? null)
const exportOpen = computed(() => latest.value?.state === 'queued' || latest.value?.state === 'running')
// The newest export's file, while it can still be downloaded.
const downloadHref = computed(() => {
  const row = latest.value
  if (row?.state !== 'ready' || !row.expiresAt || new Date(row.expiresAt).getTime() <= Date.now()) return null
  return `/api/servers/${selectedId.value}/exports/${row.id}`
})
const exportsClosed = computed(() => Boolean(data.value?.removal && new Date(data.value.removal.exportsUntil).getTime() <= Date.now()))
const latestLine = computed(() => {
  const row = latest.value
  if (!row) return ''
  const asked = day(row.requestedAt)
  if (row.state === 'ready' && row.expiresAt) return t('dashboard.data.export.ready', { asked, until: day(row.expiresAt) })
  return t(`dashboard.data.export.${row.state}`, { asked })
})

async function requestExport() {
  const id = selectedId.value
  if (!id || busy.value) return
  busy.value = true
  exportNotice.value = t('dashboard.data.export.requesting')
  try {
    await $fetch(`/api/servers/${id}/exports`, { method: 'POST' })
    exportNotice.value = t('dashboard.data.export.requested')
    await load(id).catch(() => undefined)
    // The button goes once an export is open, so focus moves to the line that says where it is.
    await nextTick()
    exportLine.value?.focus()
  }
  catch (error) {
    const reason = (error as { data?: { error?: string } } | null)?.data?.error
    exportNotice.value = statusOf(error) === 409 && reason ? t(`dashboard.data.export.refused.${reason}`) : t('dashboard.state.error')
  }
  finally {
    busy.value = false
  }
}

async function remove() {
  const id = selectedId.value
  if (!id || busy.value) return
  busy.value = true
  removalNotice.value = t('dashboard.data.remove.removing')
  try {
    await $fetch(`/api/servers/${id}/removal`, { method: 'POST' })
  }
  catch (error) {
    const body = (error as { data?: { error?: string, until?: string } } | null)?.data
    if (statusOf(error) === 409 && body?.error === 'paid_time_left' && body.until) removalNotice.value = t('dashboard.data.remove.refused.paid_time_left', { date: day(body.until) })
    else if (statusOf(error) === 503) removalNotice.value = t('dashboard.data.remove.unavailable')
    else if (statusOf(error) === 409 && body?.error) removalNotice.value = t(`dashboard.data.remove.refused.${body.error}`)
    else removalNotice.value = t('dashboard.state.error')
    busy.value = false
    return
  }
  // Removal has started. The card with this button gives way to the "removal started" card, so focus
  // moves to its heading.
  try {
    await load(id)
    removalOpen.value = false
    await nextTick()
    removedHeading.value?.focus()
  }
  catch {
    removalNotice.value = t('dashboard.data.remove.reloadFailed')
  }
  finally {
    busy.value = false
  }
}

function keep() {
  if (busy.value) return
  removalOpen.value = false
  howButton.value?.focus()
}
</script>

<template>
  <DashboardShell :title="t('dashboard.tabs.data')">
    <p
      v-if="failed"
      class="rv-intro"
      role="alert"
    >
      {{ t(failed === 403 ? 'dashboard.data.notAdmin' : 'dashboard.state.error') }}
    </p>
    <p
      v-else-if="!data"
      class="rv-intro"
    >
      {{ t('dashboard.state.loading') }}
    </p>
    <div
      v-else
      class="rv-grid"
    >
      <div
        v-if="data.removal"
        class="rv-card rv-tone-ink rv-span-6"
      >
        <span class="rv-tag">{{ t('dashboard.data.removing.label') }}</span>
        <h2
          ref="removedHeading"
          class="rv-title"
          tabindex="-1"
        >
          {{ t('dashboard.data.removing.title', { server, date: day(data.removal.deletesOn) }) }}
        </h2>
        <p class="rv-text">
          {{ t(exportsClosed ? 'dashboard.data.removing.closed' : 'dashboard.data.removing.text', { date: day(data.removal.exportsUntil) }) }}
        </p>
      </div>

      <div class="rv-card rv-tone-tint rv-span-3">
        <span class="rv-tag">{{ t('dashboard.data.export.label') }}</span>
        <h2 class="rv-title">
          {{ t('dashboard.data.export.title', { server }) }}
        </h2>
        <p class="rv-text rv-text-s">
          {{ t('dashboard.data.export.text') }}
        </p>
        <p
          v-if="latest"
          ref="exportLine"
          class="rv-text rv-text-s"
          tabindex="-1"
        >
          {{ latestLine }}
        </p>
        <a
          v-if="downloadHref"
          class="rv-btn rv-btn-ghost rv-dash-start"
          :href="downloadHref"
          download
        >
          {{ t('dashboard.data.export.download') }}
        </a>
        <button
          v-if="!exportOpen && !exportsClosed"
          type="button"
          class="rv-btn rv-btn-primary rv-dash-start"
          :aria-disabled="busy ? 'true' : undefined"
          @click="requestExport"
        >
          {{ t('dashboard.data.export.action') }}
        </button>
        <p
          class="rv-dash-notice"
          role="status"
        >
          {{ exportNotice }}
        </p>
      </div>

      <div class="rv-card rv-tone-card rv-span-3">
        <span class="rv-tag">{{ t('dashboard.data.retention.label') }}</span>
        <h2 class="rv-title">
          {{ t('dashboard.data.retention.title') }}
        </h2>
        <i18n-t
          keypath="dashboard.data.retention.text"
          tag="p"
          class="rv-text rv-text-s"
          scope="global"
        >
          <template #days>
            {{ t(data.messageStoreDays === 1 ? 'dashboard.data.retention.days.one' : 'dashboard.data.retention.days.other', { count: data.messageStoreDays }) }}
          </template>
          <template #configuration>
            <NuxtLink :to="localePath(tabLink('/dashboard/configuration'))">
              {{ t('dashboard.tabs.config') }}
            </NuxtLink>
          </template>
          <template #command>
            <code class="rv-code-inline">/config set</code>
          </template>
        </i18n-t>
        <NuxtLink
          v-if="isBuilt('/privacy')"
          class="rv-dash-all"
          :to="localePath('/privacy')"
        >
          {{ t('dashboard.data.retention.link') }}
        </NuxtLink>
      </div>

      <div
        v-if="!data.removal"
        class="rv-card rv-tone-special rv-span-6"
      >
        <span class="rv-tag">{{ t('dashboard.data.remove.label') }}</span>
        <h2 class="rv-title">
          {{ t('dashboard.data.remove.title', { server }) }}
        </h2>
        <button
          ref="howButton"
          type="button"
          class="rv-dash-textbtn"
          :aria-expanded="removalOpen ? 'true' : 'false'"
          aria-controls="removal-panel"
          @click="removalOpen = !removalOpen"
        >
          {{ t('dashboard.data.remove.how') }}
        </button>
        <div
          id="removal-panel"
          class="rv-dash-removal"
          :hidden="!removalOpen"
        >
          <p class="rv-text rv-text-s">
            {{ t('dashboard.data.remove.text') }}
          </p>
          <div class="rv-dash-actions">
            <button
              type="button"
              class="rv-btn rv-btn-ghost"
              :aria-disabled="busy ? 'true' : undefined"
              @click="keep"
            >
              {{ t('dashboard.data.remove.keep') }}
            </button>
            <button
              type="button"
              class="rv-btn rv-btn-ghost rv-dash-strong"
              :aria-disabled="busy ? 'true' : undefined"
              @click="remove"
            >
              {{ t('dashboard.data.remove.action') }}
            </button>
          </div>
        </div>
        <p
          class="rv-dash-notice"
          role="alert"
        >
          {{ removalNotice }}
        </p>
      </div>
    </div>
  </DashboardShell>
</template>
