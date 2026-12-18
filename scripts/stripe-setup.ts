// Sets up Reeve's catalogue in a Stripe account (hosted build plan B1): a product and a monthly price for
// each plan, a product and a one-off price for each message pack, each price found by its lookup key.
// Optionally the webhook endpoint and a customer portal configuration too. Safe to run again: what already
// matches is left alone, and a price whose amount changed gets a new price that takes over the lookup key.
//
//   STRIPE_SECRET_KEY=sk_test_... bun scripts/stripe-setup.ts [--webhook https://<site>/api/stripe/webhook] [--portal https://<site>/dashboard/billing]
//
// Test keys only, unless --live is given. The key is read from the environment and never printed. A new
// webhook endpoint's signing secret is printed once: set it as the Worker secret NUXT_STRIPE_WEBHOOK_SECRET.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CURRENCY, DRAFT_PACKS, packLookupKey, planLookupKey } from '../server/utils/billing'
import { DRAFT_PLANS } from '../server/utils/plans'
import type { StripeCall, StripeList, StripePrice } from '../server/utils/stripe'
import { STRIPE_API_VERSION, stripeClient } from '../server/utils/stripe'
import { HANDLED_EVENTS } from '../server/utils/stripe-webhook'

interface Product { id: string, name: string, metadata: Record<string, string> }

const args = process.argv.slice(2)
const option = (name: string) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const key = process.env.STRIPE_SECRET_KEY ?? ''
if (!key) throw new Error('Set STRIPE_SECRET_KEY')
if (!key.startsWith('sk_test_') && !key.startsWith('rk_test_') && !args.includes('--live')) throw new Error('Not a test key. Pass --live to set up live mode on purpose.')

// Names as the site shows them, from the locale file, so Stripe's pages and receipts match the dashboard.
const locale = JSON.parse(readFileSync(resolve(import.meta.dirname, '../i18n/locales/en-GB.json'), 'utf8')) as {
  dashboard: { plans: Record<string, string>, billing: { product: { plan: string, pack: string } } }
}
const numbers = new Intl.NumberFormat('en-GB')
const planName = (plan: string) => locale.dashboard.billing.product.plan.replace('{plan}', locale.dashboard.plans[plan] ?? plan)
const packName = (units: number) => locale.dashboard.billing.product.pack.replace('{count}', numbers.format(units))

const call: StripeCall = stripeClient(key)

async function findProduct(reeveKey: string): Promise<Product | null> {
  const found = await call<{ data: Product[] }>({ method: 'GET', path: '/v1/products/search', params: { query: `metadata['reeve_key']:'${reeveKey}'` } })
  return found.data[0] ?? null
}

async function ensureProduct(reeveKey: string, name: string): Promise<Product> {
  const existing = await findProduct(reeveKey)
  if (existing) {
    if (existing.name !== name) await call({ method: 'POST', path: `/v1/products/${existing.id}`, params: { name } })
    return existing
  }
  return call<Product>({ method: 'POST', path: '/v1/products', params: { name, metadata: { reeve_key: reeveKey } }, idempotencyKey: `reeve-product-${reeveKey}` })
}

async function ensurePrice(product: Product, lookupKey: string, pence: number, monthly: boolean): Promise<StripePrice> {
  const list = await call<StripeList<StripePrice>>({ method: 'GET', path: '/v1/prices', params: { lookup_keys: [lookupKey], active: true } })
  const current = list.data[0]
  const matches = current && current.unit_amount === pence && current.currency === CURRENCY
    && (monthly ? current.recurring?.interval === 'month' && current.recurring.interval_count === 1 : current.recurring === null)
  if (matches) return current
  const price = await call<StripePrice>({
    method: 'POST',
    path: '/v1/prices',
    params: {
      product: product.id,
      currency: CURRENCY,
      unit_amount: pence,
      recurring: monthly ? { interval: 'month' } : undefined,
      // VAT is added on top where it applies, never taken out of the price shown.
      tax_behavior: 'exclusive',
      lookup_key: lookupKey,
      transfer_lookup_key: true,
    },
  })
  if (current) await call({ method: 'POST', path: `/v1/prices/${current.id}`, params: { active: false } })
  return price
}

for (const plan of DRAFT_PLANS) {
  const product = await ensureProduct(`plan_${plan.key}`, planName(plan.key))
  const price = await ensurePrice(product, planLookupKey(plan.key), plan.monthlyPricePence, true)
  console.log(`plan ${plan.key}: ${price.id} (${planLookupKey(plan.key)})`)
}
for (const pack of DRAFT_PACKS) {
  const product = await ensureProduct(`pack_${pack.key}`, packName(pack.units))
  const price = await ensurePrice(product, packLookupKey(pack.key), pack.pricePence, false)
  console.log(`pack ${pack.key}: ${price.id} (${packLookupKey(pack.key)})`)
}

const webhookUrl = option('--webhook')
if (webhookUrl) {
  const endpoints = await call<StripeList<{ id: string, url: string }>>({ method: 'GET', path: '/v1/webhook_endpoints', params: { limit: 100 } })
  const existing = endpoints.data.find(endpoint => endpoint.url === webhookUrl)
  if (existing) {
    await call({ method: 'POST', path: `/v1/webhook_endpoints/${existing.id}`, params: { enabled_events: [...HANDLED_EVENTS] } })
    console.log(`webhook ${existing.id}: events updated; its signing secret is unchanged`)
  }
  else {
    const created = await call<{ id: string, secret: string }>({
      method: 'POST',
      path: '/v1/webhook_endpoints',
      params: { url: webhookUrl, enabled_events: [...HANDLED_EVENTS], api_version: STRIPE_API_VERSION },
    })
    // Printed once, for the Worker secret. Stripe shows it again in its dashboard.
    console.log(`webhook ${created.id}: set NUXT_STRIPE_WEBHOOK_SECRET to ${created.secret}`)
  }
}

const portalReturn = option('--portal')
if (portalReturn) {
  // The card and invoices only. Plan changes and cancelling are on Reeve's Billing tab, which checks prices
  // against what it shows.
  const portal = await call<{ id: string }>({
    method: 'POST',
    path: '/v1/billing_portal/configurations',
    params: {
      default_return_url: portalReturn,
      features: {
        payment_method_update: { enabled: true },
        invoice_history: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ['email', 'address', 'tax_id'] },
        subscription_cancel: { enabled: false },
        subscription_update: { enabled: false },
      },
    },
  })
  console.log(`portal ${portal.id}: set NUXT_STRIPE_PORTAL_CONFIGURATION to it`)
}
