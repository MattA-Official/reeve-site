import { expect, test } from '@playwright/test'

test('changelog lists each release, newest first, with its date and changes in words', async ({ page }) => {
  await page.goto('/changelog')
  await expect(page).toHaveTitle('Changelog | Reeve')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Changelog')
  const versions = page.getByRole('main').getByRole('heading', { level: 2 })
  await expect(versions).toHaveText(['v0.6', 'v0.3'])
  const first = page.getByRole('article', { name: 'v0.6' })
  await expect(first.locator('time')).toHaveAttribute('datetime', '2026-10-08')
  await expect(first.locator('time')).toHaveText('8 October 2026')
  await expect(first.getByRole('listitem').first()).toContainText('New')
  // Every change so far is new, so there is nothing to filter.
  await expect(page.getByRole('group', { name: 'Filter changes' })).toHaveCount(0)
})

test('the footer links to the changelog', async ({ page }) => {
  await page.goto('/about')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Changelog' }).click()
  await expect(page).toHaveURL(/\/changelog$/)
})

test('nothing on the changelog scrolls sideways', async ({ page }) => {
  await page.goto('/changelog')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
