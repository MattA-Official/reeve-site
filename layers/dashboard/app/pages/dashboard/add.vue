<!-- Boards: Site-Citation-SignUp-Live and -Live-Phone (hosted build plan D5). Payment is on Stripe Checkout; without a Stripe key the stand-in step stays. -->
<script setup lang="ts">
// Adding Reeve to a server, in four steps: server, plan, payment, add to Discord. It sits under /dashboard
// so it opens only where the dashboard does; /sign-up stays the beta form until launch.
type Step = 1 | 2 | 3 | 4
interface Offer {
  servers: { id: string, name: string, hasReeve: boolean, removed?: boolean, trial?: boolean }[]
  plans: { key: string, memberLimit: number | null, monthlyUnits: number, monthlyPricePence: number }[]
  paymentOpen: boolean
  // While payment isn't open: whether the free stand-in may add the bot (never on production).
  standIn?: boolean
}

const { t, te } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const router = useRouter()

const state = ref<'loading' | 'off' | 'signedOut' | 'ready' | 'error'>('loading')
const offer = ref<Offer | null>(null)
const step = ref<Step>(1)
const serverId = ref<string | null>(null)
const planKey = ref<string | null>(null)
const installUrl = ref('')
const notice = ref('')
const failure = ref('')
const busy = ref(false)
// Set once Stripe has confirmed the checkout, for step 4's label.
const paid = ref(false)
// A checkout Stripe sent the person back from, kept until it is finished: the address no longer has it,
// and starting again would open a second checkout for a payment that may already have gone through.
const returned = ref<{ guild: string, checkout: string } | null>(null)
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
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
// A server gets one free trial; the sign-up answer says which servers already had theirs.
const trial = computed(() => server.value?.trial !== false)
const firstPayment = computed(() => trial.value ? dateFormat.format(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)) : t('dashboard.add.payment.firstPaymentToday'))

useSeoMeta({ title: () => t('dashboard.add.title'), robots: 'noindex, nofollow' })

// Back from Stripe with the browser's back button: the page may come back as it was left, mid-way.
function pageShown(event: PageTransitionEvent) {
  if (!event.persisted) return
  busy.value = false
  notice.value = ''
}
onBeforeUnmount(() => window.removeEventListener('pageshow', pageShown))

onMounted(async () => {
  window.addEventListener('pageshow', pageShown)
  // Read the way back from Stripe, then clear it at once: the checkout's ID has no place in the address or
  // the history, whatever happens next.
  const back = readBack()
  if (Object.keys(route.query).length) await router.replace({ query: {} })
  try {
    offer.value = await $fetch<Offer>('/api/sign-up')
    state.value = 'ready'
    planKey.value = offer.value.plans[0]?.key ?? null
    await cameBack(back)
  }
  catch (error) {
    const status = (error as { statusCode?: number } | null)?.statusCode
    state.value = status === 404 ? 'off' : status === 401 ? 'signedOut' : 'error'
  }
})

// Back from Stripe Checkout, with the server (and the checkout, or that it was left) in the address.
interface Back { guild: string | null, plan: string | null, checkout: string | null, cancelled: boolean }
function readBack(): Back {
  const text = (value: unknown) => (typeof value === 'string' ? value : null)
  const query = route.query
  return { guild: text(query.server), plan: text(query.plan), checkout: text(query.checkout), cancelled: Boolean(query.cancelled) }
}

async function cameBack(back: Back) {
  const guild = back.guild
  if (!guild || !offer.value?.servers.some(candidate => candidate.id === guild)) return
  serverId.value = guild
  if (back.plan && offer.value.plans.some(candidate => candidate.key === back.plan)) planKey.value = back.plan
  if (back.checkout) await finish(guild, back.checkout)
  else if (back.cancelled) {
    await go(3)
    notice.value = t('dashboard.add.payment.cancelled')
  }
}

async function finish(guild: string, checkout: string) {
  returned.value = { guild, checkout }
  await go(3)
  busy.value = true
  failure.value = ''
  notice.value = t('dashboard.add.payment.finishing')
  try {
    const answer = await $fetch<{ installUrl: string }>('/api/sign-up/complete', { method: 'POST', body: { guild, session: checkout } })
    installUrl.value = answer.installUrl
    paid.value = true
    returned.value = null
    await go(4)
  }
  catch (error) {
    notice.value = ''
    failure.value = failureText(error, 'dashboard.add.payment.notFinished')
  }
  finally {
    busy.value = false
  }
}

function failureText(error: unknown, fallback = 'dashboard.state.error'): string {
  const status = (error as { statusCode?: number } | null)?.statusCode
  const body = (error as { data?: { error?: string, data?: { error?: string } } } | null)?.data
  const reason = body?.error ?? body?.data?.error
  if (status === 409 && reason === 'removed') return t('dashboard.add.removed')
  if (status === 409 && reason === 'taken') return t('dashboard.add.taken')
  if (reason && te(`dashboard.billing.refused.${reason}`)) return t(`dashboard.billing.refused.${reason}`)
  if (status === 503) return t('dashboard.add.unavailable')
  if (status === 403) return t('dashboard.add.notManager')
  return t(fallback)
}

async function go(next: Step) {
  notice.value = ''
  failure.value = ''
  step.value = next
  await nextTick()
  stepHeading.value?.focus()
}

// With payment open, the answer is Stripe Checkout's address and the browser goes there; Stripe sends it
// back here (cameBack). Without, the stand-in writes the server and answers with the install link.
async function start() {
  if (!serverId.value || !planKey.value || busy.value) return
  busy.value = true
  notice.value = t(offer.value?.paymentOpen ? 'dashboard.add.payment.opening' : 'dashboard.add.payment.working')
  failure.value = ''
  try {
    const answer = await $fetch<{ installUrl?: string, checkoutUrl?: string }>('/api/sign-up', { method: 'POST', body: { guild: serverId.value, plan: planKey.value } })
    if (answer.checkoutUrl) {
      window.location.assign(answer.checkoutUrl)
      return
    }
    installUrl.value = answer.installUrl ?? ''
    await go(4)
    busy.value = false
  }
  catch (error) {
    notice.value = ''
    failure.value = failureText(error)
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
              <template v-if="offer.paymentOpen">
                <dt>{{ t(trial ? 'dashboard.add.payment.afterTrial' : 'dashboard.add.payment.monthly') }}</dt>
                <dd>{{ plan ? t('dashboard.add.payment.priceValue', { price: pounds(plan.monthlyPricePence) }) : '' }}</dd>
                <dt>{{ t('dashboard.add.payment.firstPayment') }}</dt>
                <dd>{{ firstPayment }}</dd>
              </template>
              <template v-else>
                <dt>{{ t('dashboard.add.payment.price') }}</dt>
                <dd>{{ plan ? t('dashboard.add.payment.priceValue', { price: pounds(plan.monthlyPricePence) }) : '' }}</dd>
              </template>
            </dl>
            <template v-if="offer.paymentOpen">
              <p class="rv-text rv-text-s">
                {{ t(trial ? 'dashboard.add.payment.trialText' : 'dashboard.add.payment.noTrialText') }}
              </p>
              <p class="rv-text rv-text-s">
                <span class="rv-tag">{{ t('dashboard.add.payment.stripeLabel') }}</span>
                {{ t('dashboard.add.payment.stripe') }}
              </p>
            </template>
            <p
              v-else
              class="rv-text rv-text-s"
            >
              {{ t(offer.standIn === false ? 'dashboard.add.payment.closed' : 'dashboard.add.payment.notOpen') }}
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
                v-if="offer.paymentOpen || offer.standIn !== false || returned"
                type="button"
                class="rv-btn rv-btn-primary"
                :aria-disabled="busy ? 'true' : undefined"
                @click="returned ? finish(returned.guild, returned.checkout) : start()"
              >
                {{ t(returned ? 'dashboard.add.payment.retry' : offer.paymentOpen ? 'dashboard.add.payment.continue' : 'dashboard.add.payment.action') }}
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
            <span class="rv-tag">{{ t(paid ? (trial ? 'dashboard.add.install.labelTrial' : 'dashboard.add.install.labelPaid') : 'dashboard.add.install.label') }}</span>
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
