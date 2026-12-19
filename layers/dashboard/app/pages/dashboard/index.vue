<!-- Boards: Site-Citation-Dashboard-Live and -Live-Phone, Overview tab (hosted build plan D1) -->
<script setup lang="ts">
const { t, n } = useI18n()
const localePath = useLocalePath()
const { isBuilt } = useSiteLinks()
const { selectedId, tabLink } = useDashboard()
const billingLink = computed(() => localePath(tabLink('/dashboard/billing')))
const { overview, failed } = useServerOverview(selectedId)

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const date = (iso: string | null | undefined) => (iso ? dateFormat.format(new Date(iso)) : '')
const time = (iso: string) => timeFormat.format(new Date(iso))
const pounds = (pence: number) => `£${pence % 100 === 0 ? pence / 100 : (pence / 100).toFixed(2)}`

// The plan a server over its member limit borrows the allowance of while in grace.
const NEXT_PLAN: Record<string, string> = { small: 'medium', medium: 'large' }

// A report older than this counts as the bot having gone quiet.
const SILENT_MS = 75 * 60 * 1000

const plan = computed(() => overview.value?.plan ?? null)
const planName = computed(() => (plan.value ? t(`dashboard.plans.${plan.value.key}`) : ''))
const planWhen = computed(() => {
  const p = plan.value
  if (!p) return ''
  if (p.status === 'trialing' && p.trialEndsAt) return t('dashboard.overview.plan.trial', { date: date(p.trialEndsAt) })
  if (!p.currentPeriodEnd) return ''
  return t(`dashboard.overview.plan.${p.cancelAtPeriodEnd ? 'ends' : 'renews'}`, { date: date(p.currentPeriodEnd) })
})

const usage = computed(() => {
  const o = overview.value
  if (!o) return null
  const { allowance, allowanceUsed, byMethod } = o.period
  const percent = allowance ? Math.min(100, Math.round((allowanceUsed / allowance) * 100)) : 0
  return {
    used: t('dashboard.overview.usage.used', { used: n(allowanceUsed), allowance: n(allowance) }),
    percent,
    meter: t('dashboard.overview.usage.meter', { percent }),
    breakdown: t('dashboard.overview.usage.breakdown', {
      gate: n(byMethod.gate), full: n(byMethod.full), edit: n(byMethod.edit), packs: n(o.packsLeft), date: date(o.period.end),
    }),
  }
})

const screening = computed(() => {
  const health = overview.value?.health
  if (!health) return { state: 'waiting', line: t('dashboard.overview.screening.none') }
  const silent = Date.now() - new Date(health.measuredAt).getTime() > SILENT_MS
  return {
    state: silent ? 'silent' : 'working',
    line: health.lastBatchAt ? t('dashboard.overview.screening.last', { time: time(health.lastBatchAt) }) : t('dashboard.overview.screening.none'),
  }
})

const overLimit = computed(() => {
  const o = overview.value
  if (!o?.graceEndsAt || !o.plan) return null
  return {
    title: t('dashboard.overview.limit.title', { server: o.server.name, limit: n(o.plan.memberLimit) }),
    text: t('dashboard.overview.limit.text', { plan: planName.value, next: t(`dashboard.plans.${NEXT_PLAN[o.plan.key] ?? o.plan.key}`), date: date(o.graceEndsAt) }),
  }
})

const help = computed(() => [
  { key: 'docs', to: '/docs' },
  { key: 'support', to: '/support' },
  { key: 'status', to: '/status' },
].filter(link => isBuilt(link.to)))
</script>

<template>
  <DashboardShell :title="t('dashboard.tabs.overview')">
    <p
      v-if="failed"
      class="rv-intro"
      role="alert"
    >
      {{ t(failed === 403 ? 'dashboard.state.notManager' : 'dashboard.state.error') }}
    </p>
    <p
      v-else-if="!overview"
      class="rv-intro"
    >
      {{ t('dashboard.state.loading') }}
    </p>
    <div
      v-else
      class="rv-grid"
    >
      <div
        v-if="overLimit"
        class="rv-card rv-tone-ink rv-span-6"
      >
        <span class="rv-tag">{{ t('dashboard.overview.limit.label') }}</span>
        <h2 class="rv-title">
          {{ overLimit.title }}
        </h2>
        <p class="rv-text">
          {{ overLimit.text }}
        </p>
        <div class="rv-dash-actions">
          <NuxtLink
            class="rv-btn rv-btn-primary"
            :to="billingLink"
          >
            {{ t('dashboard.overview.limit.action') }}
          </NuxtLink>
          <NuxtLink
            v-if="isBuilt('/pricing')"
            class="rv-btn rv-btn-ghost"
            :to="localePath('/pricing')"
          >
            {{ t('dashboard.overview.limit.link') }}
          </NuxtLink>
        </div>
      </div>

      <div class="rv-card rv-tone-accent rv-span-3">
        <span class="rv-tag">{{ t('dashboard.overview.plan.label') }}</span>
        <template v-if="plan">
          <h2 class="rv-title rv-title-xl">
            {{ planName }}
          </h2>
          <p class="rv-text">
            {{ t('dashboard.overview.plan.price', { price: pounds(plan.monthlyPricePence) }) }}<template v-if="planWhen">
              · {{ planWhen }}
            </template>
          </p>
          <NuxtLink
            class="rv-btn rv-btn-ghost rv-dash-start"
            :to="billingLink"
          >
            {{ t('dashboard.overview.plan.action') }}
          </NuxtLink>
        </template>
        <template v-else>
          <h2 class="rv-title rv-title-xl">
            {{ t('dashboard.overview.plan.none') }}
          </h2>
          <p class="rv-text">
            {{ t('dashboard.overview.plan.noneText') }}
          </p>
        </template>
      </div>

      <div
        v-if="usage"
        class="rv-card rv-tone-card rv-span-3"
      >
        <span class="rv-tag">{{ t('dashboard.overview.usage.label') }}</span>
        <h2 class="rv-title rv-title-xl">
          {{ usage.used }}
        </h2>
        <div
          class="rv-meter"
          role="img"
          :aria-label="usage.meter"
        >
          <span :style="{ width: `${usage.percent}%` }" />
        </div>
        <p class="rv-text rv-text-s">
          {{ usage.breakdown }}
        </p>
        <NuxtLink
          v-if="plan"
          class="rv-btn rv-btn-ghost rv-dash-start"
          :to="billingLink"
        >
          {{ t('dashboard.overview.usage.action') }}
        </NuxtLink>
      </div>

      <div class="rv-card rv-tone-special rv-span-2">
        <span class="rv-tag">{{ t('dashboard.overview.settings.label') }}</span>
        <h2 class="rv-title">
          {{ t('dashboard.overview.settings.title') }}
        </h2>
        <i18n-t
          keypath="dashboard.overview.settings.text"
          tag="p"
          class="rv-text rv-text-s"
          scope="global"
        >
          <template #command>
            <code class="rv-code-inline">/config set</code>
          </template>
        </i18n-t>
      </div>

      <div class="rv-card rv-tone-tint rv-span-2">
        <span class="rv-tag">{{ t('dashboard.overview.screening.label') }}</span>
        <h2 class="rv-title">
          {{ t(`dashboard.overview.screening.${screening.state}`) }}
        </h2>
        <p class="rv-text rv-text-s">
          {{ screening.line }}
        </p>
      </div>

      <div
        v-if="help.length"
        class="rv-card rv-tone-card rv-span-2 rv-dash-help"
      >
        <span class="rv-tag">{{ t('dashboard.overview.help.label') }}</span>
        <NuxtLink
          v-for="link in help"
          :key="link.key"
          :to="localePath(link.to)"
        >
          {{ t(`dashboard.overview.help.${link.key}`) }}
        </NuxtLink>
      </div>
    </div>
  </DashboardShell>
</template>
