import { expect, test } from '@playwright/test'

const docs = [
  { path: '/legal/sub-processors', title: 'Sub-processors' },
  { path: '/legal/member-privacy-notice', title: 'Member privacy notice' },
  { path: '/legal/terms', title: 'Terms of service' },
  { path: '/legal/data-processing-agreement', title: 'Data processing agreement' },
]

for (const doc of docs) {
  test(`${doc.title} is marked as a draft and kept out of search`, async ({ page }) => {
    await page.goto(doc.path)
    await expect(page).toHaveTitle(`Draft: ${doc.title} | Reeve`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Legal')
    const article = page.getByRole('article', { name: doc.title })
    await expect(article).toContainText(/\[draft · not in force · last updated \d{1,2} \w+ \d{4}\]/)
    await expect(article.getByRole('region', { name: 'In short' })).toBeVisible()
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  })
}

test('the document list marks the current document and moves between them', async ({ page }) => {
  await page.goto('/legal/sub-processors')
  const nav = page.getByRole('navigation', { name: 'Documents' })
  await expect(nav.getByRole('link', { name: 'Sub-processors' })).toHaveAttribute('aria-current', 'page')
  await nav.getByRole('link', { name: 'Member privacy notice' }).click()
  await expect(page).toHaveURL(/\/legal\/member-privacy-notice$/)
  await expect(page.getByRole('article', { name: 'Member privacy notice' })).toBeVisible()
})

test('the sub-processor list names each company in a table that keyboard users can scroll', async ({ page }) => {
  await page.goto('/legal/sub-processors')
  const table = page.getByRole('region', { name: 'Table, scrolls sideways' })
  await expect(table).toHaveAttribute('tabindex', '0')
  for (const company of ['Cloudflare', 'Google', 'Anthropic']) {
    await expect(table.getByRole('cell', { name: new RegExp(`^${company}`) })).toBeVisible()
  }
})

test('no page links to the drafts yet', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('a[href^="/legal"]')).toHaveCount(0)
})

test('the drafts are left out of the sitemap, robots.txt disallows them, and llms.txt does not list them', async ({ request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text()
  expect(sitemap).not.toContain('/legal')
  const robots = await (await request.get('/robots.txt')).text()
  // This build disallows the whole site; builds that keep the drafts are never production.
  expect(robots).toMatch(/^Disallow: \/(legal)?$/m)
  const llms = await request.get('/llms.txt')
  if (llms.ok()) expect(await llms.text()).not.toContain('/legal')
})
