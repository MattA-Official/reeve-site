<!-- Boards: Site-Citation-Dashboard-Live and -Live-Phone (the head, server switcher and section nav). -->
<script setup lang="ts">
// Every dashboard tab sits in this: the heading, the server switcher, who is signed in, and the tabs that
// exist so far. It shows the signed-out, empty and closed states itself, so a tab only renders once a
// server is chosen. The Your account page (`account`) is about the person, not a server: it has no switcher
// or tabs, opens with or without servers, and stays open once its account is deleted (`ended`).
const props = defineProps<{ title: string, account?: boolean, ended?: boolean }>()

const { t, n } = useI18n()
const route = useRoute()
const localePath = useLocalePath()
const { state, user, servers, selectedId, selected, load, choose, tabLink, announcement } = useDashboard()

// Only tabs that are built.
const tabs = [
  { key: 'overview', path: '/dashboard' },
  { key: 'billing', path: '/dashboard/billing' },
  { key: 'config', path: '/dashboard/configuration' },
  { key: 'screening', path: '/dashboard/screening' },
  { key: 'data', path: '/dashboard/data' },
  { key: 'status', path: '/dashboard/status' },
] as const

const menuOpen = ref(false)
const switcher = ref<HTMLElement | null>(null)
const menuButton = ref<HTMLButtonElement | null>(null)

function closeMenu(returnFocus = false) {
  menuOpen.value = false
  if (returnFocus) menuButton.value?.focus()
}
async function pick(id: string) {
  await choose(id)
  closeMenu(true)
}
function onFocusOut(event: FocusEvent) {
  if (menuOpen.value && switcher.value && !switcher.value.contains(event.relatedTarget as Node | null)) closeMenu()
}
// Loading and sign-out remove the button that was pressed, so focus goes to the page's main region
// rather than being lost.
async function focusMain() {
  await nextTick()
  document.getElementById('content')?.focus()
}
async function retry() {
  await load()
  await focusMain()
}
function onDocumentClick(event: MouseEvent) {
  if (menuOpen.value && switcher.value && !switcher.value.contains(event.target as Node)) closeMenu()
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  if (state.value === 'loading') load()
})
onBeforeUnmount(() => document.removeEventListener('click', onDocumentClick))

const expired = computed(() => route.query.signIn === 'expired')
const signInHref = computed(() => `/api/auth/discord?returnTo=${encodeURIComponent(route.fullPath.replace(/[?&]signIn=expired/, ''))}`)

const planName = (key: string | null) => (key ? t(`dashboard.plans.${key}`) : '')
const itemLine = (server: { plan: string | null, approximateMemberCount: number | null }) => {
  if (server.approximateMemberCount === null) return server.plan ? planName(server.plan) : ''
  const members = n(server.approximateMemberCount)
  return server.plan
    ? t('dashboard.switcher.item', { plan: planName(server.plan), members })
    : t('dashboard.switcher.itemNoPlan', { members })
}

async function signOut() {
  await $fetch('/api/auth/sign-out', { method: 'POST' }).catch(() => null)
  user.value = null
  servers.value = []
  await load()
  await focusMain()
}

useSeoMeta({ title: () => props.title, description: () => t('dashboard.description'), robots: 'noindex' })
</script>

<template>
  <main
    id="content"
    tabindex="-1"
    class="rv-main rv-dash"
  >
    <div class="rv-dash-head">
      <span class="rv-kicker">{{ t('dashboard.kicker') }}</span>
      <div class="rv-dash-title">
        <h1 class="rv-h1 rv-dash-h1">
          {{ title }}
        </h1>
        <div
          v-if="state === 'ready' && !account"
          ref="switcher"
          class="rv-switcher"
          @keydown.esc="closeMenu(true)"
          @focusout="onFocusOut"
        >
          <button
            ref="menuButton"
            type="button"
            class="rv-switcher-btn"
            :aria-expanded="menuOpen ? 'true' : 'false'"
            aria-controls="dash-servers"
            @click="menuOpen = !menuOpen"
          >
            <span class="rv-switcher-label">{{ t('dashboard.switcher.label') }}</span>
            <span>{{ selected?.name }}</span>
          </button>
          <div
            id="dash-servers"
            class="rv-switcher-menu"
            role="group"
            :aria-label="t('dashboard.switcher.menu')"
            :hidden="!menuOpen"
          >
            <span class="rv-switcher-head">{{ t('dashboard.switcher.head') }}</span>
            <button
              v-for="server in servers"
              :key="server.id"
              type="button"
              class="rv-switcher-item"
              :aria-pressed="server.id === selectedId ? 'true' : 'false'"
              @click="pick(server.id)"
            >
              <b>{{ server.name }}</b>
              <span v-if="itemLine(server)">{{ itemLine(server) }}</span>
            </button>
            <div class="rv-switcher-sep" />
            <NuxtLink
              class="rv-switcher-add"
              :to="localePath('/dashboard/add')"
            >
              {{ t('dashboard.switcher.add') }}
            </NuxtLink>
          </div>
        </div>
      </div>
      <p
        v-if="user"
        class="rv-dash-who"
      >
        <span>{{ t('dashboard.signedInAs', { name: user.name }) }}</span>
        <NuxtLink
          v-if="!account"
          :to="localePath('/dashboard/account')"
        >
          {{ t('dashboard.account.link') }}
        </NuxtLink>
        <NuxtLink
          v-else
          :to="localePath('/dashboard')"
        >
          {{ t('dashboard.account.back') }}
        </NuxtLink>
        <button
          type="button"
          class="rv-textbtn"
          @click="signOut"
        >
          {{ t('dashboard.signOut') }}
        </button>
      </p>
    </div>

    <p
      class="rv-sr"
      role="status"
    >
      {{ state === 'loading' ? t('dashboard.state.loading') : announcement }}
    </p>

    <div :class="state === 'ready' && !account ? 'rv-dash-layout' : undefined">
      <nav
        v-if="state === 'ready' && !account"
        class="rv-dash-tabs"
        :aria-label="t('dashboard.tabs.label')"
      >
        <NuxtLink
          v-for="tab in tabs"
          :key="tab.key"
          :to="tabLink(localePath(tab.path))"
          :aria-current="route.path === localePath(tab.path) ? 'page' : undefined"
        >
          {{ t(`dashboard.tabs.${tab.key}`) }}
        </NuxtLink>
      </nav>

      <div class="rv-dash-body">
        <slot
          v-if="account && (ended || state === 'ready' || state === 'noServers')"
        />
        <p
          v-else-if="state === 'loading'"
          class="rv-intro"
        >
          {{ t('dashboard.state.loading') }}
        </p>
        <div
          v-else-if="state === 'off'"
          class="rv-card rv-tone-card rv-dash-state"
        >
          <h2 class="rv-title">
            {{ t('dashboard.state.off.title') }}
          </h2>
          <p class="rv-text">
            {{ t('dashboard.state.off.text') }}
          </p>
        </div>
        <div
          v-else-if="state === 'signedOut'"
          class="rv-card rv-tone-card rv-dash-state"
        >
          <p
            v-if="expired"
            class="rv-text"
            role="alert"
          >
            {{ t('dashboard.state.expired') }}
          </p>
          <h2 class="rv-title">
            {{ t('dashboard.state.signedOut.title') }}
          </h2>
          <p class="rv-text">
            {{ t('dashboard.state.signedOut.text') }}
          </p>
          <a
            class="rv-btn rv-btn-primary"
            :href="signInHref"
          >{{ t('dashboard.state.signedOut.action') }}</a>
        </div>
        <div
          v-else-if="state === 'noServers'"
          class="rv-card rv-tone-card rv-dash-state"
        >
          <h2 class="rv-title">
            {{ t('dashboard.state.noServers.title') }}
          </h2>
          <p class="rv-text">
            {{ t('dashboard.state.noServers.text') }}
          </p>
          <NuxtLink
            class="rv-btn rv-btn-primary"
            :to="localePath('/dashboard/add')"
          >
            {{ t('dashboard.state.noServers.action') }}
          </NuxtLink>
        </div>
        <div
          v-else-if="state === 'error'"
          class="rv-card rv-tone-card rv-dash-state"
        >
          <p
            class="rv-text"
            role="alert"
          >
            {{ t('dashboard.state.error') }}
          </p>
          <button
            type="button"
            class="rv-btn rv-btn-ghost"
            @click="retry"
          >
            {{ t('dashboard.state.retry') }}
          </button>
        </div>
        <slot
          v-else-if="selected"
          :server="selected"
        />
      </div>
    </div>
  </main>
</template>
