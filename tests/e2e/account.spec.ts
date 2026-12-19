import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { gotoHydrated } from './hydrated'

// The Your account page: deleting your own dashboard account. Signing in needs Discord, so these tests
// answer the dashboard's own API calls in the browser; the erasure itself has unit tests.

const guild = '123456789012345678'
const servers = [{ id: guild, name: 'The Reading Room', state: 'active', approximateMemberCount: 5240, plan: 'small' }]

async function signedIn(page: Page, runningPlans: object[] = []) {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { signedIn: true, user: { id: '1', name: 'Matt' } } }))
  await page.route('**/api/servers', route => route.fulfill({ json: { servers } }))
  await page.route('**/api/account', route => route.fulfill({ json: { runningPlans } }))
}

test('the dashboard links to Your account, which deletes the account after a second step', async ({ page }) => {
  await signedIn(page)
  let erased = 0
  await page.route('**/api/account/erasure', (route) => {
    erased += 1
    return route.fulfill({ status: 204 })
  })
  await gotoHydrated(page, '/dashboard')
  await page.getByRole('link', { name: 'Your account' }).click()
  await expect(page).toHaveURL(/\/dashboard\/account$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your account')
  // About the person, not a server: no server switcher or tabs.
  await expect(page.getByRole('navigation', { name: 'Dashboard' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Back to the dashboard' })).toBeVisible()

  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 2, name: 'What your account holds' })).toBeVisible()
  await expect(main.getByRole('heading', { level: 2, name: 'Delete your dashboard account' })).toBeVisible()
  const how = main.getByRole('button', { name: 'How deleting works' })
  await expect(how).toHaveAttribute('aria-expanded', 'false')
  await expect(main.getByRole('button', { name: 'Delete my account' })).toBeHidden()

  await how.click()
  await expect(how).toHaveAttribute('aria-expanded', 'true')
  await expect(main.getByText(/can't be undone/)).toBeVisible()
  await main.getByRole('button', { name: 'Keep my account' }).click()
  await expect(how).toBeFocused()
  await expect(how).toHaveAttribute('aria-expanded', 'false')
  expect(erased).toBe(0)

  await how.click()
  await main.getByRole('button', { name: 'Delete my account' }).click()
  const done = main.getByRole('heading', { level: 2, name: 'Your account is deleted' })
  await expect(done).toBeFocused()
  expect(erased).toBe(1)
  await expect(page.getByText(/Signed in with Discord as/)).toHaveCount(0)
  await expect(main.getByRole('link', { name: 'Go to the home page' })).toBeVisible()
})

test('a plan that is still running blocks deleting, and says how to end it', async ({ page }) => {
  await signedIn(page, [{ id: guild, name: 'The Reading Room', endsOn: null }])
  await gotoHydrated(page, '/dashboard/account')
  const main = page.getByRole('main')
  await expect(main.getByText('You pay for a plan that is still running on The Reading Room.', { exact: false })).toBeVisible()
  await expect(main.getByRole('link', { name: 'Open Billing for The Reading Room' })).toHaveAttribute('href', `/dashboard/billing?server=${guild}`)
  await expect(main.getByRole('button', { name: 'How deleting works' })).toHaveCount(0)
})

test('a plan set to end gives the day it ends', async ({ page }) => {
  await signedIn(page, [{ id: guild, name: 'The Reading Room', endsOn: '2027-02-04T00:00:00.000Z' }])
  await gotoHydrated(page, '/dashboard/account')
  await expect(page.getByRole('main').getByText('You pay for a plan on The Reading Room that ends on 4 February 2027. You can delete your account after that.')).toBeVisible()
})

test('when deleting fails, nothing changes and it says so', async ({ page }) => {
  await signedIn(page)
  await page.route('**/api/account/erasure', route => route.fulfill({ status: 503, json: { error: 'stripe_unavailable' } }))
  await gotoHydrated(page, '/dashboard/account')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: 'How deleting works' }).click()
  await main.getByRole('button', { name: 'Delete my account' }).click()
  await expect(main.getByRole('alert')).toHaveText('Your account can\'t be deleted from here yet. Nothing has changed. Ask us to delete it, as the privacy notice explains, and we\'ll do it within a month.')
  await expect(main.getByRole('alert').getByRole('link', { name: 'privacy notice' })).toHaveAttribute('href', '/privacy')
  await expect(main.getByRole('heading', { level: 2, name: 'Delete your dashboard account' })).toBeVisible()
})

test('a plan that started meanwhile blocks deleting, says so and moves focus to Billing', async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { signedIn: true, user: { id: '1', name: 'Matt' } } }))
  await page.route('**/api/servers', route => route.fulfill({ json: { servers } }))
  let calls = 0
  await page.route('**/api/account', (route) => {
    calls += 1
    return route.fulfill({ json: { runningPlans: calls === 1
      ? []
      : [{ id: guild, name: 'The Reading Room', endsOn: null }, { id: '223456789012345678', name: 'Night Owls', endsOn: null }] } })
  })
  await page.route('**/api/account/erasure', route => route.fulfill({ status: 409, json: { error: 'live_plan' } }))
  await gotoHydrated(page, '/dashboard/account')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: 'How deleting works' }).click()
  await main.getByRole('button', { name: 'Delete my account' }).click()
  await expect(main.getByRole('link', { name: 'Open Billing for The Reading Room' })).toBeFocused()
  await expect(main.getByRole('status').filter({ hasText: 'You pay for a plan' })).toContainText('You also pay for plans on other servers: Night Owls.')
  await expect(main.getByRole('button', { name: 'Delete my account' })).toHaveCount(0)
})

test('when the account can\'t be loaded, it says so and offers to try again', async ({ page }) => {
  await page.route('**/api/auth/session', route => route.fulfill({ json: { signedIn: true, user: { id: '1', name: 'Matt' } } }))
  await page.route('**/api/servers', route => route.fulfill({ json: { servers } }))
  let failing = true
  await page.route('**/api/account', route => failing ? route.fulfill({ status: 500, json: {} }) : route.fulfill({ json: { runningPlans: [] } }))
  await gotoHydrated(page, '/dashboard/account')
  const main = page.getByRole('main')
  await expect(main.getByRole('alert')).toHaveText('We couldn\'t load this. Try again in a minute.')
  failing = false
  await main.getByRole('button', { name: 'Try again' }).click()
  await expect(main.getByRole('button', { name: 'How deleting works' })).toBeFocused()
  await expect(main.getByRole('alert')).toHaveText('')
})
