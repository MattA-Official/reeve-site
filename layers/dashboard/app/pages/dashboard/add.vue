<!-- Boards: Site-Citation-SignUp-Live and -Live-Phone (hosted build plan D5). Payment is stubbed until Stripe is set up. -->
<script setup lang="ts">
// Adding Reeve to a server, in four steps: server, plan, payment, add to Discord. It sits under /dashboard
// so it opens only where the dashboard does; /sign-up stays the beta form until launch.
type Step = 1 | 2 | 3 | 4
interface Offer {
  servers: { id: string, name: string, hasReeve: boolean, removed?: boolean }[]
  plans: { key: string, memberLimit: number | null, monthlyUnits: number, monthlyPricePence: number }[]
  paymentOpen: boolean
}

const { t } = useI18n()
const localePath = useLocalePath()

const state = ref<'loading' | 'off' | 'signedOut' | 'ready' | 'error'>('loading')
const offer = ref<Offer | null>(null)
const step = ref<Step>(1)
const serverId = ref<string | null>(null)
const planKey = ref<string | null>(null)
const installUrl = ref('')
const notice = ref('')
const failure = ref('')
const busy = ref(false)
const stepHeading = ref<HTMLElement | null>(null)

// Discord sign-in, coming back here. An API route, so not a page the link checker knows.
const signInHref = `/api/auth/discord?returnTo=${encodeURIComponent('/dashboard/add')}`
const STEPS = [1, 2, 3, 4] as const
const numbers = new Intl.NumberFormat('en-GB')
const pounds = (pence: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: pence % 100 ? 2 : 0 }).format(pence / 100)

const server = computed(() => offer.value?.servers.find(candidate => candidate.id === serverId.value) ?? null)
const plan = computed(() => offer.value?.plans.find(candidate => candidate.key === planKey.value) ?? null)
const planName = (key: string) => t(`dashboard.plans.${key}`)
const planLimit = (limit: number | null) => limit === null ? t('dashboard.add.plan.anySize') : t('dashboard.add.plan.upTo', { members: numbers.format(limit) })

useSeoMeta({ title: () => t('dashboard.add.title'), robots: 'noindex, nofollow' })

onMounted(async () => {
  try {
    offer.value = await $fetch<Offer>('/api/sign-up')
    state.value = 'ready'
    planKey.value = offer.value.plans[0]?.key ?? null
  }
  catch (error) {
    const status = (error as { statusCode?: number } | null)?.statusCode
    state.value = status === 404 ? 'off' : status === 401 ? 'signedOut' : 'error'
  }
})

async function go(next: Step) {
  notice.value = ''
  failure.value = ''
  step.value = next
  await nextTick()
  stepHeading.value?.focus()
}

// The payment step is a stand-in: it writes the server and tells the runtime, then shows the install link.
async function start() {
  if (!serverId.value || !planKey.value || busy.value) return
  busy.value = true
  notice.value = t('dashboard.add.payment.working')
  failure.value = ''
  try {
    const answer = await $fetch<{ installUrl: string }>('/api/sign-up', { method: 'POST', body: { guild: serverId.value, plan: planKey.value } })
    installUrl.value = answer.installUrl
    await go(4)
  }
  catch (error) {
    const status = (error as { statusCode?: number } | null)?.statusCode
    const reason = (error as { data?: { error?: string } } | null)?.data?.error
    notice.value = ''
    failure.value = t(status === 409 && reason === 'removed' ? 'dashboard.add.removed' : status === 409 ? 'dashboard.add.taken' : status === 503 ? 'dashboard.add.unavailable' : status === 403 ? 'dashboard.add.notManager' : 'dashboard.state.error')
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <main
    id="content"
    class="rv-main rv-dash"
    tabindex="-1"
  >
    <div class="rv-dash-head">
      <span class="rv-kicker">{{ t('dashboard.add.kicker') }}</span>
      <h1 class="rv-dash-h1">
        {{ t('dashboard.add.title') }}
      </h1>
      <p class="rv-intro">
        {{ t('dashboard.add.intro') }}
      </p>
    </div>

    <div class="rv-dash-body">
      <p
        v-if="state === 'loading'"
        class="rv-intro"
      >
        {{ t('dashboard.state.loading') }}
      </p>
      <div
        v-else-if="state === 'off'"
        class="rv-dash-state"
      >
        <h2 class="rv-title">
          {{ t('dashboard.state.off.title') }}
        </h2>
        <p class="rv-text">
          {{ t('dashboard.state.off.text') }}
        </p>
      </div>
      <div
        v-else-if="state === 'signedOut'"
        class="rv-dash-state"
      >
        <h2 class="rv-title">
          {{ t('dashboard.add.signedOut.title') }}
        </h2>
        <p class="rv-text">
          {{ t('dashboard.state.signedOut.text') }}
        </p>
        <a
          class="rv-btn rv-btn-primary"
          :href="signInHref"
        >{{ t('dashboard.state.signedOut.action') }}</a>
      </div>
      <p
        v-else-if="state === 'error' || !offer"
        class="rv-intro"
        role="alert"
      >
        {{ t('dashboard.state.error') }}
      </p>

      <div
        v-else
        class="rv-grid rv-grid-side"
      >
        <div class="rv-card rv-tone-card rv-add">
          <ol
            class="rv-add-steps"
            :aria-label="t('dashboard.add.steps.label')"
          >
            <li
              v-for="number in STEPS"
              :key="number"
              :aria-current="step === number ? 'step' : undefined"
            >
              <span class="rv-add-step-n">[{{ number }}]</span>
              <span>{{ t(`dashboard.add.steps.${number}`) }}</span>
              <span
                v-if="step > number"
                class="rv-add-done"
              >{{ t('dashboard.add.steps.done') }}</span>
            </li>
          </ol>

          <section
            v-if="step === 1"
            class="rv-add-panel"
          >
            <h2
              ref="stepHeading"
              class="rv-title"
              tabindex="-1"
            >
              {{ t('dashboard.add.server.title') }}
            </h2>
            <p class="rv-text rv-text-s">
              {{ t('dashboard.add.server.text') }}
            </p>
            <p
              v-if="!offer.servers.length"
              class="rv-text rv-text-s"
            >
              {{ t('dashboard.add.server.none') }}
            </p>
            <div
              v-else
              class="rv-add-choices"
              role="group"
              :aria-label="t('dashboard.add.server.title')"
            >
              <button
                v-for="candidate in offer.servers"
                :key="candidate.id"
                type="button"
                class="rv-add-choice"
                :aria-pressed="serverId === candidate.id ? 'true' : 'false'"
                :aria-disabled="candidate.hasReeve ? 'true' : undefined"
                @click="candidate.hasReeve || (serverId = candidate.id)"
              >
                <b>{{ candidate.name }}</b>
                <span>{{ candidate.removed ? t('dashboard.add.server.removed') : candidate.hasReeve ? t('dashboard.add.server.hasReeve') : serverId === candidate.id ? t('dashboard.add.steps.selected') : t('dashboard.add.server.choose') }}</span>
              </button>
            </div>
            <div class="rv-dash-actions">
              <button
                type="button"
                class="rv-btn rv-btn-primary rv-add-next"
                :aria-disabled="serverId ? undefined : 'true'"
                :aria-describedby="serverId ? undefined : 'add-pick'"
                @click="serverId && go(2)"
              >
                {{ t('dashboard.add.toPlan') }}
              </button>
            </div>
            <p
              v-if="!serverId"
              id="add-pick"
              class="rv-dash-files-note"
            >
              {{ t('dashboard.add.server.pick') }}
            </p>
          </section>

          <section
            v-else-if="step === 2"
            class="rv-add-panel"
          >
            <h2
              ref="stepHeading"
              class="rv-title"
              tabindex="-1"
            >
              {{ t('dashboard.add.plan.title') }}
            </h2>
            <div
              class="rv-add-choices"
              role="group"
              :aria-label="t('dashboard.add.plan.title')"
            >
              <button
                v-for="candidate in offer.plans"
                :key="candidate.key"
                type="button"
                class="rv-add-choice"
                :aria-pressed="planKey === candidate.key ? 'true' : 'false'"
                @click="planKey = candidate.key"
              >
                <b>{{ planName(candidate.key) }}</b>
                <span>{{ planLimit(candidate.memberLimit) }} · {{ t('dashboard.add.plan.price', { price: pounds(candidate.monthlyPricePence) }) }}</span>
                <span
                  v-if="planKey === candidate.key"
                  class="rv-add-selected"
                >{{ t('dashboard.add.steps.selected') }}</span>
              </button>
            </div>
            <p class="rv-dash-files-note">
              {{ t('dashboard.add.plan.vat') }}
            </p>
            <div class="rv-dash-actions">
              <button
                type="button"
                class="rv-btn rv-btn-ghost"
                @click="go(1)"
              >
                {{ t('dashboard.add.backToServer') }}
              </button>
              <button
                type="button"
                class="rv-btn rv-btn-primary"
                @click="go(3)"
              >
                {{ t('dashboard.add.toPayment') }}
              </button>
            </div>
          </section>

          <section
            v-else-if="step === 3"
            class="rv-add-panel"
          >
            <h2
              ref="stepHeading"
              class="rv-title"
              tabindex="-1"
            >
              {{ t('dashboard.add.payment.title') }}
            </h2>
            <dl class="rv-add-summary">
              <dt>{{ t('dashboard.add.payment.server') }}</dt>
              <dd>{{ server?.name }}</dd>
              <dt>{{ t('dashboard.add.payment.plan') }}</dt>
              <dd>{{ plan ? planName(plan.key) : '' }}</dd>
              <dt>{{ t('dashboard.add.payment.messages') }}</dt>
              <dd>{{ plan ? t('dashboard.add.payment.perMonth', { count: numbers.format(plan.monthlyUnits) }) : '' }}</dd>
              <dt>{{ t('dashboard.add.payment.price') }}</dt>
              <dd>{{ plan ? t('dashboard.add.payment.priceValue', { price: pounds(plan.monthlyPricePence) }) : '' }}</dd>
            </dl>
            <p class="rv-text rv-text-s">
              {{ t('dashboard.add.payment.notOpen') }}
            </p>
            <div class="rv-dash-actions">
              <button
                type="button"
                class="rv-btn rv-btn-ghost"
                :aria-disabled="busy ? 'true' : undefined"
                @click="busy || go(2)"
              >
                {{ t('dashboard.add.backToPlan') }}
              </button>
              <button
                type="button"
                class="rv-btn rv-btn-primary"
                :aria-disabled="busy ? 'true' : undefined"
                @click="start"
              >
                {{ t('dashboard.add.payment.action') }}
              </button>
            </div>
            <p
              class="rv-dash-notice"
              role="status"
            >
              {{ notice }}
            </p>
            <p
              class="rv-dash-notice"
              role="alert"
            >
              {{ failure }}
            </p>
          </section>

          <section
            v-else
            class="rv-add-panel"
          >
            <span class="rv-tag">{{ t('dashboard.add.install.label') }}</span>
            <h2
              ref="stepHeading"
              class="rv-title"
              tabindex="-1"
            >
              {{ t('dashboard.add.install.title', { server: server?.name ?? '' }) }}
            </h2>
            <p class="rv-text rv-text-s">
              {{ t('dashboard.add.install.text') }}
            </p>
            <div class="rv-dash-actions">
              <a
                class="rv-btn rv-btn-primary"
                :href="installUrl"
              >{{ t('dashboard.add.install.action') }}</a>
              <NuxtLink
                class="rv-btn rv-btn-ghost"
                :to="localePath({ path: '/dashboard/configuration', query: { server: serverId } })"
              >
                {{ t('dashboard.add.install.configure') }}
              </NuxtLink>
            </div>
            <p class="rv-dash-files-note">
              {{ t('dashboard.add.install.after') }}
            </p>
          </section>
        </div>

        <div class="rv-card rv-tone-ink">
          <span class="rv-tag">{{ t('dashboard.add.get.label') }}</span>
          <ul class="rv-list rv-list-s">
            <li
              v-for="item in ($tm('dashboard.add.get.items') as unknown as string[])"
              :key="item"
            >
              {{ $rt(item) }}
            </li>
          </ul>
        </div>
      </div>
    </div>
  </main>
</template>
