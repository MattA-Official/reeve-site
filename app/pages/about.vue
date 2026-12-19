<!-- Boards: Site-Citation-About-Soon and Site-Citation-About-Soon-Phone -->
<script setup lang="ts">
// About: why Reeve exists, what we hold ourselves to, who runs it, and the name. "Who runs Reeve" shows once
// the company is registered (reeve.company); the founder card needs a name and a bio (reeve.about). Contact
// cards show only for what exists. Sections are numbered in the order they appear.
const { t } = useI18n()
const localePath = useLocalePath()
const { reeve } = useAppConfig()
const { isBuilt } = useSiteLinks()

useSeoMeta({
  title: () => t('about.seoTitle'),
  description: () => t('about.seoDescription'),
})

const company = computed(() => (reeve.company.name.trim() && reeve.company.number.trim() ? reeve.company : null))
const founder = computed(() => (reeve.about.founderName.trim() && reeve.about.founderBio.trim() ? reeve.about : null))
const privacyContact = computed(() => reeve.privacy.contact.trim())

const sections = computed(() => (['why', 'standards', 'who', 'name'] as const).filter(id => id !== 'who' || company.value))
const number = (id: string) => sections.value.indexOf(id as typeof sections.value[number]) + 1

// Tones from the board.
const problems = [
  { id: 'inconsistent', tone: 'card' },
  { id: 'context', tone: 'tint' },
  { id: 'contest', tone: 'special' },
  { id: 'watchers', tone: 'card' },
] as const
</script>

<template>
  <main
    id="content"
    tabindex="-1"
    class="rv-main rv-about"
  >
    <div class="rv-grid">
      <div class="rv-hero rv-span-4">
        <span class="rv-kicker">{{ t('about.kicker') }}</span>
        <h1 class="rv-h1">
          {{ t('about.heading') }}
        </h1>
        <p class="rv-lead">
          {{ t('about.lead') }}
        </p>
      </div>
      <div class="rv-card rv-contents rv-tone-ink rv-span-2">
        <span class="rv-contents-label">{{ t('about.contents.label') }}</span>
        <nav :aria-label="t('about.contents.nav')">
          <a
            v-for="section in sections"
            :key="section"
            :href="`#${section}`"
          >{{ t(`about.contents.${section}`) }}</a>
        </nav>
      </div>
    </div>

    <section
      id="why"
      class="rv-section"
      aria-labelledby="why-heading"
    >
      <h2
        id="why-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[{{ number('why') }}]</span>{{ t('about.why.heading') }}
      </h2>
      <p class="rv-about-lead">
        {{ t('about.why.lead') }}
      </p>
      <ul
        class="rv-grid rv-about-list"
        role="list"
      >
        <li
          v-for="problem in problems"
          :key="problem.id"
          class="rv-card rv-span-3 rv-about-problem"
          :class="`rv-tone-${problem.tone}`"
        >
          <span class="rv-tag">{{ t(`about.why.problems.${problem.id}.tag`) }}</span>
          <h3 class="rv-title rv-title-s">
            {{ t(`about.why.problems.${problem.id}.title`) }}
          </h3>
          <p class="rv-about-answer">
            <span class="rv-about-answer-label">{{ t('about.why.answer') }}</span>
            {{ t(`about.why.problems.${problem.id}.answer`) }}
          </p>
        </li>
      </ul>
    </section>

    <section
      id="standards"
      class="rv-section"
      aria-labelledby="standards-heading"
    >
      <h2
        id="standards-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[{{ number('standards') }}]</span>{{ t('about.standards.heading') }}
      </h2>
      <div class="rv-grid">
        <div class="rv-card rv-tone-accent rv-span-4">
          <span class="rv-tag">{{ t('about.standards.fairness.tag') }}</span>
          <p class="rv-title rv-title-m">
            {{ t('about.standards.fairness.title') }}
          </p>
          <p class="rv-about-text">
            {{ t('about.standards.fairness.text') }}
          </p>
        </div>
        <div class="rv-card rv-tone-card rv-span-2">
          <span class="rv-tag">{{ t('about.standards.commitments.tag') }}</span>
          <p class="rv-title rv-title-s">
            {{ t('about.standards.commitments.title') }}
          </p>
          <NuxtLink
            v-if="isBuilt('/privacy')"
            class="rv-about-link"
            :to="localePath('/privacy')"
          >
            {{ t('about.standards.commitments.link') }}
          </NuxtLink>
        </div>
      </div>
    </section>

    <section
      v-if="company"
      id="who"
      class="rv-section"
      aria-labelledby="who-heading"
    >
      <h2
        id="who-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[{{ number('who') }}]</span>{{ t('about.who.heading') }}
      </h2>
      <div class="rv-grid">
        <div
          v-if="founder"
          class="rv-card rv-tone-ink rv-span-3"
        >
          <span class="rv-tag">{{ t('about.who.founderTag') }}</span>
          <h3 class="rv-title">
            {{ founder.founderName }}
          </h3>
          <p class="rv-about-text">
            {{ founder.founderBio }}
          </p>
        </div>
        <div
          class="rv-card rv-tone-card"
          :class="founder ? 'rv-span-3' : 'rv-span-6'"
        >
          <span class="rv-tag">{{ t('about.who.companyTag') }}</span>
          <h3 class="rv-title">
            {{ t('about.who.company', { name: company.name }) }}
          </h3>
          <p class="rv-about-text">
            {{ t('about.who.registered', { number: company.number }) }}
          </p>
          <p class="rv-about-text">
            {{ t('about.who.independent') }}
          </p>
        </div>
      </div>
    </section>

    <section
      id="name"
      class="rv-section"
      aria-labelledby="name-heading"
    >
      <h2
        id="name-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[{{ number('name') }}]</span>{{ t('about.name.heading') }}
      </h2>
      <div class="rv-grid">
        <div class="rv-card rv-tone-tint rv-span-4">
          <span class="rv-tag">{{ t('about.name.tag') }}</span>
          <h3 class="rv-title rv-title-m">
            {{ t('about.name.title') }}
          </h3>
          <p class="rv-about-text">
            {{ t('about.name.text') }}
          </p>
        </div>
        <div
          v-if="isBuilt('/support') || privacyContact"
          class="rv-about-contacts rv-span-2"
        >
          <div
            v-if="isBuilt('/support')"
            class="rv-card rv-tone-card"
          >
            <span class="rv-tag">{{ t('about.name.support.tag') }}</span>
            <h3 class="rv-title rv-title-s">
              {{ t('about.name.support.title') }}
            </h3>
            <p class="rv-about-text">
              {{ t('about.name.support.text') }}
            </p>
            <NuxtLink
              class="rv-about-link"
              :to="localePath('/support')"
            >
              {{ t('about.name.support.link') }}
            </NuxtLink>
          </div>
          <div
            v-if="privacyContact"
            class="rv-card rv-tone-card"
          >
            <span class="rv-tag">{{ t('about.name.privacy.tag') }}</span>
            <h3 class="rv-title rv-title-s">
              {{ t('about.name.privacy.title') }}
            </h3>
            <p class="rv-about-text">
              {{ t('about.name.privacy.text') }}
            </p>
            <a
              class="rv-about-link"
              :href="`mailto:${privacyContact}`"
            >{{ t('about.name.privacy.link', { address: privacyContact }) }}</a>
          </div>
        </div>
      </div>
    </section>

    <CtaBand />
  </main>
</template>
