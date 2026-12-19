<!-- Boards: Bento-Citation-DocsPage and Bento-Citation-DocsPage-Phone -->
<script setup lang="ts">
// One docs page from content/en-GB/docs: the sections sidebar with this section open, breadcrumb, title,
// reading time, key points, the body, what's on this page, and the pages either side.
definePageMeta({ layout: 'docs' })

type MinimarkNode = string | [string, Record<string, unknown>, ...MinimarkNode[]]

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()

const path = computed(() => `/docs/${([] as string[]).concat(route.params.slug ?? []).join('/')}`)
const { pages, bySection } = await useDocsPages()
const { data: doc } = await useAsyncData(`docs-${path.value}`, () =>
  queryCollection('docs_en_gb').path(path.value).first())

if (!doc.value) {
  throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })
}

useSeoMeta({
  title: () => t('docs.pageSeoTitle', { title: doc.value?.title ?? '' }),
  description: () => doc.value?.description ?? '',
})

const sectionTitle = computed(() => (doc.value ? t(`docs.sections.${doc.value.section}.title`) : ''))
const groups = computed(() => docsGroups
  .map(group => ({ ...group, sections: group.sections.filter(key => bySection.value.has(key)) }))
  .filter(group => group.sections.length > 0))

// Reading time at 200 words a minute, from the body's text.
const minutes = computed(() => {
  const words = (nodes: MinimarkNode[]): number => nodes.reduce((sum, node) =>
    sum + (typeof node === 'string' ? node.split(/\s+/).filter(Boolean).length : words(node.slice(2) as MinimarkNode[])), 0)
  return Math.max(1, Math.round(words((doc.value?.body.value ?? []) as MinimarkNode[]) / 200))
})

const toc = computed(() => (doc.value?.body.toc?.links ?? []).map(link => ({
  id: link.id,
  text: link.text.replace(/^(\d+)\.\s+/, '[$1] '),
})))
const tocOpen = ref(false)
const tocId = useId()

const index = computed(() => pages.value.findIndex(page => page.path === path.value))
const previous = computed(() => (index.value > 0 ? pages.value[index.value - 1] : undefined))
const next = computed(() => (index.value >= 0 ? pages.value[index.value + 1] : undefined))
</script>

<template>
  <div
    v-if="doc"
    class="rv-docs rv-docs-page"
  >
    <nav
      class="rv-docnav rv-docs-side"
      :aria-label="t('docs.sectionsNav')"
    >
      <NuxtLink
        class="rv-docs-side-home"
        :to="localePath('/docs')"
      >
        <span aria-hidden="true">←</span> {{ t('docs.home') }}
      </NuxtLink>
      <div
        v-for="group in groups"
        :key="group.key"
        class="rv-docs-side-group"
      >
        <span class="rv-docnav-group">{{ t(`docs.groups.${group.key}`) }}</span>
        <template
          v-for="key in group.sections"
          :key="key"
        >
          <NuxtLink
            v-if="key !== doc.section"
            :to="localePath(`/docs#${key}`)"
          >
            {{ t(`docs.sections.${key}.title`) }}
          </NuxtLink>
          <template v-else>
            <span class="rv-docs-side-current">{{ t(`docs.sections.${key}.title`) }}</span>
            <NuxtLink
              v-for="page in bySection.get(key)"
              :key="page.path"
              class="rv-docs-side-page"
              :to="localePath(page.path)"
              :aria-current="page.path === path ? 'page' : undefined"
            >
              {{ page.title }}
            </NuxtLink>
          </template>
        </template>
      </div>
    </nav>

    <main
      id="content"
      tabindex="-1"
      class="rv-docs-main rv-docs-article"
    >
      <nav
        class="rv-crumb"
        :aria-label="t('docs.crumbLabel')"
      >
        <NuxtLink :to="localePath('/docs')">{{ t('nav.docs') }}</NuxtLink>
        / <NuxtLink :to="localePath(`/docs#${doc.section}`)">{{ sectionTitle }}</NuxtLink>
        / <span aria-current="page">{{ doc.title }}</span>
      </nav>
      <h1 class="rv-docs-h1">
        {{ doc.title }}
      </h1>
      <p class="rv-docs-lead">
        {{ doc.description }}
      </p>
      <p class="rv-docs-meta">
        {{ t('docs.readTime', { n: minutes, audience: doc.audience }) }}
      </p>

      <div
        v-if="toc.length"
        class="rv-docs-toc-narrow"
      >
        <button
          type="button"
          :aria-expanded="tocOpen"
          :aria-controls="tocId"
          @click="tocOpen = !tocOpen"
        >
          <span>{{ t('docs.onThisPage') }}</span>
          <span aria-hidden="true">{{ tocOpen ? '▴' : '▾' }}</span>
        </button>
        <nav
          :id="tocId"
          :aria-label="t('docs.onThisPage')"
          :hidden="!tocOpen"
        >
          <a
            v-for="item in toc"
            :key="item.id"
            :href="`#${item.id}`"
            @click="tocOpen = false"
          >{{ item.text }}</a>
        </nav>
      </div>

      <section
        v-if="doc.points?.length"
        class="rv-docs-points"
        :aria-label="t('docs.points')"
      >
        <ul>
          <li
            v-for="(point, i) in doc.points"
            :key="point.title"
            class="rv-docs-point"
            :class="`rv-docs-point-${i + 1}`"
          >
            <span
              class="rv-docs-point-n"
              aria-hidden="true"
            >[{{ i + 1 }}]</span>
            <span class="rv-docs-point-title">{{ point.title }}</span>
            <span class="rv-docs-point-text">{{ point.text }}</span>
          </li>
        </ul>
      </section>

      <DocsBody :nodes="doc.body.value" />

      <nav
        v-if="previous || next"
        class="rv-pager"
        :aria-label="t('docs.pager')"
      >
        <NuxtLink
          v-if="previous"
          class="rv-pager-prev"
          :to="localePath(previous.path)"
        >
          <span class="rv-pager-label">{{ t('docs.previous') }}</span>
          <span class="rv-pager-title">{{ previous.title }}</span>
        </NuxtLink>
        <NuxtLink
          v-if="next"
          class="rv-pager-next"
          :to="localePath(next.path)"
        >
          <span class="rv-pager-label">{{ t('docs.next') }}</span>
          <span class="rv-pager-title">{{ next.title }}</span>
        </NuxtLink>
      </nav>
    </main>

    <aside
      v-if="toc.length"
      class="rv-docs-aside"
    >
      <div class="rv-docs-aside-in">
        <span
          class="rv-toc-label"
          aria-hidden="true"
        >{{ t('docs.onThisPage') }}</span>
        <nav
          class="rv-toc"
          :aria-label="t('docs.onThisPage')"
        >
          <a
            v-for="item in toc"
            :key="item.id"
            :href="`#${item.id}`"
          >{{ item.text }}</a>
        </nav>
      </div>
    </aside>
  </div>
</template>
