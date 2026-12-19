<!-- Boards: Bento-Citation-DocsHome and Bento-Citation-DocsHome-Phone -->
<script setup lang="ts">
// Docs home: a tile for each section with pages. Opening a tile shows its pages in a panel under the tile's row.
// Typing in the header search swaps the tiles for matching pages. Every panel is in the page, hidden until
// opened, so the prerender (and anyone reading the HTML) finds every docs page from here.
definePageMeta({ layout: 'docs' })

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { pages, bySection } = await useDocsPages()

useSeoMeta({
  title: () => t('docs.seoTitle'),
  description: () => t('docs.seoDescription'),
})

const present = (key: DocsSectionKey) => (bySection.value.get(key)?.length ?? 0) > 0
const sections = computed(() => docsSections.filter(section => present(section.key)))
const number = (key: DocsSectionKey) => sections.value.findIndex(section => section.key === key) + 1
const rows = computed(() => docsRows
  .map(row => row.filter(present).flatMap(key => docsSections.filter(section => section.key === key)))
  .filter(row => row.length > 0))
const groups = computed(() => docsGroups
  .map(group => ({ ...group, sections: group.sections.filter(present) }))
  .filter(group => group.sections.length > 0))

const startPage = computed(() => bySection.value.get('start')?.[0])
const reportsPage = computed(() => bySection.value.get('reports')?.[0])

const open = ref<DocsSectionKey | null>(null)
const panelId = (key: DocsSectionKey) => `docs-panel-${key}`
function toggle(key: DocsSectionKey) {
  open.value = open.value === key ? null : key
}
function close(key: DocsSectionKey) {
  open.value = null
  document.getElementById(`docs-tile-${key}`)?.focus()
}

// /docs#reports opens that section: the docs pages' sidebar links here.
function openFromHash() {
  const key = route.hash.slice(1) as DocsSectionKey
  if (present(key)) open.value = key
}

const query = useState('docs-query', () => '')
onMounted(() => {
  if (typeof route.query.q === 'string') query.value = route.query.q
  openFromHash()
})
watch(() => route.hash, openFromHash)

const needle = computed(() => query.value.trim().toLowerCase())
const results = computed(() => {
  if (!needle.value) return []
  const words = needle.value.split(/\s+/)
  return pages.value.filter((page) => {
    const text = `${page.title} ${page.description} ${t(`docs.sections.${page.section}.title`)}`.toLowerCase()
    return words.every(word => text.includes(word))
  })
})
const searching = computed(() => needle.value.length > 0)
const resultLine = computed(() => {
  const n = results.value.length
  const key = n === 0 ? 'docs.resultsNone' : n === 1 ? 'docs.resultsOne' : 'docs.results'
  return t(key, { n, query: query.value.trim() })
})

function pageCount(key: DocsSectionKey) {
  const n = bySection.value.get(key)?.length ?? 0
  return n === 1 ? t('docs.pageCountOne') : t('docs.pageCount', { n })
}

function clearSearch() {
  query.value = ''
  document.querySelector<HTMLInputElement>('.rv-search input')?.focus()
}
</script>

<template>
  <div class="rv-docs">
    <nav
      class="rv-docnav rv-docs-side"
      :aria-label="t('docs.sectionsNav')"
    >
      <div
        v-for="group in groups"
        :key="group.key"
        class="rv-docs-side-group"
      >
        <span class="rv-docnav-group">{{ t(`docs.groups.${group.key}`) }}</span>
        <button
          v-for="key in group.sections"
          :key="key"
          type="button"
          class="rv-docs-side-item"
          :aria-expanded="open === key"
          :aria-controls="panelId(key)"
          @click="toggle(key)"
        >
          {{ t(`docs.sections.${key}.title`) }}
        </button>
      </div>
    </nav>

    <main
      id="content"
      tabindex="-1"
      class="rv-docs-main"
    >
      <div class="rv-docs-hero">
        <span class="rv-kicker">{{ t('docs.kicker') }}</span>
        <h1 class="rv-docs-h1">
          {{ t('docs.heading') }}
        </h1>
        <p class="rv-docs-lead">
          {{ t('docs.lead') }}
        </p>
      </div>

      <div
        class="rv-docs-status"
        role="status"
      >
        <template v-if="searching">
          {{ resultLine }}
        </template>
      </div>

      <div
        v-if="searching"
        class="rv-docs-results"
      >
        <button
          type="button"
          class="rv-btn rv-btn-ghost rv-btn-xs rv-docs-clear"
          @click="clearSearch"
        >
          {{ t('docs.clearSearch') }}
        </button>
        <ul>
          <li
            v-for="page in results"
            :key="page.path"
          >
            <NuxtLink
              class="rv-docs-result"
              :to="localePath(page.path)"
            >
              <span class="rv-docs-result-section">{{ t(`docs.sections.${page.section}.title`) }}</span>
              <span class="rv-docs-result-title">{{ page.title }}</span>
              <span class="rv-docs-result-desc">{{ page.description }}</span>
            </NuxtLink>
          </li>
        </ul>
      </div>

      <div
        v-show="!searching"
        class="rv-docs-rows"
      >
        <div
          v-for="(row, index) in rows"
          :key="index"
          class="rv-docs-row"
        >
          <div class="rv-docs-tiles">
            <button
              v-for="section in row"
              :id="`docs-tile-${section.key}`"
              :key="section.key"
              type="button"
              class="rv-docs-tile rv-card"
              :class="[`rv-tone-${section.tone}`, { 'rv-docs-tile-wide': section.span === 2 }]"
              :aria-expanded="open === section.key"
              :aria-controls="panelId(section.key)"
              @click="toggle(section.key)"
            >
              <span class="rv-docs-tile-top">
                <span
                  class="rv-docs-tile-n"
                  aria-hidden="true"
                >[{{ number(section.key) }}]</span>
                <span
                  class="rv-docs-tile-chev"
                  aria-hidden="true"
                >{{ open === section.key ? '▴' : '▾' }}</span>
              </span>
              <span class="rv-docs-tile-title">{{ t(`docs.sections.${section.key}.title`) }}</span>
              <span class="rv-docs-tile-desc">{{ t(`docs.sections.${section.key}.desc`) }}</span>
              <span class="rv-docs-tile-count">{{ pageCount(section.key) }}</span>
            </button>
          </div>
          <div
            v-for="section in row"
            :id="panelId(section.key)"
            :key="section.key"
            role="region"
            class="rv-docs-panel"
            :aria-label="t('docs.panelLabel', { section: t(`docs.sections.${section.key}.title`) })"
            :hidden="open !== section.key"
          >
            <div class="rv-docs-panel-head">
              <span class="rv-docs-panel-title">
                <span class="rv-docs-panel-kicker">{{ t('docs.panelKicker', { n: pageCount(section.key) }) }}</span>
                <span class="rv-docs-panel-name">{{ t(`docs.sections.${section.key}.title`) }}</span>
              </span>
              <button
                type="button"
                class="rv-docs-panel-close"
                :aria-label="t('docs.closePanel', { section: t(`docs.sections.${section.key}.title`) })"
                @click="close(section.key)"
              >
                ×
              </button>
            </div>
            <ul class="rv-docs-panel-pages">
              <li
                v-for="page in bySection.get(section.key)"
                :key="page.path"
              >
                <NuxtLink :to="localePath(page.path)">
                  <span class="rv-docs-panel-page-title"><span>{{ page.title }}</span><span aria-hidden="true">→</span></span>
                  <span class="rv-docs-panel-page-desc">{{ page.description }}</span>
                </NuxtLink>
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div class="rv-docs-promos">
        <div class="rv-docs-promo">
          <span class="rv-kicker">{{ t('docs.newHereKicker') }}</span>
          <span class="rv-docs-promo-title">{{ t('docs.newHereTitle') }}</span>
          <NuxtLink
            v-if="startPage"
            class="rv-docs-promo-link"
            :to="localePath(startPage.path)"
          >
            {{ t('docs.newHereLink') }}
          </NuxtLink>
        </div>
        <div
          v-if="reportsPage"
          class="rv-docs-promo"
        >
          <span class="rv-kicker">{{ t('docs.moderatorsKicker') }}</span>
          <span class="rv-docs-promo-title">{{ t('docs.moderatorsTitle') }}</span>
          <NuxtLink
            class="rv-docs-promo-link"
            :to="localePath(reportsPage.path)"
          >
            {{ t('docs.moderatorsLink') }}
          </NuxtLink>
        </div>
      </div>
    </main>
  </div>
</template>
