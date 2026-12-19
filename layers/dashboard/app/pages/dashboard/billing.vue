<!-- Boards: Site-Citation-Dashboard-Live and -Live-Phone, Billing tab (hosted build plan D3) -->
<script setup lang="ts">
// A server's plan, top-ups, card and receipts. Stripe holds the card and invoices; the page reads them
// through /api/servers/<guild>/billing and sends people to Stripe's own pages to pay or change the card.
// Changes are written by Stripe's webhook, so after one the page says it may take a minute to show.
interface Billing {
  paymentOpen: boolean
  isPayer: boolean
  plan: { key: string, monthlyPricePence: number, monthlyUnits: number, status: string, live: boolean, trialEndsAt: string | null, currentPeriodEnd: string | null, cancelAtPeriodEnd: boolean } | null
  plans: { key: string, memberLimit: number | null, monthlyUnits: number, monthlyPricePence: number }[]
  packs: { key: string, units: number, pricePence: number }[]
  packsLeft: { unitsLeft: number }[]
  card: { brand: string, last4: string, expMonth: number, expYear: number } | null
  invoices: { id: string, at: string, kind: 'plan' | 'pack' | 'other', amountPence: number, status: string, receiptUrl: string | null }[]
  detailsUnavailable: boolean
}

const { t, n, te } = useI18n()
const route = useRoute()
const router = useRouter()
const localePath = useLocalePath()
const { selectedId, selected, statusOf, announcement } = useDashboard()

const billing = ref<Billing | null>(null)
const failed = ref<number | null>(null)
const busy = ref(false)
const chosenPlan = ref<string | null>(null)
const chosenPack = ref<string | null>(null)
const planNotice = ref('')
const packNotice = ref('')
// The board's [done] and [paid] notes: set only when the change or payment went through.
const planDone = ref(false)
const packPaid = ref(false)
const cardNotice = ref('')
const cancelNotice = ref('')
const cardOpen = ref(false)
const cancelOpen = ref(false)
const cardButton = ref<HTMLButtonElement | null>(null)
const cardFirst = ref<HTMLButtonElement | null>(null)
const howButton = ref<HTMLButtonElement | null>(null)
const cancelHeading = ref<HTMLElement | null>(null)

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const day = (value: string | null | undefined) => (value ? dateFormat.format(new Date(value)) : '')
const pounds = (pence: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: pence % 100 ? 2 : 0 }).format(pence / 100)
const planName = (key: string) => t(`dashboard.plans.${key}`)

function show(answer: Billing) {
  billing.value = answer
  chosenPlan.value = answer.plan?.key ?? null
  chosenPack.value = answer.packs[0]?.key ?? null
}

async function load(id: string) {
  show(await $fetch<Billing>(`/api/servers/${id}/billing`))
}

// Back from Stripe: say what happened, then drop the marker from the address so a reload doesn't repeat it.
async function cameBack(loaded: boolean) {
  const paid = route.query.paid
  if ('paid' in route.query) router.replace({ query: { ...route.query, paid: undefined } })
  if (!loaded || paid !== 'pack') return
  // The status region renders with the page; a message written after it is announced.
  await nextTick()
  packPaid.value = true
  packNotice.value = t('dashboard.billing.packs.paid')
  const id = selectedId.value
  const before = packsLeft.value
  if (id) reloadSoon(id, answer => answer.packsLeft.reduce((sum, pack) => sum + pack.unitsLeft, 0) > before)
}

watch(selectedId, async (id) => {
  billing.value = null
  failed.value = null
  planNotice.value = ''
  packNotice.value = ''
  planDone.value = false
  packPaid.value = false
  cardNotice.value = ''
  cancelNotice.value = ''
  cardOpen.value = false
  cancelOpen.value = false
  if (!id) return
  const server = selected.value?.name ?? ''
  announcement.value = t('dashboard.state.loadingServer', { server })
  try {
    await load(id)
    announcement.value = t('dashboard.state.loaded', { server })
    await cameBack(true)
  }
  catch (error) {
    failed.value = statusOf(error) ?? 500
    announcement.value = ''
    await cameBack(false)
  }
}, { immediate: true })

const server = computed(() => selected.value?.name ?? '')
const plan = computed(() => billing.value?.plan ?? null)
const live = computed(() => Boolean(plan.value?.live))
const trialling = computed(() => plan.value?.status === 'trialing')
const canChange = computed(() => Boolean(billing.value?.paymentOpen && billing.value.isPayer && live.value))
const packsLeft = computed(() => billing.value?.packsLeft.reduce((sum, pack) => sum + pack.unitsLeft, 0) ?? 0)

const planNote = computed(() => {
  const target = billing.value?.plans.find(candidate => candidate.key === chosenPlan.value)
  if (!target || !plan.value) return ''
  if (target.key === plan.value.key) return t('dashboard.billing.plan.same', { server: server.value })
  const members = selected.value?.approximateMemberCount
  if (members !== null && members !== undefined && target.memberLimit !== null && members > target.memberLimit) {
    return t(trialling.value ? 'dashboard.billing.plan.overLimitTrial' : 'dashboard.billing.plan.overLimit', { server: server.value, members: n(members), plan: planName(target.key), limit: n(target.memberLimit) })
  }
  const values = { plan: planName(target.key), price: pounds(target.monthlyPricePence) }
  return trialling.value ? t('dashboard.billing.plan.trialNote', values) : t('dashboard.billing.plan.note', values)
})

function refusal(error: unknown): string {
  const reason = (error as { data?: { data?: { error?: string }, error?: string } } | null)?.data
  const code = reason?.data?.error ?? reason?.error
  return code && te(`dashboard.billing.refused.${code}`) ? t(`dashboard.billing.refused.${code}`) : t('dashboard.state.error')
}

// Reload after a change, so the page catches up with the webhook once it lands.
// Stripe's webhook usually lands within seconds but can take longer, so look a few times and show the
// answer once it has caught up (or at the last look), rather than flicking back to the old state between.
const RELOAD_TRIES = 6
async function reloadSoon(id: string, settled: (answer: Billing) => boolean) {
  for (let attempt = 1; attempt <= RELOAD_TRIES; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 3000))
    if (selectedId.value !== id) return
    const answer = await $fetch<Billing>(`/api/servers/${id}/billing`).catch(() => null)
    if (answer && (settled(answer) || attempt === RELOAD_TRIES)) {
      show(answer)
      return
    }
  }
}

async function changePlan() {
  const id = selectedId.value
  const target = chosenPlan.value
  if (!id || !target || busy.value || target === plan.value?.key) return
  busy.value = true
  planDone.value = false
  planNotice.value = t('dashboard.billing.plan.working')
  try {
    await $fetch(`/api/servers/${id}/billing/plan`, { method: 'POST', body: { plan: target } })
    planDone.value = true
    planNotice.value = t('dashboard.billing.plan.done', { server: server.value, plan: planName(target) })
    reloadSoon(id, answer => answer.plan?.key === target)
  }
  catch (error) {
    planNotice.value = refusal(error)
  }
  finally {
    busy.value = false
  }
}

// Stripe's pages: the browser goes there, and Stripe sends it back to this tab.
async function goTo(path: string, body: object, notice: Ref<string>, working: string) {
  const id = selectedId.value
  if (!id || busy.value) return
  busy.value = true
  notice.value = working
  try {
    const answer = await $fetch<{ url: string }>(`/api/servers/${id}/billing/${path}`, { method: 'POST', body })
    window.location.assign(answer.url)
  }
  catch (error) {
    notice.value = refusal(error)
    busy.value = false
  }
}

function buyPack() {
  if (!chosenPack.value) return
  packPaid.value = false
  return goTo('packs', { pack: chosenPack.value }, packNotice, t('dashboard.billing.packs.working'))
}
const openPortal = () => goTo('portal', {}, cardNotice, t('dashboard.billing.card.working'))

async function openCard() {
  cardOpen.value = true
  await nextTick()
  cardFirst.value?.focus()
}

// Back from Stripe with the browser's back button: the page may come back as it was left, mid-way.
function pageShown(event: PageTransitionEvent) {
  if (!event.persisted) return
  busy.value = false
  packNotice.value = ''
  cardNotice.value = ''
}
onMounted(() => window.addEventListener('pageshow', pageShown))
onBeforeUnmount(() => window.removeEventListener('pageshow', pageShown))

async function closeCard() {
  if (busy.value) return
  cardOpen.value = false
  // The button comes back on the next render.
  await nextTick()
  cardButton.value?.focus()
}

async function setCancel(cancel: boolean) {
  const id = selectedId.value
  if (!id || busy.value) return
  busy.value = true
  cancelNotice.value = t(cancel ? 'dashboard.billing.cancel.working' : 'dashboard.billing.cancel.resumeWorking')
  try {
    const answer = await $fetch<{ endsAt: string | null }>(`/api/servers/${id}/billing/cancel`, { method: 'POST', body: { cancel } })
    cancelNotice.value = cancel ? t('dashboard.billing.cancel.done', { date: day(answer.endsAt) }) : t('dashboard.billing.cancel.kept')
    cancelOpen.value = false
    // The button pressed has gone; the section's heading stays through the reload that follows.
    await nextTick()
    cancelHeading.value?.focus()
    reloadSoon(id, answer => answer.plan?.cancelAtPeriodEnd === cancel)
  }
  catch (error) {
    cancelNotice.value = refusal(error)
  }
  finally {
    busy.value = false
  }
}

function keep() {
  if (busy.value) return
  cancelOpen.value = false
  howButton.value?.focus()
}

function invoiceStatus(invoice: Billing['invoices'][number]) {
  if (invoice.status === 'paid' && invoice.amountPence === 0) return t('dashboard.billing.invoices.status.free')
  return t(`dashboard.billing.invoices.status.${invoice.status}`)
}

const addLink = computed(() => localePath({ path: '/dashboard/add', query: selectedId.value ? { server: selectedId.value } : {} }))
</script>

<template>
  <DashboardShell :title="t('dashboard.tabs.billing')">
    <p
      v-if="failed"
      class="rv-intro"
      role="alert"
    >
      {{ t(failed === 403 ? 'dashboard.state.notManager' : 'dashboard.state.error') }}
    </p>
    <p
      v-else-if="!billing"
      class="rv-intro"
    >
      {{ t('dashboard.state.loading') }}
    </p>

    <div
      v-else-if="!billing.paymentOpen"
      class="rv-grid"
    >
      <div class="rv-card rv-tone-card rv-span-6">
        <span class="rv-tag">{{ t('dashboard.billing.plan.label') }}</span>
        <h2 class="rv-title">
          {{ t('dashboard.billing.closed.title') }}
        </h2>
        <p class="rv-text">
          {{ t('dashboard.billing.closed.text') }}
        </p>
      </div>
    </div>

    <div
      v-else-if="!billing.isPayer"
      class="rv-grid"
    >
      <div class="rv-card rv-tone-card rv-span-6">
        <span class="rv-tag">{{ t('dashboard.billing.plan.label') }}</span>
        <h2 class="rv-title">
          {{ t('dashboard.billing.notPayer.title') }}
        </h2>
        <p class="rv-text">
          {{ t('dashboard.billing.notPayer.text', { server }) }}
        </p>
      </div>
    </div>

    <div
      v-else-if="!live"
      class="rv-grid"
    >
      <div class="rv-card rv-tone-accent rv-span-6">
        <span class="rv-tag">{{ t('dashboard.billing.plan.label') }}</span>
        <h2 class="rv-title">
          {{ t('dashboard.billing.noPlan.title', { server }) }}
        </h2>
        <p class="rv-text">
          {{ t(plan ? 'dashboard.billing.noPlan.trialUsed' : 'dashboard.billing.noPlan.text') }}
        </p>
        <div class="rv-dash-actions">
          <NuxtLink
            class="rv-btn rv-btn-primary"
            :to="addLink"
          >
            {{ t('dashboard.billing.noPlan.action') }}
          </NuxtLink>
        </div>
      </div>
    </div>

    <div
      v-else
      class="rv-grid"
    >
      <section
        class="rv-card rv-tone-card rv-span-6"
        aria-labelledby="billing-plan"
      >
        <span class="rv-tag">{{ t('dashboard.billing.plan.label') }}</span>
        <h2
          id="billing-plan"
          class="rv-title"
        >
          {{ t('dashboard.billing.plan.title', { server }) }}
        </h2>
        <div
          class="rv-add-choices"
          role="group"
          aria-labelledby="billing-plan"
        >
          <button
            v-for="candidate in billing.plans"
            :key="candidate.key"
            type="button"
            class="rv-add-choice"
            :aria-pressed="chosenPlan === candidate.key ? 'true' : 'false'"
            @click="chosenPlan = candidate.key"
          >
            <b>{{ planName(candidate.key) }}</b>
            <span>{{ candidate.memberLimit === null ? t('dashboard.billing.plan.anySize') : t('dashboard.billing.plan.upTo', { members: n(candidate.memberLimit) }) }} · {{ t('dashboard.billing.plan.price', { price: pounds(candidate.monthlyPricePence) }) }}</span>
            <span
              v-if="candidate.key === plan?.key"
              class="rv-add-selected"
            >{{ t('dashboard.billing.plan.current') }}</span>
          </button>
        </div>
        <p
          class="rv-text rv-text-s"
          aria-live="polite"
        >
          {{ planNote }}
        </p>
        <div
          v-if="canChange"
          class="rv-dash-actions"
        >
          <button
            type="button"
            class="rv-btn rv-btn-primary"
            :aria-disabled="busy || chosenPlan === plan?.key ? 'true' : undefined"
            @click="changePlan"
          >
            {{ t('dashboard.billing.plan.confirm') }}
          </button>
        </div>
        <p
          class="rv-dash-notice"
          role="status"
        >
          <span
            v-if="planNotice"
            :class="{ 'rv-dash-done': planDone }"
          ><span
            v-if="planDone"
            class="rv-tag"
          >{{ t('dashboard.billing.plan.doneLabel') }}</span><span>{{ planNotice }}</span></span>
        </p>
      </section>

      <section
        class="rv-card rv-tone-tint rv-span-3"
        aria-labelledby="billing-packs"
      >
        <span class="rv-tag">{{ t('dashboard.billing.packs.label') }}</span>
        <h2
          id="billing-packs"
          class="rv-title"
        >
          {{ t('dashboard.billing.packs.title', { server }) }}
        </h2>
        <p class="rv-text rv-text-s">
          {{ t('dashboard.billing.packs.text') }}
          <template v-if="packsLeft">
            {{ t('dashboard.billing.packs.left', { count: n(packsLeft) }) }}
          </template>
        </p>
        <div
          class="rv-add-choices"
          role="group"
          aria-labelledby="billing-packs"
        >
          <button
            v-for="pack in billing.packs"
            :key="pack.key"
            type="button"
            class="rv-add-choice"
            :aria-pressed="chosenPack === pack.key ? 'true' : 'false'"
            @click="chosenPack = pack.key"
          >
            <b>{{ t('dashboard.billing.packs.units', { count: n(pack.units) }) }}</b>
            <span>{{ t('dashboard.billing.packs.price', { size: t(`dashboard.billing.packs.sizes.${pack.key}`), price: pounds(pack.pricePence) }) }}</span>
          </button>
        </div>
        <p class="rv-text rv-text-s">
          {{ t('dashboard.billing.packs.vat') }}
        </p>
        <div class="rv-dash-actions">
          <button
            type="button"
            class="rv-btn rv-btn-primary"
            :aria-disabled="busy || !chosenPack ? 'true' : undefined"
            @click="buyPack"
          >
            {{ t('dashboard.billing.packs.action') }}
          </button>
        </div>
        <p
          class="rv-dash-notice"
          role="status"
        >
          <span
            v-if="packNotice"
            :class="{ 'rv-dash-done': packPaid }"
          ><span
            v-if="packPaid"
            class="rv-tag"
          >{{ t('dashboard.billing.packs.paidLabel') }}</span><span>{{ packNotice }}</span></span>
        </p>
      </section>

      <section
        class="rv-card rv-tone-card rv-span-3"
        aria-labelledby="billing-card"
      >
        <span class="rv-tag">{{ t('dashboard.billing.card.label') }}</span>
        <h2
          id="billing-card"
          class="rv-title"
        >
          {{ billing.card ? t('dashboard.billing.card.title', { brand: billing.card.brand.charAt(0).toUpperCase() + billing.card.brand.slice(1), last4: billing.card.last4 }) : t('dashboard.billing.card.none') }}
        </h2>
        <p class="rv-text rv-text-s">
          {{ billing.detailsUnavailable ? t('dashboard.billing.card.unavailable') : billing.card ? t('dashboard.billing.card.expires', { month: String(billing.card.expMonth).padStart(2, '0'), year: String(billing.card.expYear).slice(-2) }) : t('dashboard.billing.card.noneText') }}
        </p>
        <button
          v-if="!cardOpen"
          ref="cardButton"
          type="button"
          class="rv-btn rv-btn-ghost rv-dash-start"
          aria-controls="card-panel"
          :aria-expanded="cardOpen ? 'true' : 'false'"
          @click="openCard"
        >
          {{ t('dashboard.billing.card.change') }}
        </button>
        <div
          id="card-panel"
          class="rv-dash-removal"
          :hidden="!cardOpen"
        >
          <p class="rv-text rv-text-s">
            <span class="rv-tag">{{ t('dashboard.billing.card.stripeLabel') }}</span>
            {{ t('dashboard.billing.card.stripe') }}
          </p>
          <div class="rv-dash-actions">
            <button
              ref="cardFirst"
              type="button"
              class="rv-btn rv-btn-ghost"
              :aria-disabled="busy ? 'true' : undefined"
              @click="closeCard"
            >
              {{ t('dashboard.billing.card.cancel') }}
            </button>
            <button
              type="button"
              class="rv-btn rv-btn-primary"
              :aria-disabled="busy ? 'true' : undefined"
              @click="openPortal"
            >
              {{ t('dashboard.billing.card.continue') }}
            </button>
          </div>
        </div>
        <p
          class="rv-dash-notice"
          role="status"
        >
          {{ cardNotice }}
        </p>
      </section>

      <section
        class="rv-card rv-tone-special rv-span-6"
        aria-labelledby="billing-cancel"
      >
        <span class="rv-tag">{{ t('dashboard.billing.cancel.label') }}</span>
        <h2
          id="billing-cancel"
          ref="cancelHeading"
          class="rv-title"
          tabindex="-1"
        >
          {{ plan?.cancelAtPeriodEnd ? t('dashboard.billing.cancel.endsTitle', { date: day(trialling ? plan.trialEndsAt : plan.currentPeriodEnd) }) : t('dashboard.billing.cancel.title') }}
        </h2>
        <template v-if="plan?.cancelAtPeriodEnd">
          <p class="rv-text rv-text-s">
            {{ t('dashboard.billing.cancel.endsText') }}
          </p>
          <div class="rv-dash-actions">
            <button
              type="button"
              class="rv-btn rv-btn-primary"
              :aria-disabled="busy ? 'true' : undefined"
              @click="setCancel(false)"
            >
              {{ t('dashboard.billing.cancel.keep') }}
            </button>
          </div>
        </template>
        <template v-else>
          <button
            ref="howButton"
            type="button"
            class="rv-dash-textbtn"
            :aria-expanded="cancelOpen ? 'true' : 'false'"
            aria-controls="cancel-panel"
            @click="cancelOpen = !cancelOpen"
          >
            {{ t('dashboard.billing.cancel.how') }}
          </button>
          <div
            id="cancel-panel"
            class="rv-dash-removal"
            :hidden="!cancelOpen"
          >
            <p class="rv-text rv-text-s">
              {{ trialling ? t('dashboard.billing.cancel.trialText', { date: day(plan?.trialEndsAt) }) : t('dashboard.billing.cancel.text') }}
            </p>
            <div class="rv-dash-actions">
              <button
                type="button"
                class="rv-btn rv-btn-ghost"
                :aria-disabled="busy ? 'true' : undefined"
                @click="keep"
              >
                {{ t('dashboard.billing.cancel.keep') }}
              </button>
              <button
                type="button"
                class="rv-btn rv-btn-ghost rv-dash-strong"
                :aria-disabled="busy ? 'true' : undefined"
                @click="setCancel(true)"
              >
                {{ t('dashboard.billing.cancel.action') }}
              </button>
            </div>
          </div>
        </template>
        <p
          class="rv-dash-notice"
          role="status"
        >
          {{ cancelNotice }}
        </p>
      </section>

      <div
        class="rv-table-wrap rv-span-6 rv-billing-receipts"
        role="region"
        tabindex="0"
        :aria-label="t('dashboard.billing.invoices.region')"
      >
        <table class="rv-table">
          <caption class="rv-sr">
            {{ t('dashboard.billing.invoices.caption', { server }) }}
          </caption>
          <thead>
            <tr>
              <th scope="col">
                {{ t('dashboard.billing.invoices.columns.date') }}
              </th>
              <th scope="col">
                {{ t('dashboard.billing.invoices.columns.item') }}
              </th>
              <th scope="col">
                {{ t('dashboard.billing.invoices.columns.amount') }}
              </th>
              <th scope="col">
                {{ t('dashboard.billing.invoices.columns.status') }}
              </th>
              <th scope="col">
                <span class="rv-sr">{{ t('dashboard.billing.invoices.columns.receipt') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!billing.invoices.length">
              <td colspan="5">
                {{ t('dashboard.billing.invoices.none') }}
              </td>
            </tr>
            <tr
              v-for="invoice in billing.invoices"
              :key="invoice.id"
            >
              <th scope="row">
                {{ day(invoice.at) }}
              </th>
              <td>{{ t(`dashboard.billing.invoices.${invoice.kind === 'pack' ? 'pack' : 'plan'}`) }}</td>
              <td>{{ pounds(invoice.amountPence) }}</td>
              <td>{{ invoiceStatus(invoice) }}</td>
              <td>
                <a
                  v-if="invoice.receiptUrl"
                  :href="invoice.receiptUrl"
                  rel="noopener noreferrer"
                  :aria-label="t('dashboard.billing.invoices.receiptFor', { date: day(invoice.at) })"
                >{{ t('dashboard.billing.invoices.receipt') }}</a>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="rv-dash-files-note rv-span-6">
        {{ t('dashboard.billing.invoices.vat') }}
      </p>
    </div>
  </DashboardShell>
</template>
