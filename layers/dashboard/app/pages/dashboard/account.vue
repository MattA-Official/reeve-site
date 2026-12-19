<!-- Boards: Site-Citation-Dashboard-Account and -Account-Phone (proposed 19 Dec, drawn for the Remove Reeve card's pattern) -->
<script setup lang="ts">
// The person's own account: what it holds, and deleting it with their customer at Stripe. Reeve and the
// servers' data stay. A plan they pay for that is still running must end first; the route enforces that.
const { t } = useI18n()
const localePath = useLocalePath()
const { isBuilt } = useSiteLinks()
const { state, user, servers, statusOf, announcement } = useDashboard()

interface RunningPlan { id: string, name: string, endsOn: string | null }

const running = ref<RunningPlan[] | null>(null)
const open = ref(false)
const busy = ref(false)
const notice = ref('')
const ended = ref(false)
const howButton = ref<HTMLButtonElement | null>(null)
const doneHeading = ref<HTMLElement | null>(null)

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

async function loadAccount() {
  try {
    running.value = (await $fetch<{ runningPlans: RunningPlan[] }>('/api/account')).runningPlans
  }
  catch {
    running.value = null
    notice.value = t('dashboard.state.error')
  }
}

watch(() => state.value, (now) => {
  if ((now === 'ready' || now === 'noServers') && running.value === null && !ended.value) loadAccount()
}, { immediate: true })

const blocking = computed(() => running.value?.[0] ?? null)
const blockLine = computed(() => {
  const plan = blocking.value
  if (!plan) return ''
  return plan.endsOn
    ? t('dashboard.account.delete.runningEnds', { server: plan.name, date: dateFormat.format(new Date(plan.endsOn)) })
    : t('dashboard.account.delete.running', { server: plan.name })
})

async function erase() {
  if (busy.value) return
  busy.value = true
  notice.value = t('dashboard.account.delete.busy')
  try {
    await $fetch('/api/account/erasure', { method: 'POST' })
  }
  catch (error) {
    const status = statusOf(error)
    if (status === 409) {
      notice.value = ''
      open.value = false
      await loadAccount()
    }
    else {
      notice.value = t(status === 503 ? 'dashboard.account.delete.unavailable' : 'dashboard.account.delete.failed')
    }
    busy.value = false
    return
  }
  // Signed out by the route: forget who was signed in, and move focus to the card that says so.
  ended.value = true
  user.value = null
  servers.value = []
  state.value = 'signedOut'
  notice.value = ''
  announcement.value = t('dashboard.account.deleted.title')
  busy.value = false
  await nextTick()
  doneHeading.value?.focus()
}

function keep() {
  if (busy.value) return
  open.value = false
  howButton.value?.focus()
}
</script>

<template>
  <DashboardShell
    :title="t('dashboard.account.title')"
    account
    :ended="ended"
  >
    <div
      v-if="ended"
      class="rv-grid"
    >
      <div class="rv-card rv-tone-card rv-span-3">
        <span class="rv-tag">{{ t('dashboard.account.deleted.label') }}</span>
        <h2
          ref="doneHeading"
          class="rv-title"
          tabindex="-1"
        >
          {{ t('dashboard.account.deleted.title') }}
        </h2>
        <p class="rv-text rv-text-s">
          {{ t('dashboard.account.deleted.text') }}
        </p>
        <NuxtLink
          class="rv-dash-all"
          :to="localePath('/')"
        >
          {{ t('dashboard.account.deleted.link') }}
        </NuxtLink>
      </div>
    </div>
    <div
      v-else
      class="rv-grid"
    >
      <div class="rv-card rv-tone-card rv-span-3">
        <span class="rv-tag">{{ t('dashboard.account.holds.label') }}</span>
        <h2 class="rv-title">
          {{ t('dashboard.account.holds.title') }}
        </h2>
        <p class="rv-text rv-text-s">
          {{ t('dashboard.account.holds.text') }}
        </p>
        <NuxtLink
          v-if="isBuilt('/privacy')"
          class="rv-dash-all"
          :to="localePath('/privacy')"
        >
          {{ t('dashboard.account.holds.link') }}
        </NuxtLink>
      </div>

      <div class="rv-card rv-tone-special rv-span-3">
        <span class="rv-tag">{{ t('dashboard.account.delete.label') }}</span>
        <h2 class="rv-title">
          {{ t('dashboard.account.delete.title') }}
        </h2>
        <p class="rv-text rv-text-s">
          {{ t('dashboard.account.delete.text') }}
        </p>
        <p
          v-if="blocking"
          class="rv-dash-note"
          role="status"
        >
          {{ blockLine }}
          <NuxtLink :to="localePath({ path: '/dashboard/billing', query: { server: blocking.id } })">
            {{ t('dashboard.account.delete.billing', { server: blocking.name }) }}
          </NuxtLink>
        </p>
        <template v-else-if="running">
          <button
            ref="howButton"
            type="button"
            class="rv-dash-textbtn"
            :aria-expanded="open ? 'true' : 'false'"
            aria-controls="erasure-panel"
            @click="open = !open"
          >
            {{ t('dashboard.account.delete.how') }}
          </button>
          <div
            id="erasure-panel"
            class="rv-dash-removal"
            :hidden="!open"
          >
            <p class="rv-text rv-text-s">
              {{ t('dashboard.account.delete.confirm') }}
            </p>
            <div class="rv-dash-actions">
              <button
                type="button"
                class="rv-btn rv-btn-ghost"
                :aria-disabled="busy ? 'true' : undefined"
                @click="keep"
              >
                {{ t('dashboard.account.delete.keep') }}
              </button>
              <button
                type="button"
                class="rv-btn rv-btn-ghost rv-dash-strong"
                :aria-disabled="busy ? 'true' : undefined"
                @click="erase"
              >
                {{ t('dashboard.account.delete.action') }}
              </button>
            </div>
          </div>
        </template>
        <p
          class="rv-dash-notice"
          role="alert"
        >
          {{ notice }}
        </p>
      </div>
    </div>
  </DashboardShell>
</template>
