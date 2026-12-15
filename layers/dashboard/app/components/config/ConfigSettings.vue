<!-- Boards: Site-Citation-Dashboard-Config, the plain sections (Logging, Reports, Appeals, Restrictions and
lengths, Retention). Each setting with its default, written to warden.toml one key at a time. -->
<script setup lang="ts">
import { SETTINGS, settingKey } from '../../utils/config-settings'

const props = defineProps<{ section: 'logging' | 'reports' | 'appeals' | 'restrictions' | 'retention' }>()
const { t } = useI18n()
const settings = computed(() => SETTINGS[props.section])
</script>

<template>
  <section
    class="rv-card rv-tone-card rv-cfg-section"
    :aria-labelledby="`cfg-sec-${section}`"
  >
    <span class="rv-tag">{{ t(`dashboard.config.form.settings.sections.${section}.tag`) }}</span>
    <h2
      :id="`cfg-sec-${section}`"
      class="rv-title rv-title-s"
    >
      {{ t(`dashboard.config.form.sections.${section}`) }}
    </h2>
    <p class="rv-text rv-text-s">
      {{ t(`dashboard.config.form.settings.sections.${section}.text`) }}
    </p>
    <ConfigSetting
      v-for="setting in settings"
      :key="settingKey(setting)"
      :setting="setting"
    />
  </section>
</template>
