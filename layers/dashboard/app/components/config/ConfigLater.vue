<!-- Board: Site-Citation-Dashboard-Config. A section the form doesn't cover yet points to the TOML view. -->
<script setup lang="ts">
defineEmits<{ go: [section: string] }>()
const { t } = useI18n()
</script>

<template>
  <section
    class="rv-card rv-tone-card"
    aria-labelledby="cfg-later"
  >
    <span class="rv-tag">{{ t('dashboard.config.form.later.tag') }}</span>
    <h2
      id="cfg-later"
      class="rv-title rv-title-s"
    >
      {{ t('dashboard.config.form.later.title') }}
    </h2>
    <p class="rv-text rv-text-s">
      {{ t('dashboard.config.form.later.text') }}
    </p>
    <div class="rv-cfg-actions">
      <button
        type="button"
        class="rv-btn rv-btn-ghost rv-btn-s"
        @click="$emit('go', 'toml')"
      >
        {{ t('dashboard.config.form.later.open') }}
      </button>
    </div>
  </section>
</template>
