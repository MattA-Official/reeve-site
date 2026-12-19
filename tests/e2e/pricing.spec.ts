import { expect, test } from '@playwright/test'
import { gotoHydrated } from './hydrated'

test('pricing has one heading, its title, and the three plans', async ({ page }) => {
  await page.goto('/pricing')
  await expect(page).toHaveTitle('Pricing | Reeve')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pricing')
  await expect(page.getByRole('article')).toHaveCount(3)
  for (const name of ['Community', 'Community Plus', 'Organisation']) {
    await expect(page.getByRole('heading', { level: 3, name, exact: true })).toBeVisible()
  }
})

test('before launch, prices read Planned, allowances are in screened messages, and VAT is mentioned', async ({ page }) => {
  await page.goto('/pricing')
  const community = page.getByRole('article', { name: 'Community', exact: true })
  await expect(community).toContainText('Planned')
  await expect(community).toContainText('250,000 screened messages a month')
  await expect(community).not.toContainText('£')
  await expect(page.locator('main')).toContainText('Prices exclude VAT, which is added at checkout where it applies.')
  await expect(page.locator('main')).not.toContainText(/AI reviews|own hardware|\[n\]|\[date\]/)
})

test('the header links to the page and marks it as current', async ({ page, isMobile }) => {
  // The Menu button works only once the page has hydrated.
  await gotoHydrated(page, '/pricing')
  const banner = page.getByRole('banner')
  if (isMobile) await banner.getByRole('button', { name: 'Menu' }).click()
  await expect(banner.getByRole('link', { name: 'Pricing' })).toHaveAttribute('aria-current', 'page')
})

test('the growth steps switch between day 0, the grace period and after it', async ({ page }) => {
  await gotoHydrated(page, '/pricing')
  const steps = page.getByRole('group', { name: 'What happens when' })
  await expect(steps.getByRole('button', { name: 'Day 0' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { level: 3, name: 'We tell you' })).toBeVisible()
  await steps.getByRole('button', { name: 'Days 1 to 30' }).click()
  await expect(steps.getByRole('button', { name: 'Days 1 to 30' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { level: 3, name: '30 days\' grace' })).toBeVisible()
  await steps.getByRole('button', { name: 'After 30 days' }).click()
  await expect(page.getByRole('heading', { level: 3, name: 'If you haven\'t changed plan' })).toBeVisible()
})

test('the comparison table opens and closes', async ({ page }) => {
  await gotoHydrated(page, '/pricing')
  const toggle = page.getByRole('button', { name: 'Compare plans in full' })
  const table = page.getByRole('table', { name: 'What each plan includes' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(table).toBeHidden()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(table.getByRole('row', { name: /Screened messages a month/ })).toContainText('1,000,000')
  await toggle.click()
  await expect(table).toBeHidden()
})

test('each question opens its answer, one at a time', async ({ page }) => {
  await gotoHydrated(page, '/pricing')
  const first = page.getByRole('button', { name: 'What counts as a screened message?' })
  const second = page.getByRole('button', { name: 'What happens if we run out?' })
  await first.click()
  await expect(first).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText(/an edit that changes the text counts again/)).toBeVisible()
  await second.click()
  await expect(first).toHaveAttribute('aria-expanded', 'false')
  await expect(second).toHaveAttribute('aria-expanded', 'true')
})

test('nothing on the page scrolls sideways', async ({ page }) => {
  await page.goto('/pricing')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
