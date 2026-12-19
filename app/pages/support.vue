<!-- Boards: Site-Citation-Support-Soon, -Soon-Phone and -Live -->
<script setup lang="ts">
// Support: how to reach us, other places to look, and common questions. Every way to reach us comes from
// app.config (reeve.support, reeve.privacy.contact) and shows only once it is set. With neither the support
// server nor the email, nothing links here (site-settings.test.ts), the page says there is no contact yet, and
// it asks search engines to leave it out. It still renders, because the prerender visits every page.
// The board's response-time table waits until the targets are decided.
const { t, tm, rt } = useI18n()
const localePath = useLocalePath()
const { reeve } = useAppConfig()
const { isBuilt } = useSiteLinks()

const server = reeve.support.serverUrl.trim()
const email = reeve.support.email.trim()
const security = reeve.support.securityContact.trim()
const privacyContact = reeve.privacy.contact.trim()

const reachable = Boolean(server || email)

useSeoMeta({
  title: () => t('support.seoTitle'),
  description: () => t('support.seoDescription'),
  robots: reachable ? undefined : 'noindex',
})

const faq = computed(() => (tm('support.faq.items') as unknown as { q: string, a: string }[]).map(item => ({ q: rt(item.q), a: rt(item.a) })))
const open = ref<number | null>(null)
const toggle = (index: number) => {
  open.value = open.value === index ? null : index
}
</script>

<template>
  <main
    id="content"
    tabindex="-1"
    class="rv-main rv-support"
  >
    <div class="rv-grid">
      <div class="rv-hero rv-span-4">
        <span class="rv-kicker">{{ t('support.kicker') }}</span>
        <h1 class="rv-h1">
          {{ t('support.heading') }}
        </h1>
        <p class="rv-lead">
          {{ server ? t('support.leadServer') : email ? t('support.leadEmail') : t('support.leadNone') }}
        </p>
      </div>
      <div
        v-if="server"
        class="rv-card rv-tone-accent rv-span-2 rv-support-fastest"
      >
        <span class="rv-tag">{{ t('support.fastest.tag') }}</span>
        <span class="rv-title">{{ t('support.fastest.title') }}</span>
        <a
          class="rv-btn rv-btn-dark rv-btn-s"
          :href="server"
          rel="noopener"
        >{{ t('support.fastest.link') }}</a>
      </div>
    </div>

    <section
      id="routes"
      class="rv-section"
      aria-labelledby="routes-heading"
    >
      <h2
        id="routes-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[1]</span>{{ t('support.routes.heading') }}
      </h2>
      <ul
        class="rv-grid rv-support-routes"
        role="list"
      >
        <li
          v-if="email"
          class="rv-card rv-tone-card rv-span-2"
        >
          <span class="rv-tag">{{ t('support.routes.email.tag') }}</span>
          <h3 class="rv-title rv-title-s">
            {{ t('support.routes.email.title') }}
          </h3>
          <a
            class="rv-support-link"
            :href="`mailto:${email}`"
          >{{ t('support.routes.email.link', { address: email }) }}</a>
        </li>
        <li
          v-if="isBuilt('/docs')"
          class="rv-card rv-tone-card rv-span-2"
        >
          <span class="rv-tag">{{ t('support.routes.docs.tag') }}</span>
          <h3 class="rv-title rv-title-s">
            {{ t('support.routes.docs.title') }}
          </h3>
          <p class="rv-support-text">
            {{ t('support.routes.docs.text') }}
          </p>
          <NuxtLink
            class="rv-support-link"
            :to="localePath('/docs')"
          >
            {{ t('support.routes.docs.link') }}
          </NuxtLink>
        </li>
        <li
          v-if="isBuilt('/status')"
          class="rv-card rv-tone-card rv-span-2"
        >
          <span class="rv-tag">{{ t('support.routes.status.tag') }}</span>
          <h3 class="rv-title rv-title-s">
            {{ t('support.routes.status.title') }}
          </h3>
          <p class="rv-support-text">
            {{ t('support.routes.status.text') }}
          </p>
          <NuxtLink
            class="rv-support-link"
            :to="localePath('/status')"
          >
            {{ t('support.routes.status.link') }}
          </NuxtLink>
        </li>
        <li
          v-if="privacyContact"
          class="rv-card rv-tone-tint rv-span-2"
        >
          <span class="rv-tag">{{ t('support.routes.data.tag') }}</span>
          <h3 class="rv-title rv-title-s">
            {{ t('support.routes.data.title') }}
          </h3>
          <p class="rv-support-text">
            {{ t('support.routes.data.text') }}
          </p>
          <a
            class="rv-support-link"
            :href="`mailto:${privacyContact}`"
          >{{ t('support.routes.data.link', { address: privacyContact }) }}</a>
        </li>
        <li
          v-if="security"
          class="rv-card rv-tone-tint rv-span-2"
        >
          <span class="rv-tag">{{ t('support.routes.security.tag') }}</span>
          <h3 class="rv-title rv-title-s">
            {{ t('support.routes.security.title') }}
          </h3>
          <p class="rv-support-text">
            {{ t('support.routes.security.text') }}
          </p>
          <a
            v-if="security.includes('@')"
            class="rv-support-link"
            :href="`mailto:${security}`"
          >{{ t('support.routes.security.link', { address: security }) }}</a>
          <a
            v-else
            class="rv-support-link"
            :href="security"
            rel="noopener"
          >{{ security }}</a>
        </li>
        <li class="rv-card rv-tone-special rv-span-2">
          <span class="rv-tag">{{ t('support.routes.covered.tag') }}</span>
          <h3 class="rv-title rv-title-s">
            {{ t('support.routes.covered.title') }}
          </h3>
          <p class="rv-support-text">
            {{ t('support.routes.covered.text') }}
          </p>
        </li>
      </ul>
    </section>

    <section
      id="faq"
      class="rv-section"
      aria-labelledby="faq-heading"
    >
      <h2
        id="faq-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[2]</span>{{ t('support.faq.heading') }}
      </h2>
      <div class="rv-disclosures">
        <div
          v-for="(item, index) in faq"
          :key="item.q"
          class="rv-disclosure"
        >
          <h3 class="rv-pricing-q">
            <button
              type="button"
              :aria-controls="`faq-${index}`"
              :aria-expanded="open === index ? 'true' : 'false'"
              @click="toggle(index)"
            >
              {{ item.q }}
              <span
                class="rv-disclosure-sign"
                aria-hidden="true"
              />
            </button>
          </h3>
          <div
            :id="`faq-${index}`"
            class="rv-disclosure-panel"
            :hidden="open !== index"
          >
            {{ item.a }}
          </div>
        </div>
      </div>
    </section>
  </main>
</template>
