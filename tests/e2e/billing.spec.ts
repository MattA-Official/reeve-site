import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

// The Billing tab and the Stripe path through Add Reeve. Signing in needs Discord and paying needs Stripe,
// so these tests answer the dashboard's own API calls in the browser; the routes have their own tests.

const guild = '123456789012345678'
const other = '223456789012345678'

const servers = [
  { id: guild, name: 'The Reading Room', state: 'active', approximateMemberCount: 5240, plan: 'small' },
  { id: other, name: 'Night Owls', state: 'onboarding', approximateMemberCount: null, plan: null },
]

const plans = [
  { key: 'small', memberLimit: 5000, monthlyUnits: 250000, monthlyPricePence: 1100 },
  { key: 'medium', memberLimit: 25000, monthlyUnits: 1000000, monthlyPricePence: 2900 },
  { key: 'large', memberLimit: null, monthlyUnits: 2000000, monthlyPricePence: 5900 },
]

const packs = [
  { key: 'small', units: 100000, pricePence: 300 },
  { key: 'medium', units: 500000, pricePence: 1300 },
  { key: 'large', units: 2000000, pricePence: 4800 },
]

function billing(overrides: Record<string, unknown> = {}) {
  return {
    paymentOpen: true,
    isPayer: true,
    plan: { key: 'small', monthlyPricePence: 1100, monthlyUnits: 250000, status: 'active', live: true, trialEndsAt: null, currentPeriodEnd: '2027-02-04T00:00:00.000Z', cancelAtPeriodEnd: false },
    plans,
    packs,
    packsLeft: [{ unitsBought: 100000, unitsLeft: 5000, expiresAt: '2027-12-01T00:00:00.000Z' }],
    card: { brand: 'visa', last4: '4242', expMonth: 8, expYear: 2028 },
    invoices: [
      { id: 'in_2', at: '2027-01-04T10:00:00.000Z', kind: 'plan', amountPence: 1100, status: 'paid', receiptUrl: 'https://invoice.stripe.com/i/test_2' },
      { id: 'in_1', at: '2026-12-20T10:00:00.000Z', kind: 'pack', amountPence: 300, status: 'paid', receiptUrl: 'https://invoice.stripe.com/i/test_1' },
    ],
    detailsUnavailable: false,
    ...overrides,
  }
}

async function signedIn(page: Page, answer: () => object = () => billing()) {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { signedIn: true, user: { id: '1', name: 'Matt' } } }))
  await page.route('**/api/servers', route => route.fulfill({ json: { servers } }))
  await page.route(/\/api\/servers\/\d+\/billing$/, route => route.fulfill({ json: answer() }))
}

test('Billing shows the plan, top-ups, card, cancelling and receipts', async ({ page }) => {
  await signedIn(page)
  await page.goto('/dashboard/billing')
  const main = page.getByRole('main')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Billing')
  await expect(page.getByRole('navigation', { name: 'Dashboard' }).getByRole('link', { name: 'Billing' })).toHaveAttribute('aria-current', 'page')

  await expect(main.getByRole('heading', { level: 2, name: 'Change plan for The Reading Room' })).toBeVisible()
  await expect(main.getByRole('button', { name: /^Community(?! Plus)/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(main.getByRole('button', { name: /^Community(?! Plus)/ })).toContainText('Current plan')
  await expect(main.getByText('This is The Reading Room\'s plan now.')).toBeVisible()
  await expect(main.getByRole('button', { name: 'Confirm change' })).toHaveAttribute('aria-disabled', 'true')

  await expect(main.getByRole('heading', { level: 2, name: 'Top up The Reading Room' })).toBeVisible()
  await expect(main.getByText('Prices exclude VAT, which is added at checkout where it applies.')).toBeVisible()
  await expect(main.getByText(/Packs left: 5,000 screened messages\./)).toBeVisible()
  await expect(main.getByRole('button', { name: /100,000 screened messages/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(main.getByRole('button', { name: /500,000 screened messages/ })).toContainText('Medium · £13')

  await expect(main.getByRole('heading', { level: 2, name: 'Visa ending 4242' })).toBeVisible()
  await expect(main.getByText(/^Expires 08\/28\./)).toBeVisible()

  await expect(main.getByRole('heading', { level: 2, name: 'Cancel your subscription' })).toBeVisible()

  const receipts = main.getByRole('region', { name: 'Receipts' }).getByRole('table')
  await expect(receipts.getByRole('row')).toHaveCount(3)
  await expect(receipts.getByRole('row').nth(1)).toContainText('4 January 2027')
  await expect(receipts.getByRole('row').nth(1)).toContainText('Monthly plan')
  await expect(receipts.getByRole('row').nth(1)).toContainText('£11')
  await expect(receipts.getByRole('row').nth(1)).toContainText('Paid')
  await expect(receipts.getByRole('row').nth(2)).toContainText('Message pack')
  await expect(receipts.getByRole('link', { name: 'Receipt for 4 January 2027' })).toHaveAttribute('href', 'https://invoice.stripe.com/i/test_2')
  await expect(main.getByText('Prices exclude VAT, which is added where it applies and shown on each receipt.')).toBeVisible()
})

test('Billing changes the plan and says what it costs first', async ({ page }) => {
  await signedIn(page)
  let posted: unknown = null
  await page.route(/\/api\/servers\/\d+\/billing\/plan$/, (route) => {
    posted = route.request().postDataJSON()
    return route.fulfill({ status: 202, json: { changed: true } })
  })
  await page.goto('/dashboard/billing')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: /Organisation/ }).click()
  await expect(main.getByRole('button', { name: /Organisation/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(main.getByText(/Stripe works out the difference for the rest of this billing month.*Organisation is £59 a month, plus VAT where it applies\./)).toBeVisible()
  await main.getByRole('button', { name: 'Confirm change' }).click()
  await expect(main.getByRole('status').filter({ hasText: 'The Reading Room is moving to Organisation. It can take a minute to show here.' })).toContainText('done')
  expect(posted).toEqual({ plan: 'large' })
})

test('Billing warns before a plan smaller than the server', async ({ page }) => {
  await signedIn(page, () => billing({ plan: { ...billing().plan, key: 'medium', monthlyPricePence: 2900 } }))
  await page.goto('/dashboard/billing')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: /^Community(?! Plus)/ }).click()
  await expect(main.getByText('The Reading Room has about 5,240 members, over Community\'s limit of 5,000, so a 30-day grace period would start within a day.')).toBeVisible()
})

test('Billing sends people to Stripe to top up and to change the card', async ({ page }) => {
  await signedIn(page)
  const asked: { path: string, body: unknown }[] = []
  await page.route(/\/api\/servers\/\d+\/billing\/(packs|portal)$/, (route) => {
    const path = /billing\/(\w+)$/.exec(route.request().url())![1]!
    asked.push({ path, body: route.request().postDataJSON() })
    return route.fulfill({ json: { url: `/dashboard/billing?server=${guild}&stripe=${path}` } })
  })
  await page.goto('/dashboard/billing')
  const main = page.getByRole('main')

  await main.getByRole('button', { name: /500,000 screened messages/ }).click()
  await main.getByRole('button', { name: 'Continue to payment' }).click()
  await page.waitForURL(/stripe=packs/)
  expect(asked[0]).toEqual({ path: 'packs', body: { pack: 'medium' } })

  await page.goto('/dashboard/billing')
  const change = main.getByRole('button', { name: 'Change card' })
  await expect(change).toHaveAttribute('aria-expanded', 'false')
  await change.click()
  await expect(main.getByText(/You change your card on Stripe's own secure page/)).toBeVisible()
  await expect(main.getByRole('button', { name: 'Keep current card' })).toBeFocused()
  await main.getByRole('button', { name: 'Keep current card' }).click()
  await expect(main.getByRole('button', { name: 'Change card' })).toBeFocused()
  await main.getByRole('button', { name: 'Change card' }).click()
  await main.getByRole('button', { name: 'Continue to Stripe' }).click()
  await page.waitForURL(/stripe=portal/)
  expect(asked[1]).toEqual({ path: 'portal', body: {} })
})

test('Billing says thanks after a top-up, once', async ({ page }) => {
  await signedIn(page)
  await page.goto(`/dashboard/billing?server=${guild}&paid=pack`)
  await expect(page.getByRole('main').getByText(/^Thanks\. The screened messages are added once Stripe confirms the payment/)).toBeVisible()
  await expect(page).not.toHaveURL(/paid=/)
})

test('Billing cancels at the end of the period, and takes it back', async ({ page }) => {
  let cancelling = false
  await signedIn(page, () => billing({ plan: { ...billing().plan, cancelAtPeriodEnd: cancelling } }))
  const asked: unknown[] = []
  await page.route(/\/api\/servers\/\d+\/billing\/cancel$/, (route) => {
    const body = route.request().postDataJSON() as { cancel: boolean }
    asked.push(body)
    cancelling = body.cancel
    return route.fulfill({ status: 202, json: { cancelAtPeriodEnd: body.cancel, endsAt: '2027-02-04T00:00:00.000Z' } })
  })
  await page.goto('/dashboard/billing')
  const main = page.getByRole('main')
  const how = main.getByRole('button', { name: 'What happens if we cancel?' })
  await how.click()
  await expect(how).toHaveAttribute('aria-expanded', 'true')
  await expect(main.getByText(/^You keep Reeve until the end of the paid period\./)).toBeVisible()
  await main.getByRole('button', { name: 'Keep my plan' }).click()
  await expect(how).toBeFocused()
  await expect(how).toHaveAttribute('aria-expanded', 'false')

  await how.click()
  await main.getByRole('button', { name: 'Cancel subscription' }).click()
  await expect(main.getByText('Cancelled. Reeve keeps working until 4 February 2027. It can take a minute to show here.')).toBeVisible()
  await expect(main.getByRole('heading', { level: 2, name: 'Cancel your subscription' })).toBeFocused()
  // The page reloads once Stripe's webhook has had time to land; focus stays on the heading.
  const ends = main.getByRole('heading', { level: 2, name: 'Your plan ends on 4 February 2027' })
  await expect(ends).toBeVisible()
  await expect(ends).toBeFocused()
  await main.getByRole('button', { name: 'Keep my plan' }).click()
  await expect(main.getByText('Your plan carries on. It can take a minute to show here.')).toBeVisible()
  expect(asked).toEqual([{ cancel: true }, { cancel: false }])
})

test('Billing shows Stripe\'s refusal in words', async ({ page }) => {
  await signedIn(page)
  await page.route(/\/api\/servers\/\d+\/billing\/plan$/, route => route.fulfill({ status: 409, json: { statusCode: 409, data: { error: 'price_mismatch' } } }))
  await page.goto('/dashboard/billing')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: /Organisation/ }).click()
  await main.getByRole('button', { name: 'Confirm change' }).click()
  await expect(main.getByText('The price has changed since this page loaded, so nothing was charged. Reload the page and try again.')).toBeVisible()
})

test('Billing tells other managers who pays, and says when payments are closed', async ({ page }) => {
  let answer = billing({ isPayer: false, card: null, invoices: [] })
  await signedIn(page, () => answer)
  await page.goto('/dashboard/billing')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 2, name: 'Billing is handled by the person who added Reeve' })).toBeVisible()
  await expect(main.getByRole('button', { name: 'Confirm change' })).toHaveCount(0)

  answer = billing({ paymentOpen: false })
  await page.reload()
  await expect(main.getByRole('heading', { level: 2, name: 'Payments aren\'t open yet' })).toBeVisible()
})

test('Billing offers a plan to a server without one', async ({ page }) => {
  await signedIn(page, () => billing({ plan: null, card: null, invoices: [], packsLeft: [] }))
  await page.goto('/dashboard/billing')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 2, name: 'The Reading Room has no plan yet' })).toBeVisible()
  await expect(main.getByRole('link', { name: 'Choose a plan' })).toHaveAttribute('href', `/dashboard/add?server=${guild}`)
})

function offer(trial = true) {
  return {
    servers: [{ id: guild, name: 'The Reading Room', hasReeve: true }, { id: other, name: 'Night Owls', hasReeve: false, trial }],
    plans,
    paymentOpen: true,
  }
}

test('Add Reeve with payments open sends people to Stripe after the trial summary', async ({ page }) => {
  await signedIn(page)
  let posted: unknown = null
  await page.route('**/api/sign-up', (route) => {
    if (route.request().method() === 'POST') {
      posted = route.request().postDataJSON()
      return route.fulfill({ status: 201, json: { checkoutUrl: `/dashboard/add?server=${other}&stripe=checkout` } })
    }
    return route.fulfill({ json: offer() })
  })
  await page.goto('/dashboard/add')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: /Night Owls/ }).click()
  await main.getByRole('button', { name: 'Continue to plan' }).click()
  await main.getByRole('button', { name: /Organisation/ }).click()
  await main.getByRole('button', { name: 'Continue to payment' }).click()

  await expect(main.getByText('after the trial', { exact: true })).toBeVisible()
  await expect(main.getByText('£59 a month, plus VAT where it applies')).toBeVisible()
  await expect(main.getByText('first payment', { exact: true })).toBeVisible()
  await expect(main.getByText(/^You won't be charged until the trial ends\./)).toBeVisible()
  await expect(main.getByText(/Next you add your card on Stripe's own secure page/)).toBeVisible()
  await main.getByRole('button', { name: 'Continue to Stripe' }).click()
  await page.waitForURL(/stripe=checkout/)
  expect(posted).toEqual({ guild: other, plan: 'large' })
})

test('Add Reeve says the first payment is today when the server has had its trial', async ({ page }) => {
  await signedIn(page)
  await page.route('**/api/sign-up', route => route.fulfill({ json: offer(false) }))
  await page.goto('/dashboard/add')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: /Night Owls/ }).click()
  await main.getByRole('button', { name: 'Continue to plan' }).click()
  await main.getByRole('button', { name: 'Continue to payment' }).click()
  await expect(main.getByText('monthly', { exact: true })).toBeVisible()
  await expect(main.getByText('today', { exact: true })).toBeVisible()
  await expect(main.getByText('This server has had a free trial before, so the first payment is taken today.')).toBeVisible()
})

test('Add Reeve finishes the checkout on coming back from Stripe, then gives the install link', async ({ page }) => {
  await signedIn(page)
  let completed: unknown = null
  await page.route('**/api/sign-up', route => route.fulfill({ json: offer() }))
  await page.route('**/api/sign-up/complete', (route) => {
    completed = route.request().postDataJSON()
    return route.fulfill({ json: { installUrl: `https://discord.com/oauth2/authorize?client_id=1&guild_id=${other}` } })
  })
  await page.goto(`/dashboard/add?server=${other}&checkout=cs_test_123`)
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 2, name: 'Last step: add Reeve to Night Owls' })).toBeFocused()
  await expect(main.getByText('trial started')).toBeVisible()
  await expect(main.getByRole('link', { name: 'Add to Discord' })).toHaveAttribute('href', /guild_id=223456789012345678/)
  expect(completed).toEqual({ guild: other, session: 'cs_test_123' })
  await expect(page).not.toHaveURL(/checkout=/)
})

test('Add Reeve says nothing was charged when someone leaves Stripe', async ({ page }) => {
  await signedIn(page)
  await page.route('**/api/sign-up', route => route.fulfill({ json: offer() }))
  await page.goto(`/dashboard/add?server=${other}&plan=medium&cancelled=1`)
  const main = page.getByRole('main')
  await expect(main.getByText('You left Stripe before finishing, so nothing was charged.')).toBeVisible()
  await expect(main.getByText('Community Plus', { exact: true })).toBeVisible()
  await expect(main.getByRole('button', { name: 'Continue to Stripe' })).toBeVisible()
  await expect(page).not.toHaveURL(/cancelled=/)
})

test('Add Reeve checks the same payment again, rather than starting another, when Stripe hasn\'t confirmed it', async ({ page }) => {
  await signedIn(page)
  let posts = 0
  const completes: unknown[] = []
  await page.route('**/api/sign-up', (route) => {
    if (route.request().method() === 'POST') posts++
    return route.fulfill({ json: offer() })
  })
  await page.route('**/api/sign-up/complete', (route) => {
    completes.push(route.request().postDataJSON())
    return completes.length === 1
      ? route.fulfill({ status: 409, json: { statusCode: 409, data: { error: 'session_open' } } })
      : route.fulfill({ json: { installUrl: `https://discord.com/oauth2/authorize?client_id=1&guild_id=${other}` } })
  })
  await page.goto(`/dashboard/add?server=${other}&checkout=cs_test_123`)
  const main = page.getByRole('main')
  await expect(main.getByRole('alert')).toHaveText('Stripe hasn\'t confirmed this payment yet, so Reeve isn\'t set up. Check the payment again in a minute.')
  await main.getByRole('button', { name: 'Check the payment again' }).click()
  await expect(main.getByRole('heading', { level: 2, name: 'Last step: add Reeve to Night Owls' })).toBeFocused()
  expect(completes).toEqual([{ guild: other, session: 'cs_test_123' }, { guild: other, session: 'cs_test_123' }])
  expect(posts).toBe(0)
})

test('Billing fits the screen without scrolling sideways', async ({ page }) => {
  await signedIn(page)
  await page.goto('/dashboard/billing')
  await expect(page.getByRole('main').getByRole('heading', { level: 2, name: 'Visa ending 4242' })).toBeVisible()
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(sideways).toBeLessThanOrEqual(0)
})
