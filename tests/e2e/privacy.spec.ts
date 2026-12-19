import { expect, test } from '@playwright/test'
import { gotoHydrated } from './hydrated'

test('privacy has one heading, its title, and a contents list that jumps to each section', async ({ page }) => {
  await page.goto('/privacy')
  await expect(page).toHaveTitle('Privacy and trust | Reeve')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy and trust')
  const contents = page.getByRole('navigation', { name: 'On this page' })
  await expect(contents.getByRole('link')).toHaveText(['Five commitments', 'What we keep', 'Who else sees it', 'Your rights'])
  await contents.getByRole('link', { name: 'Who else sees it' }).click()
  await expect(page).toHaveURL(/#processors$/)
})

test('the header links to the page and marks it as current', async ({ page, isMobile }) => {
  // The Menu button works only once the page has hydrated.
  await gotoHydrated(page, '/privacy')
  const banner = page.getByRole('banner')
  if (isMobile) await banner.getByRole('button', { name: 'Menu' }).click()
  await expect(banner.getByRole('link', { name: 'Privacy' })).toHaveAttribute('aria-current', 'page')
})

test('the processors are Cloudflare, Google and Anthropic, and no longer the old hosting plan', async ({ page }) => {
  await page.goto('/privacy')
  const processors = page.locator('#processors')
  for (const name of ['Cloudflare', 'Google', 'Anthropic']) {
    await expect(processors.getByRole('heading', { level: 3, name, exact: true })).toBeVisible()
  }
  await expect(processors).toContainText('44 in every 100 messages')
  await expect(processors).toContainText('about 62 in every 100')
  await expect(page.locator('main')).not.toContainText(/Hetzner|never leaves our servers|own hardware|quarantine|\[confirm\]|\[location\]/i)
})

test('the record sets switch the retention table', async ({ page }) => {
  await gotoHydrated(page, '/privacy')
  const sets = page.getByRole('group', { name: 'Choose a set of records' })
  await expect(sets.getByRole('button', { name: 'Moderation data' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('table', { name: 'Moderation data Reeve keeps for each community' })).toContainText('14 days')
  await sets.getByRole('button', { name: 'When a community leaves' }).click()
  await expect(page.getByRole('table', { name: 'What happens to a community\'s data when it leaves Reeve' })).toContainText('35 days')
  await sets.getByRole('button', { name: 'Our own records' }).click()
  await expect(sets.getByRole('button', { name: 'Our own records' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('table', { name: /people who use this website/ })).toContainText('Session cookie')
  // On phones the table scrolls sideways, so its wrapper is a named region keyboard users can focus.
  await expect(page.getByRole('region', { name: /people who use this website/ })).toHaveAttribute('tabindex', '0')
})

test('the rights name the commands staff use', async ({ page }) => {
  await page.goto('/privacy')
  const rights = page.locator('#rights')
  await expect(rights.locator('code')).toHaveText(['/gdpr export', '/gdpr erase'])
  await expect(rights).toContainText('Information Commissioner\'s Office')
})

test('the rights link to the members\' guide to their data', async ({ page }) => {
  await page.goto('/privacy')
  await page.locator('#rights').getByRole('link', { name: 'How members ask, and what can be kept' }).click()
  await expect(page).toHaveURL(/\/docs\/privacy\/your-data-as-a-member$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('See, correct or delete your data')
  await expect(page.getByRole('heading', { level: 2, name: /Have your data deleted/ })).toBeVisible()
})

test('nothing on the page scrolls sideways', async ({ page }) => {
  await page.goto('/privacy')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
