<script setup lang="ts">
// Citation SiteFooter as tiles in the six-column grid, from the Chrome-Citation boards: the promise, one tile
// per link column, and the small print.
const { t } = useI18n()
const localePath = useLocalePath()
const { footer } = useSiteLinks()
const { reeve } = useAppConfig()
// Taken once when the page is rendered and carried in the payload, so hydration never shows a different year.
const year = useState('build-year', () => new Date().getFullYear())

// The company line appears only once the company's name and number are set in app.config.ts.
const companyLine = computed(() => {
  const { name, number } = reeve.company
  if (!name || !number) return null
  return t('footer.companyLine', { year: year.value, name, number })
})

// Column spans on the wide grid, so the row always fills six columns: the promise takes three (two when there
// are three link columns), a lone link column takes two, and the small print takes what is left. The site
// has at most three link columns (useSiteLinks); if a fourth ever fills the row, the small print gets a row
// of its own.
const spans = computed(() => {
  const columns = footer.value.length
  const promise = columns >= 3 ? 2 : 3
  const column = columns === 1 ? 2 : 1
  const left = 6 - promise - columns * column
  return { promise, column, base: left >= 1 ? left : 6 }
})
</script>

<template>
  <footer class="rv-footer">
    <div
      class="rv-footer-tile rv-footer-lead"
      :style="{ '--footer-span': spans.promise }"
    >
      <span
        class="rv-footer-head"
        aria-hidden="true"
      >{{ t('footer.promiseHead') }}</span>
      <p>{{ t('footer.promise') }}</p>
    </div>
    <nav
      v-for="column in footer"
      :key="column.key"
      class="rv-footer-tile"
      :style="{ '--footer-span': spans.column }"
      :aria-label="t(`footer.${column.key}.label`)"
    >
      <span
        class="rv-footer-head"
        aria-hidden="true"
      >{{ t(`footer.${column.key}.head`) }}</span>
      <div class="rv-footer-links">
        <NuxtLink
          v-for="link in column.links"
          :key="link.to"
          :to="localePath(link.to)"
        >
          {{ t(link.label) }}
        </NuxtLink>
      </div>
    </nav>
    <div
      class="rv-footer-tile rv-footer-fine"
      :style="{ '--footer-span': spans.base }"
    >
      <span
        class="rv-footer-head"
        aria-hidden="true"
      >{{ t('footer.fineHead') }}</span>
      <span v-if="companyLine">{{ companyLine }}</span>
      <span>{{ t('footer.notAffiliated') }}</span>
    </div>
  </footer>
</template>
