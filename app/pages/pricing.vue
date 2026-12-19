<!-- Boards: Site-Citation-Pricing-Soon, Site-Citation-Pricing-Live, and their -Phone versions -->
<script setup lang="ts">
// The boards' "AI reviews" allowance is replaced by screened messages, the unit the dashboard meters (warden
// hosted-plan.md, "The allowance model"; ADR 0040). Left out because they aren't decided or built yet: the annual
// toggle (monthly only at launch), founding-member pricing, pay as you go, bringing your own keys, and
// "safeguarding routing" as an Organisation extra (every plan routes safeguarding to admins).
const { t, tm, rt, locale } = useI18n()
const localePath = useLocalePath()
const { reeve } = useAppConfig()

useSeoMeta({
  title: () => t('pricing.title'),
  description: () => t('pricing.description'),
})

const live = computed(() => reeve.launched)
const strings = (key: string) => (tm(key) as unknown as string[]).map(s => rt(s))
const pairs = (key: string) => (tm(key) as unknown as string[][]).map(row => [rt(row[0]!), rt(row[1]!)] as const)
const faq = computed(() => (tm('pricing.faq.items') as unknown as { q: string, a: string }[]).map(item => ({ q: rt(item.q), a: rt(item.a) })))

const count = (n: number) => new Intl.NumberFormat(locale.value).format(n)
const price = (pence: number) => new Intl.NumberFormat(locale.value, {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: pence % 100 === 0 ? 0 : 2,
}).format(pence / 100)

const plans = computed(() => reeve.pricing.plans)
const packs = computed(() => reeve.pricing.packs)
// Tones from the board: the middle plan takes the accent, the largest the light ink card.
const planTone = { small: 'card', medium: 'accent', large: 'ink' } as const
const packTone = { small: 'card', medium: 'tint', large: 'special' } as const

const size = (limit: number | null) =>
  limit === null ? t('pricing.plans.size.any') : t('pricing.plans.size.limit', { count: count(limit) })

type Step = 'pass' | 'grace' | 'after'
const steps: Step[] = ['pass', 'grace', 'after']
const step = ref<Step>('pass')

const compareOpen = ref(false)
const open = ref<number | null>(null)
const toggle = (index: number) => {
  open.value = open.value === index ? null : index
}

type Plan = typeof plans.value[number]
const response = { small: 'days2', medium: 'day1', large: 'day1' } as const
const urgent = { small: 'day1', medium: 'sameDay', large: 'hours4' } as const
const rows = computed(() => [
  { key: 'members', cell: (plan: Plan) => plan.memberLimit === null ? t('pricing.compare.values.any') : t('pricing.compare.values.upTo', { count: count(plan.memberLimit) }) },
  { key: 'messages', cell: (plan: Plan) => count(plan.monthlyMessages) },
  { key: 'packs', cell: () => t('pricing.compare.values.available') },
  { key: 'records', cell: () => t('pricing.compare.values.included') },
  { key: 'response', cell: (plan: Plan) => t(`pricing.compare.values.${response[plan.key]}`) },
  { key: 'urgent', cell: (plan: Plan) => t(`pricing.compare.values.${urgent[plan.key]}`) },
  { key: 'dpa', cell: (plan: Plan) => t(`pricing.compare.values.${plan.key === 'large' ? 'planned' : 'notIncluded'}`) },
  { key: 'invoices', cell: (plan: Plan) => t(`pricing.compare.values.${plan.key === 'large' ? 'planned' : 'notIncluded'}`) },
])
</script>

<template>
  <main
    id="content"
    tabindex="-1"
    class="rv-main"
  >
    <div class="rv-grid">
      <div class="rv-hero rv-span-4">
        <span class="rv-kicker">{{ t('pricing.kicker') }}</span>
        <h1 class="rv-h1">
          {{ t('pricing.heading') }}
        </h1>
        <p class="rv-lead">
          {{ live ? t('pricing.lead.live') : t('pricing.lead.soon') }}
        </p>
      </div>
      <div class="rv-card rv-tone-ink rv-span-2 rv-pricing-every">
        <span class="rv-tag">{{ t('pricing.every.tag') }}</span>
        <ol class="rv-list rv-list-s">
          <li
            v-for="point in strings('pricing.every.points')"
            :key="point"
          >
            {{ point }}
          </li>
        </ol>
      </div>
    </div>

    <section
      id="plans"
      class="rv-section"
      aria-labelledby="plans-heading"
    >
      <h2
        id="plans-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[1]</span>{{ t('pricing.plans.heading') }}
      </h2>
      <div class="rv-grid rv-grid-3">
        <article
          v-for="plan in plans"
          :key="plan.key"
          :class="['rv-card', `rv-tone-${planTone[plan.key]}`, 'rv-pricing-plan']"
          :aria-labelledby="`plan-${plan.key}`"
        >
          <span class="rv-tag">{{ size(plan.memberLimit) }}</span>
          <h3
            :id="`plan-${plan.key}`"
            class="rv-title rv-title-l"
          >
            {{ t(`pricing.plans.names.${plan.key}`) }}
          </h3>
          <p
            v-if="live"
            class="rv-pricing-price"
          >
            <span class="rv-pricing-amount">{{ price(plan.monthlyPricePence) }}</span>
            <span class="rv-pricing-per">{{ t('pricing.plans.perMonth') }}</span>
          </p>
          <p
            v-else
            class="rv-pricing-price"
          >
            <span class="rv-pricing-amount rv-pricing-planned">{{ t('pricing.plans.planned') }}</span>
            <span class="rv-pricing-per">{{ t('pricing.plans.plannedNote') }}</span>
          </p>
          <ol class="rv-list rv-list-s">
            <li>{{ t(`pricing.plans.everything.${plan.key}`) }}</li>
            <li>{{ t('pricing.plans.messages', { count: count(plan.monthlyMessages) }) }}</li>
            <li>{{ t(`pricing.plans.support.${plan.key}`) }}</li>
            <li v-if="plan.key === 'large'">
              {{ t('pricing.plans.later') }}
            </li>
          </ol>
          <NuxtLink
            v-if="live"
            :class="['rv-btn', plan.key === 'medium' ? 'rv-btn-dark' : 'rv-btn-primary', 'rv-btn-block']"
            :to="localePath(signUpPath)"
            :aria-describedby="`plan-${plan.key}`"
          >
            {{ t('pricing.plans.start') }}
          </NuxtLink>
        </article>
      </div>
      <p class="rv-text rv-text-s rv-pricing-note">
        {{ live ? t('pricing.plans.note.live') : t('pricing.plans.note.soon') }} {{ t('pricing.plans.vat') }}
      </p>
    </section>

    <section
      id="grow"
      class="rv-section"
      aria-labelledby="grow-heading"
    >
      <h2
        id="grow-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[2]</span>{{ t('pricing.grow.heading') }}
      </h2>
      <p class="rv-intro">
        {{ t('pricing.grow.intro') }}
      </p>
      <div class="rv-grid rv-grid-side rv-pricing-grow">
        <div class="rv-card rv-tone-card">
          <span class="rv-tag">{{ t('pricing.grow.promise.tag') }}</span>
          <h3 class="rv-title rv-title-m">
            {{ t('pricing.grow.promise.title') }}
          </h3>
          <ol class="rv-list">
            <li
              v-for="point in strings('pricing.grow.promise.points')"
              :key="point"
            >
              {{ point }}
            </li>
          </ol>
        </div>
        <div class="rv-pricing-steps">
          <div
            class="rv-seg"
            role="group"
            :aria-label="t('pricing.grow.label')"
          >
            <button
              v-for="option in steps"
              :key="option"
              type="button"
              :aria-pressed="step === option ? 'true' : 'false'"
              @click="step = option"
            >
              {{ t(`pricing.grow.steps.${option}.label`) }}
            </button>
          </div>
          <div
            class="rv-card rv-tone-card rv-pricing-step"
            aria-live="polite"
          >
            <span class="rv-tag">{{ t(`pricing.grow.steps.${step}.tag`) }}</span>
            <h3 class="rv-title rv-title-m">
              {{ t(`pricing.grow.steps.${step}.title`) }}
            </h3>
            <p class="rv-text">
              {{ t(`pricing.grow.steps.${step}.text`) }}
            </p>
            <figure
              v-if="step === 'pass'"
              class="rv-pricing-mock"
            >
              <figcaption class="rv-sr">
                {{ t('pricing.grow.mock.exampleNote') }}
              </figcaption>
              <DiscordMessage
                :name="t('pricing.grow.mock.name')"
                :app="t('pricing.grow.mock.app')"
                :time="t('pricing.grow.mock.time')"
                :title="t('pricing.grow.mock.title')"
                :fields="pairs('pricing.grow.mock.fields')"
                :text="t('pricing.grow.mock.text')"
                :buttons="strings('pricing.grow.mock.buttons')"
                text-first
              />
            </figure>
          </div>
        </div>
      </div>
    </section>

    <section
      id="packs"
      class="rv-section"
      aria-labelledby="packs-heading"
    >
      <h2
        id="packs-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[3]</span>{{ t('pricing.packs.heading') }}
      </h2>
      <div class="rv-grid">
        <div class="rv-card rv-tone-accent rv-span-6">
          <span class="rv-tag">{{ t('pricing.packs.lead.tag') }}</span>
          <h3 class="rv-title rv-title-m">
            {{ t('pricing.packs.lead.title') }}
          </h3>
          <p class="rv-text">
            {{ t('pricing.packs.lead.text') }}
          </p>
          <div
            v-if="!live"
            class="rv-chips"
          >
            <span class="rv-chip">{{ t('pricing.packs.lead.chip') }}</span>
          </div>
        </div>
        <div
          v-for="pack in packs"
          :key="pack.key"
          :class="['rv-card', `rv-tone-${packTone[pack.key]}`, 'rv-span-2']"
        >
          <span class="rv-tag">{{ t(`pricing.packs.tags.${pack.key}`) }}</span>
          <h3 class="rv-title rv-title-s">
            {{ t('pricing.packs.title', { count: count(pack.messages) }) }}
          </h3>
          <p class="rv-pricing-pack-price">
            {{ live ? price(pack.pricePence) : t('pricing.plans.planned') }}
          </p>
          <p class="rv-text rv-text-s">
            {{ t(`pricing.packs.desc.${pack.key}`) }}
          </p>
        </div>
      </div>
    </section>

    <section
      id="compare"
      class="rv-section"
      aria-labelledby="compare-heading"
    >
      <h2
        id="compare-heading"
        class="rv-h2"
      >
        <span
          class="rv-h2-num"
          aria-hidden="true"
        >[4]</span>{{ t('pricing.compare.heading') }}
      </h2>
      <div class="rv-disclosures">
        <div class="rv-disclosure">
          <button
            type="button"
            aria-controls="compare-table"
            :aria-expanded="compareOpen ? 'true' : 'false'"
            @click="compareOpen = !compareOpen"
          >
            {{ t('pricing.compare.toggle') }}
            <span
              class="rv-disclosure-sign"
              aria-hidden="true"
            />
          </button>
          <div
            id="compare-table"
            class="rv-table-wrap rv-pricing-table"
            role="region"
            tabindex="0"
            :aria-label="t('pricing.compare.caption')"
            :hidden="!compareOpen"
          >
            <table class="rv-table">
              <caption class="rv-sr">
                {{ t('pricing.compare.caption') }}
              </caption>
              <thead>
                <tr>
                  <td />
                  <th
                    v-for="plan in plans"
                    :key="plan.key"
                    scope="col"
                  >
                    {{ t(`pricing.plans.names.${plan.key}`) }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in rows"
                  :key="row.key"
                >
                  <th scope="row">
                    {{ t(`pricing.compare.rows.${row.key}`) }}
                  </th>
                  <td
                    v-for="plan in plans"
                    :key="plan.key"
                  >
                    {{ row.cell(plan) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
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
        >[5]</span>{{ t('pricing.faq.heading') }}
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

    <CtaBand />
  </main>
</template>
