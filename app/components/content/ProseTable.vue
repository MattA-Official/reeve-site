<script setup lang="ts">
// Markdown tables in long-form content (the legal pages). On a phone a table is wider than the card,
// so it scrolls sideways inside a region that keyboard users can focus and scroll.
const { t } = useI18n()
</script>

<template>
  <div
    class="rv-legal-table"
    role="region"
    tabindex="0"
    :aria-label="t('legal.table')"
  >
    <table>
      <slot />
    </table>
  </div>
</template>
