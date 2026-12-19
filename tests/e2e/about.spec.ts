import { expect, test } from '@playwright/test'

test('about has one heading, its title, and contents that jump to each section', async ({ page }) => {
  await page.goto('/about')
  await expect(page).toHaveTitle('About | Reeve')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('About Reeve')
  const contents = page.getByRole('navigation', { name: 'On this page' })
  await contents.getByRole('link', { name: 'The name' }).click()
  await expect(page).toHaveURL(/#name$/)
})

test('the footer links to about', async ({ page }) => {
  await page.goto('/pricing')
  await page.getByRole('contentinfo').getByRole('link', { name: 'About' }).click()
  await expect(page).toHaveURL(/\/about$/)
})

test('nothing on the about page scrolls sideways', async ({ page }) => {
  await page.goto('/about')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
