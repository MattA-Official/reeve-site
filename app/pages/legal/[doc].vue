<!-- Boards: Site-Citation-Legal-Live and Site-Citation-Legal-Live-Phone -->
<script setup lang="ts">
// Legal documents, one route each, rendered from content/en-GB/legal/. While a document is a draft for
// Matt and legal advice, the page says so above the title, and /legal/** stays out of search and the
// sitemap (nuxt.config routeRules). Production builds leave these pages and their content out altogether
// (nuxt.config and content.config.ts). Nothing links here until the documents are final.
const { t, locale } = useI18n()
const route = useRoute()
const localePath = useLocalePath()

const path = computed(() => `/legal/${String(route.params.doc)}`)

const { data: docs } = await useAsyncData('legal-docs', () =>
  queryCollection('legal_en_gb').select('path', 'title', 'order').order('order', 'ASC').all())
const { data: doc } = await useAsyncData(`legal-${path.value}`, () =>
  queryCollection('legal_en_gb').path(path.value).first())

if (!doc.value) {
  throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })
}

useSeoMeta({
  title: () => t('legal.seoTitle', { title: doc.value?.title ?? '' }),
  description: () => t('legal.seoDescription', { description: doc.value?.description ?? '' }),
})

const updated = computed(() => {
  if (!doc.value) return ''
  return new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${doc.value.updated}T00:00:00Z`))
})
</script>

<template>
  <main
    id="content"
    tabindex="-1"
    class="rv-main"
  >
    <div class="rv-grid">
      <div class="rv-hero rv-span-4">
        <span class="rv-kicker">{{ t('legal.kicker') }}</span>
        <h1 class="rv-h1">
          {{ t('legal.heading') }}
        </h1>
        <p class="rv-lead">
          {{ t('legal.lead') }}
        </p>
      </div>
    </div>

    <div
      v-if="doc"
      class="rv-grid rv-legal"
    >
      <nav
        class="rv-docnav rv-legal-nav rv-span-2"
        :aria-label="t('legal.nav')"
      >
        <span class="rv-docnav-group">{{ t('legal.nav') }}</span>
        <NuxtLink
          v-for="item in docs ?? []"
          :key="item.path"
          :to="localePath(item.path)"
          :aria-current="item.path === path ? 'page' : undefined"
        >
          {{ item.title }}
        </NuxtLink>
      </nav>

      <article
        class="rv-card rv-legal-doc rv-span-4"
        aria-labelledby="legal-title"
      >
        <p class="rv-legal-status">
          {{ t('legal.draft', { date: updated }) }}
        </p>
        <h2
          id="legal-title"
          class="rv-legal-title"
        >
          {{ doc.title }}
        </h2>
        <p class="rv-legal-intro">
          {{ doc.description }}
        </p>
        <section
          class="rv-card rv-tone-tint rv-legal-short"
          :aria-label="t('legal.inShortName')"
        >
          <span
            class="rv-legal-short-label"
            aria-hidden="true"
          >{{ t('legal.inShort') }}</span>
          <p class="rv-legal-short-text">
            {{ doc.summary }}
          </p>
        </section>
        <ContentRenderer
          :value="doc"
          class="rv-legal-body"
        />
      </article>
    </div>
  </main>
</template>
