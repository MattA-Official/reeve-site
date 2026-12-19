<script setup lang="ts">
// Citation docs header (Bento-Citation-DocsHome and -DocsPage boards): logo with the Docs badge, the docs
// search, and links back to the website. The search filters the docs home as you type; on any other docs page
// pressing Enter opens the docs home with the results. Without script the form does the same by GET.
const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { action } = useSiteLinks()

const query = useState('docs-query', () => '')
const searchId = useId()
const onHome = computed(() => route.path === localePath('/docs'))

function submit() {
  if (onHome.value) return
  return navigateTo({ path: localePath('/docs'), query: query.value.trim() ? { q: query.value.trim() } : {} })
}
</script>

<template>
  <header class="rv-docs-header">
    <div class="rv-docs-header-in">
      <NuxtLink
        class="rv-brand"
        :to="localePath('/docs')"
      >
        <svg
          class="rv-mark"
          viewBox="0 0 48 48"
          width="28"
          height="28"
          aria-hidden="true"
        >
          <path
            d="M18 9 H11 V39 H18 M30 9 H37 V39 H30"
            stroke="currentColor"
            stroke-width="4"
            fill="none"
          />
          <circle
            cx="24"
            cy="24"
            r="3.5"
            fill="currentColor"
          />
        </svg>
        <span
          class="rv-wordmark rv-wordmark-s"
          aria-hidden="true"
        >{{ t('logo.wordmark') }}</span>
        <span class="rv-sr">{{ t('docs.logoLabel') }}</span>
        <span
          class="rv-badge"
          aria-hidden="true"
        >{{ t('docs.badge') }}</span>
      </NuxtLink>
      <form
        role="search"
        class="rv-search"
        :action="localePath('/docs')"
        method="get"
        @submit.prevent="submit"
      >
        <label
          class="rv-sr"
          :for="searchId"
        >{{ t('docs.searchLabel') }}</label>
        <input
          :id="searchId"
          v-model="query"
          type="search"
          name="q"
          autocomplete="off"
          :placeholder="t('docs.searchPlaceholder')"
        >
      </form>
      <nav
        class="rv-docs-header-links"
        :aria-label="t('docs.siteNav')"
      >
        <NuxtLink :to="localePath('/')">
          {{ t('docs.website') }}
        </NuxtLink>
        <NuxtLink
          v-if="action"
          class="rv-btn rv-btn-primary rv-btn-s"
          :to="localePath(action.to)"
        >
          {{ t(action.label) }}
        </NuxtLink>
      </nav>
    </div>
  </header>
</template>
