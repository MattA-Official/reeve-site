<script setup lang="ts">
// The docs pages (Bento-Citation-DocsHome and -DocsPage boards) open with the docs header, not the site header:
// the logo marked Docs, the docs search, and a way back to the website.
const { t } = useI18n()
</script>

<template>
  <div class="rv-page">
    <a
      class="rv-skip"
      href="#content"
    >{{ t('header.skip') }}</a>
    <div class="rv-scale">
      <DocsHeader />
      <slot />
      <SiteFooter />
    </div>
  </div>
</template>
