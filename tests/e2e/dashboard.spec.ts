import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

// The dashboard pages render in the browser from /api. Signing in needs Discord, so these tests answer the
// dashboard's own API calls in the browser; the routes themselves have their own tests.

const guild = '123456789012345678'
const other = '223456789012345678'
const hourAgo = () => new Date(Date.now() - 60 * 60 * 1000).toISOString()

const servers = [
  { id: guild, name: 'The Reading Room', state: 'active', approximateMemberCount: 5240, plan: 'small' },
  { id: other, name: 'Night Owls', state: 'onboarding', approximateMemberCount: null, plan: null },
]

function overviewFor(id: string) {
  const now = new Date().toISOString()
  if (id === other) {
    return {
      server: { id: other, name: 'Night Owls', state: 'onboarding', approximateMemberCount: null },
      plan: null, graceEndsAt: null, limitedFrom: null,
      period: { start: now, end: '2027-02-04T00:00:00.000Z', allowance: 0, allowanceUsed: 0, byMethod: { gate: 0, full: 0, edit: 0 } },
      packsLeft: 0, health: null,
    }
  }
  return {
    server: { id: guild, name: 'The Reading Room', state: 'active', approximateMemberCount: 5240 },
    plan: { key: 'small', memberLimit: 5000, monthlyPricePence: 900, status: 'active', trialEndsAt: null, currentPeriodEnd: '2027-02-04T00:00:00.000Z', cancelAtPeriodEnd: false },
    graceEndsAt: '2027-02-10T00:00:00.000Z', limitedFrom: null,
    period: { start: now, end: '2027-02-04T00:00:00.000Z', allowance: 250000, allowanceUsed: 205000, byMethod: { gate: 180000, full: 24000, edit: 1000 } },
    packsLeft: 5000,
    health: { gatewayConnected: true, lastBatchAt: hourAgo(), lastReviewAt: null, measuredAt: now },
  }
}

async function signedIn(page: Page) {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { signedIn: true, user: { id: '1', name: 'Matt' } } }))
  await page.route('**/api/servers', route => route.fulfill({ json: { servers } }))
  await page.route(/\/api\/servers\/(\d+)\/overview$/, (route) => {
    const id = /servers\/(\d+)\/overview/.exec(route.request().url())![1]!
    return route.fulfill({ json: overviewFor(id) })
  })
}

test('signed out, the dashboard asks the person to sign in with Discord', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Overview')
  const signIn = page.getByRole('link', { name: 'Sign in with Discord' })
  await expect(signIn).toHaveAttribute('href', '/api/auth/discord?returnTo=%2Fdashboard')
  await expect(page.getByRole('navigation', { name: 'Dashboard' })).toHaveCount(0)
})

test('the dashboard is kept out of search', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
})

test('the overview shows the plan, this period\'s screened messages and screening', async ({ page }) => {
  await signedIn(page)
  await page.goto('/dashboard')
  await expect(page.getByText('Signed in with Discord as Matt')).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Community', exact: true })).toBeVisible()
  await expect(page.getByText('£9 a month, plus VAT where it applies · renews 4 February 2027', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: '205,000 of 250,000 used' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'About 82 per cent used' })).toBeVisible()
  await expect(page.getByText(/^Gate 180,000 · full checks 24,000 · edits 1,000\. Resets on 4 February 2027\. Packs left: 5,000 messages\. If the allowance, packs and any pay-as-you-go budget all run out/)).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Working' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'The Reading Room has passed 5,000 members' })).toBeVisible()
  await expect(page.getByText(/your screened-message allowance is Community Plus's/)).toBeVisible()
  await expect(page.locator('main').getByRole('status')).toHaveText('Showing The Reading Room.')
})

test('the server switcher changes server, and the choice follows to Status', async ({ page }) => {
  await signedIn(page)
  await page.goto('/dashboard')
  const switcher = page.getByRole('button', { name: /^server / })
  await expect(switcher).toHaveAccessibleName('server The Reading Room')
  await expect(switcher).toHaveAttribute('aria-expanded', 'false')
  await switcher.click()
  await expect(switcher).toHaveAttribute('aria-expanded', 'true')
  await page.getByRole('group', { name: 'Choose a server' }).getByRole('button', { name: /Night Owls/ }).click()
  await expect(switcher).toHaveAttribute('aria-expanded', 'false')
  await expect(switcher).toBeFocused()
  await expect(switcher).toHaveAccessibleName('server Night Owls')
  await expect(page).toHaveURL(new RegExp(`/dashboard\\?server=${other}$`))
  await expect(page.getByRole('heading', { level: 2, name: 'No plan yet' })).toBeVisible()

  const tabs = page.getByRole('navigation', { name: 'Dashboard' })
  await expect(tabs.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page')
  await tabs.getByRole('link', { name: 'Status' }).click()
  await expect(page).toHaveURL(new RegExp(`/dashboard/status\\?server=${other}$`))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Status')
  await expect(page.getByText('Reeve hasn\'t reported from this server yet.')).toBeVisible()
})

test('Status lists the connection, screening and review in words', async ({ page }) => {
  await signedIn(page)
  await page.goto(`/dashboard/status?server=${guild}`)
  const rows = page.getByRole('list').filter({ hasText: 'Discord connection' }).getByRole('listitem')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('Reeve is connected to The Reading Room.')
  await expect(rows.nth(0)).toContainText('connected')
  await expect(rows.nth(1)).toContainText('Message screening')
  await expect(rows.nth(2)).toContainText('No review yet.')
  await expect(page.getByRole('link', { name: 'Status for all of Reeve' })).toHaveAttribute('href', '/status')
})
