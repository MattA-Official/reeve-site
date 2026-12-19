<!-- Boards: Site-Citation-Changelog-Soon, Site-Citation-Changelog-Live, and their -Phone versions -->
<script setup lang="ts">
// Changelog: Reeve's tagged releases, newest first, kept by hand in content/en-GB/changelog/releases.json.
// The filter shows only when the releases hold more than one kind of change. The board's "follow along"
// tile promises a monthly post in the support server, which is Matt's promise to make, so it is left out.
import releaseLog from '~~/content/en-GB/changelog/releases.json'
import type { ChangeKind, Release } from '~/utils/changelog'
import { filterReleases, kindsIn } from '~/utils/changelog'

const { t, locale } = useI18n()
const { reeve } = useAppConfig()

useSeoMeta({
  title: () => t('changelog.seoTitle'),
  description: () => t('changelog.seoDescription'),
})

const releases = releaseLog.releases as Release[]
const kinds = kindsIn(releases)
const kind = ref<ChangeKind | null>(null)
const shown = computed(() => filterReleases(releases, kind.value))

const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))
const formatDate = (iso: string) => dateFormat.value.format(new Date(`${iso}T00:00:00Z`))
</script>

<template>
  <main
    id="content"
    tabindex="-1"
    class="rv-main rv-changelog"
  >
    <div class="rv-grid">
      <div class="rv-hero rv-span-4">
        <span class="rv-kicker">{{ t('changelog.kicker') }}</span>
        <h1 class="rv-h1">
          {{ t('changelog.heading') }}
        </h1>
        <p class="rv-lead">
          {{ t(reeve.launched ? 'changelog.lead.live' : 'changelog.lead.soon') }}
        </p>
      </div>
    </div>

    <div class="rv-changelog-body">
      <div
        v-if="kinds.length > 1"
        class="rv-seg"
        role="group"
        :aria-label="t('changelog.filter.label')"
      >
        <button
          type="button"
          :aria-pressed="kind === null ? 'true' : 'false'"
          @click="kind = null"
        >
          {{ t('changelog.filter.all') }}
        </button>
        <button
          v-for="option in kinds"
          :key="option"
          type="button"
          :aria-pressed="kind === option ? 'true' : 'false'"
          @click="kind = option"
        >
          {{ t(`changelog.kinds.${option}`) }}
        </button>
      </div>

      <div class="rv-changelog-list">
        <article
          v-for="release in shown"
          :key="release.version"
          class="rv-changelog-release"
          :aria-labelledby="`release-${release.version}`"
        >
          <div class="rv-changelog-meta">
            <h2
              :id="`release-${release.version}`"
              class="rv-changelog-version"
            >
              {{ `v${release.version}` }}
            </h2>
            <time
              class="rv-changelog-date"
              :datetime="release.date"
            >{{ formatDate(release.date) }}</time>
          </div>
          <ul class="rv-changelog-changes">
            <li
              v-for="change in release.changes"
              :key="change.text"
            >
              <span class="rv-changelog-kind"><span class="rv-chip">{{ t(`changelog.kinds.${change.kind}`) }}</span></span>
              <span>{{ change.text }}</span>
            </li>
          </ul>
        </article>
      </div>
    </div>
  </main>
</template>
