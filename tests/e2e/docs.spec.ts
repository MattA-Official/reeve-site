import { expect, test } from '@playwright/test'
import { gotoHydrated } from './hydrated'

test('the docs home names the page and opens a section to show its pages', async ({ page }) => {
  await gotoHydrated(page, '/docs')
  await expect(page).toHaveTitle('Docs | Reeve')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Reeve documentation')
  const tile = page.locator('#docs-tile-start')
  await expect(tile).toHaveAttribute('aria-expanded', 'false')
  const panel = page.getByRole('region', { name: 'Getting started pages' })
  await expect(panel).toBeHidden()
  await tile.click()
  await expect(tile).toHaveAttribute('aria-expanded', 'true')
  await expect(panel.getByRole('link')).toHaveText([/Add Reeve to your server/, /Set up your channels/, /Publish your rules/, /Your first case/, /Change your configuration/, /Plans and billing/])
  await panel.getByRole('button', { name: 'Close Getting started' }).click()
  await expect(panel).toBeHidden()
  await expect(tile).toBeFocused()
})

test('a hash opens that section', async ({ page }) => {
  await gotoHydrated(page, '/docs#reports')
  await expect(page.getByRole('region', { name: 'Reports pages' }).getByRole('link', { name: /How reports work/ })).toBeVisible()
})

test('the search filters the pages as you type and says how many match', async ({ page }) => {
  await gotoHydrated(page, '/docs')
  const search = page.getByRole('searchbox', { name: 'Search the docs' })
  await search.fill('rules')
  await expect(page.locator('.rv-docs-status')).toHaveText(/^\d+ pages? match(es)? “rules”$/)
  await expect(page.getByRole('main').getByRole('link', { name: /Publish your rules/ })).toBeVisible()
  await search.fill('zzzz')
  await expect(page.locator('.rv-docs-status')).toContainText('No pages match “zzzz”')
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
})

test('searching from a docs page opens the docs home with the results', async ({ page }) => {
  await gotoHydrated(page, '/docs/reports/how-reports-work')
  const search = page.getByRole('searchbox', { name: 'Search the docs' })
  await search.fill('case')
  await search.press('Enter')
  await expect(page).toHaveURL(/\/docs\?q=case$/)
  await expect(page.getByRole('main').getByRole('link', { name: /Your first case/ })).toBeVisible()
})

test('a docs page has its title, breadcrumb, reading time, key points and the pages either side', async ({ page }) => {
  await page.goto('/docs/getting-started/set-up-your-channels')
  await expect(page).toHaveTitle('Set up your channels · Docs | Reeve')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Set up your channels')
  const crumb = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(crumb.getByRole('link')).toHaveText(['Docs', 'Getting started'])
  await expect(page.locator('.rv-docs-meta')).toHaveText(/^\d+ minute read · For server owners and admins$/)
  await expect(page.getByRole('region', { name: 'Key points' }).getByRole('listitem')).toHaveCount(4)
  const pager = page.getByRole('navigation', { name: 'More docs' })
  await expect(pager.getByRole('link')).toHaveText([/Add Reeve to your server/, /Publish your rules/])
})

test('the sidebar marks the current page, and on this page jumps to a section', async ({ page, isMobile }) => {
  await gotoHydrated(page, '/docs/reports/how-reports-work')
  if (isMobile) {
    await expect(page.getByRole('navigation', { name: 'Docs sections' })).toBeHidden()
    await page.getByRole('button', { name: 'On this page' }).click()
  }
  else {
    await expect(page.getByRole('navigation', { name: 'Docs sections' }).getByRole('link', { name: 'How reports work' })).toHaveAttribute('aria-current', 'page')
  }
  const toc = page.getByRole('navigation', { name: 'On this page' }).filter({ visible: true })
  await toc.getByRole('link', { name: 'Commands' }).click()
  await expect(page).toHaveURL(/#commands$/)
  await expect(page.getByRole('heading', { level: 2, name: 'Commands' })).toBeInViewport()
})

test('moving between docs pages keeps nothing in the browser', async ({ page }) => {
  await gotoHydrated(page, '/docs/getting-started/add-reeve-to-your-server')
  await page.getByRole('navigation', { name: 'More docs' }).getByRole('link', { name: /Set up your channels/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Set up your channels')
  await page.getByRole('link', { name: 'Reeve docs home' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Reeve documentation')
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([])
  expect(await page.context().cookies()).toEqual([])
})

test('the site header links to the docs', async ({ page, isMobile }) => {
  await gotoHydrated(page, '/pricing')
  const banner = page.getByRole('banner')
  if (isMobile) await banner.getByRole('button', { name: 'Menu' }).click()
  await banner.getByRole('link', { name: 'Docs' }).click()
  await expect(page).toHaveURL(/\/docs$/)
})

for (const path of ['/docs', '/docs/reports/how-reports-work', '/docs/getting-started/set-up-your-channels']) {
  test(`nothing on ${path} scrolls sideways`, async ({ page }) => {
    await page.goto(path)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
}

test('each table is a region named after its heading', async ({ page }) => {
  await page.goto('/docs/reports/how-reports-work')
  const names = await page.locator('.rv-docs-table').evaluateAll(els => els.map(el => el.getAttribute('aria-label')))
  expect(names).toEqual([
    'A member reports: table, scrolls sideways',
    'The report card: table, scrolls sideways',
    'Commands: table, scrolls sideways',
  ])
})
