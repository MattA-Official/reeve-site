<!-- Boards: Site-Citation-Privacy-Soon, Site-Citation-Privacy-Live, and their -Phone versions -->
<script setup lang="ts">
// Rewritten for hosted Reeve (Warden ADR 0030 and 0040): Cloudflare hosts and embeds, Google checks what the
// screen passes on, Anthropic reviews. The board's Hetzner, backup and email providers, "ordinary chat never
// leaves our servers", "nothing is used to train AI" and quarantine claims are gone; the board was updated to
// match. Retention periods are Warden's defaults (docs/reference/data-retention.md). The legal documents are
// linked only where the drafts are built (staging), as they are not in force.
const { t, tm, rt } = useI18n()
const localePath = useLocalePath()
const legalDrafts = useRuntimeConfig().public.legalDrafts

useSeoMeta({
  title: () => t('privacy.title'),
  description: () => t('privacy.description'),
})

const rows = (key: string) => (tm(key) as unknown as string[][]).map(row => row.map(s => rt(s)))

const sections = ['commitments', 'retention', 'processors', 'rights'] as const

// Spans and tones from the board: two wide cards, then three.
const commitments = [
  { id: 'names', span: 3, tone: 'accent' },
  { id: 'people', span: 3, tone: 'ink' },
  { id: 'contest', span: 2, tone: 'card' },
  { id: 'record', span: 2, tone: 'tint' },
  { id: 'retention', span: 2, tone: 'card' },
] as const

type RecordSet = 'community' | 'leaving' | 'ours'
const recordSets: RecordSet[] = ['community', 'leaving', 'ours']
const recordSet = ref<RecordSet>('community')
const columns = computed(() => recordSet.value === 'community'
  ? ['data', 'kept', 'change', 'then']
  : ['data', 'kept', 'then'])

const processors = [
  { id: 'cloudflare', span: 2 },
  { id: 'google', span: 2 },
  { id: 'anthropic', span: 2 },
] as const

const rights = ['see', 'erase', 'complain'] as const
// Members' own guide to their data (Discord Developer Terms 5(b): an easy way to ask for deletion).
const memberGuide = '/docs/privacy/your-data-as-a-member'
// Reeve's privacy contact (app.config reeve.privacy.contact), an email address. Until it is set, members
// reach Reeve through their community's staff.
const { reeve } = useAppConfig()
const contact = computed(() => reeve.privacy.contact.trim())

const legalDocs = [
  { key: 'member', path: '/legal/member-privacy-notice' },
  { key: 'processors', path: '/legal/sub-processors' },
  { key: 'terms', path: '/legal/terms' },
  { key: 'dpa', path: '/legal/data-processing-agreement' },
] as const
</script>

<template>
  <main
    id="content"
    tabindex="-1"
    class="rv-main"
  >
    <div class="rv-grid">
      <div class="rv-hero rv-span-4">
        <span class="rv-kicker">{{ t('privacy.kicker') }}</span>
        <h1 class="rv-h1">
          {{ t('privacy.heading') }}
        </h1>
        <p class="rv-lead">
          {{ t('privacy.lead') }}
        </p>
      </div>
      <div class="rv-card rv-contents rv-tone-ink rv-span-2">
        <span class="rv-contents-label">{{ t('privacy.contents.label') }}</span>
        <nav :aria-label="t('privacy.contents.nav')">
          <a
            v-for="section in sections"
            :key="section"
            :href="`#${section}`"
          >{{ t(`privacy.contents.${section}`) }}</a>
        </nav>
      </div>
    </div>

    <section
      id="commitments"
      class="rv-section"
      aria-labelledby="commitments-heading"
    >
      <h2
        id="commitments-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[1]</span>{{ t('privacy.commitments.heading') }}
      </h2>
      <div class="rv-grid">
        <div
          v-for="item in commitments"
          :key="item.id"
          :class="['rv-card', `rv-tone-${item.tone}`, `rv-span-${item.span}`]"
        >
          <span class="rv-tag">{{ t(`privacy.commitments.cards.${item.id}.tag`) }}</span>
          <h3 class="rv-title rv-title-m">
            {{ t(`privacy.commitments.cards.${item.id}.title`) }}
          </h3>
          <p class="rv-text">
            {{ t(`privacy.commitments.cards.${item.id}.text`) }}
          </p>
        </div>
      </div>
    </section>

    <section
      id="retention"
      class="rv-section"
      aria-labelledby="retention-heading"
    >
      <h2
        id="retention-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[2]</span>{{ t('privacy.retention.heading') }}
      </h2>
      <p class="rv-intro">
        {{ t('privacy.retention.intro') }}
      </p>
      <div class="rv-privacy-records">
        <div
          class="rv-seg"
          role="group"
          :aria-label="t('privacy.retention.label')"
        >
          <button
            v-for="option in recordSets"
            :key="option"
            type="button"
            :aria-pressed="recordSet === option ? 'true' : 'false'"
            @click="recordSet = option"
          >
            {{ t(`privacy.retention.sets.${option}`) }}
          </button>
        </div>
        <div
          class="rv-table-wrap"
          role="region"
          tabindex="0"
          :aria-label="t(`privacy.retention.${recordSet}.caption`)"
        >
          <table class="rv-table">
            <caption class="rv-sr">
              {{ t(`privacy.retention.${recordSet}.caption`) }}
            </caption>
            <thead>
              <tr>
                <th
                  v-for="column in columns"
                  :key="column"
                  scope="col"
                >
                  {{ t(`privacy.retention.columns.${column}`) }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="[name, ...cells] in rows(`privacy.retention.${recordSet}.rows`)"
                :key="name"
              >
                <th scope="row">
                  {{ name }}
                </th>
                <td
                  v-for="(cell, index) in cells"
                  :key="index"
                >
                  {{ cell }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p
          v-if="recordSet !== 'leaving'"
          class="rv-text rv-text-s rv-privacy-note"
        >
          {{ t(`privacy.retention.${recordSet}.note`) }}
        </p>
      </div>
    </section>

    <section
      id="processors"
      class="rv-section"
      aria-labelledby="processors-heading"
    >
      <h2
        id="processors-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[3]</span>{{ t('privacy.processors.heading') }}
      </h2>
      <p class="rv-intro">
        {{ t('privacy.processors.intro') }}
      </p>
      <div class="rv-grid">
        <div
          v-for="item in processors"
          :key="item.id"
          :class="['rv-card', 'rv-tone-card', `rv-span-${item.span}`]"
        >
          <span class="rv-tag">{{ t(`privacy.processors.cards.${item.id}.tag`) }}</span>
          <h3 class="rv-title rv-title-s">
            {{ t(`privacy.processors.cards.${item.id}.title`) }}
          </h3>
          <p class="rv-text rv-text-s">
            {{ t(`privacy.processors.cards.${item.id}.text`) }}
          </p>
          <dl class="rv-privacy-facts">
            <dt>{{ t('privacy.processors.labels.data') }}</dt>
            <dd>{{ t(`privacy.processors.cards.${item.id}.data`) }}</dd>
            <dt>{{ t('privacy.processors.labels.where') }}</dt>
            <dd>{{ t(`privacy.processors.cards.${item.id}.where`) }}</dd>
          </dl>
        </div>
        <div class="rv-card rv-tone-tint rv-span-6">
          <span class="rv-tag">{{ t('privacy.processors.not.tag') }}</span>
          <p
            v-for="item in (['discord', 'stripe'] as const)"
            :key="item"
            class="rv-text"
          >
            <strong>{{ t(`privacy.processors.not.${item}.name`) }}</strong> {{ t(`privacy.processors.not.${item}.text`) }}
          </p>
        </div>
      </div>
    </section>

    <section
      id="rights"
      class="rv-section"
      aria-labelledby="rights-heading"
    >
      <h2
        id="rights-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[4]</span>{{ t('privacy.rights.heading') }}
      </h2>
      <div class="rv-grid rv-grid-3">
        <div
          v-for="item in rights"
          :key="item"
          class="rv-card rv-tone-card"
        >
          <span class="rv-tag">{{ t(`privacy.rights.cards.${item}.tag`) }}</span>
          <h3 class="rv-title rv-title-s">
            {{ t(`privacy.rights.cards.${item}.title`) }}
          </h3>
          <i18n-t
            v-if="item !== 'complain'"
            :keypath="`privacy.rights.cards.${item}.text`"
            tag="p"
            class="rv-text"
            scope="global"
          >
            <template #command>
              <code class="rv-code-inline">{{ t(`privacy.rights.cards.${item}.command`) }}</code>
            </template>
            <template #guide>
              <NuxtLink :to="localePath(memberGuide)">{{ t('privacy.rights.cards.see.guide') }}</NuxtLink>
            </template>
          </i18n-t>
          <i18n-t
            v-else-if="contact"
            keypath="privacy.rights.cards.complain.textContact"
            tag="p"
            class="rv-text"
            scope="global"
          >
            <template #contact>
              <a :href="`mailto:${contact}`">{{ contact }}</a>
            </template>
          </i18n-t>
          <p
            v-else
            class="rv-text"
          >
            {{ t('privacy.rights.cards.complain.text') }}
          </p>
        </div>
      </div>
      <nav
        v-if="legalDrafts"
        class="rv-privacy-docs"
        :aria-label="t('privacy.rights.docs.nav')"
      >
        <span class="rv-tag">{{ t('privacy.rights.docs.label') }}</span>
        <NuxtLink
          v-for="doc in legalDocs"
          :key="doc.key"
          :to="localePath(doc.path)"
        >
          {{ t(`privacy.rights.docs.${doc.key}`) }}
        </NuxtLink>
      </nav>
    </section>

    <CtaBand />
  </main>
</template>
