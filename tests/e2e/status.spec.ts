import { expect, test } from '@playwright/test'

test('status has one heading, its title, and says whether everything is working', async ({ page }) => {
  await page.goto('/status')
  await expect(page).toHaveTitle('Status | Reeve')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Status')
  const now = page.locator('main').getByText('All systems working').locator('../..')
  await expect(now).toContainText(/Last updated \d{1,2} \w+ \d{4}/)
})

test('status lists each component with its state in words and its last 60 days', async ({ page }) => {
  await page.goto('/status')
  const list = page.getByRole('region', { name: 'Components' }).getByRole('list')
  await expect(list.getByRole('listitem')).toHaveCount(4)
  for (const name of ['Discord connection', 'Message screening', 'Hosted AI review', 'Website and dashboard']) {
    const row = list.getByRole('listitem').filter({ hasText: name })
    await expect(row).toContainText('working')
    await expect(row).toContainText('No interruptions in the last 60 days')
  }
  // Payments appear only after launch.
  await expect(list).not.toContainText('Payments')
})

test('status says what happens if screening pauses, and that there were no incidents', async ({ page }) => {
  await page.goto('/status')
  await expect(page.locator('main')).toContainText('Reeve never sends all chat to a hosted model instead')
  await expect(page.getByRole('region', { name: 'Recent incidents' })).toContainText('No incidents in the last 60 days.')
})

test('the footer links to the status page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Status' }).click()
  await expect(page).toHaveURL(/\/status$/)
})
