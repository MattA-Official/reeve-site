<script setup lang="ts">
// Chrome-Citation boards: inner pages open with the header tile; the home page (masthead: true in its page
// meta) carries the header inside its masthead card instead. An error page always gets the header tile.
const route = useRoute()
const error = useError()
const masthead = computed(() => route.meta.masthead === true && !error.value)
</script>

<template>
  <div class="rv-page">
    <!-- Above content-max the whole page scales up, type included (site.css). -->
    <div class="rv-scale">
      <SiteHeader v-if="!masthead" />
      <slot />
      <SiteFooter />
    </div>
  </div>
</template>
