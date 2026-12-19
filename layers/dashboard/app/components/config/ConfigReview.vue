<!-- Board: Site-Citation-Dashboard-Config, "Review and save" open. Every unsaved change in words, the same
changes as TOML for those who want them, then Save and apply. -->
<script setup lang="ts">
import { lineDiff } from '../../utils/config-form'
import { CONFIG_FILES, useConfigDraft } from '../../composables/useConfigDraft'

defineProps<{ busy: boolean }>()
const emit = defineEmits<{ save: [], back: [] }>()
const { t } = useI18n()
const draft = useConfigDraft()

const describe = useChangeWords()

const diffs = computed(() => CONFIG_FILES
  .filter(name => (draft.live.value[name] ?? '') !== draft.files[name])
  .map(name => ({ name, lines: lineDiff(draft.live.value[name] ?? '', draft.files[name]) })))
</script>

<template>
  <section
    class="rv-card rv-tone-tint rv-cfg-section"
    aria-labelledby="cfg-review"
  >
    <span class="rv-tag">{{ t('dashboard.config.form.review.tag') }}</span>
    <h2
      id="cfg-review"
      class="rv-title rv-title-s"
      tabindex="-1"
    >
      {{ t(`dashboard.config.form.review.title.${draft.pending.value.length === 1 ? 'one' : 'other'}`, { count: draft.pending.value.length }) }}
    </h2>
    <p
      v-if="!draft.pending.value.length"
      class="rv-text rv-text-s"
    >
      {{ t('dashboard.config.form.review.none') }}
    </p>
    <template v-else>
      <p class="rv-text rv-text-s">
        {{ t('dashboard.config.form.review.text') }}
      </p>
      <ol class="rv-list rv-list-s">
        <li
          v-for="change in draft.pending.value"
          :key="`${change.file}:${change.path}`"
        >
          {{ describe(change) }}
        </li>
      </ol>
      <p
        v-if="draft.issues.value.length"
        class="rv-text rv-text-s rv-cfg-problem"
      >
        {{ t('dashboard.config.form.review.problems') }}
      </p>
      <details class="rv-cfg-diff">
        <summary>{{ t('dashboard.config.form.review.showToml') }}</summary>
        <div
          v-for="diff in diffs"
          :key="diff.name"
        >
          <p class="rv-text rv-text-s">
            <code>{{ diff.name }}</code>
          </p>
          <pre
            class="rv-cfg-diff-lines"
            role="region"
            tabindex="0"
            :aria-label="t('dashboard.config.form.review.diffLabel', { file: diff.name })"
          ><code><span
            v-for="(line, index) in diff.lines"
            :key="index"
            :class="line.op === '+' ? 'rv-cfg-add' : line.op === '-' ? 'rv-cfg-del' : undefined"
          ><span aria-hidden="true">{{ line.op }} </span><span
            v-if="line.op !== ' '"
            class="rv-sr"
          >{{ t(line.op === '+' ? 'dashboard.config.form.review.added' : 'dashboard.config.form.review.removedLine') }} </span>{{ line.text }}
</span></code></pre>
        </div>
      </details>
    </template>
    <div class="rv-cfg-actions">
      <button
        v-if="draft.pending.value.length"
        type="button"
        class="rv-btn rv-btn-primary rv-btn-s"
        :aria-disabled="busy ? 'true' : undefined"
        @click="emit('save')"
      >
        {{ t('dashboard.config.form.review.save') }}
      </button>
      <button
        type="button"
        class="rv-btn rv-btn-ghost rv-btn-s"
        @click="emit('back')"
      >
        {{ t('dashboard.config.form.review.back') }}
      </button>
    </div>
  </section>
</template>
