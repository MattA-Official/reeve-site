import { expect, test } from '@playwright/test'
import { gotoHydrated } from './hydrated'

test('an inner page has the site header and footer landmarks', async ({ page }) => {
  await page.goto('/how-it-works')
  await expect(page.getByRole('banner')).toBeVisible()
  await expect(page.getByRole('contentinfo')).toContainText('Reeve is not affiliated with Discord Inc.')
  await expect(page.getByRole('link', { name: 'Reeve home' }).first()).toHaveAttribute('href', '/')
})

test('the header shows the private beta badge only on wide screens', async ({ page, isMobile }) => {
  await page.goto('/how-it-works')
  const badge = page.getByRole('banner').locator('.rv-badge')
  if (isMobile) await expect(badge).toBeHidden()
  else await expect(badge).toBeVisible()
})

// Chrome-Citation-Home: the home page has no header tile; the masthead card carries the logo and the nav.
test('the home page puts the header in its masthead card and keeps the footer', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('banner')).toHaveCount(0)
  const masthead = page.locator('.rv-masthead')
  await expect(masthead.getByRole('link', { name: /Reeve home/ })).toHaveAttribute('href', '/')
  await expect(page.getByRole('contentinfo')).toContainText('Reeve is not affiliated with Discord Inc.')
})

test('on narrow screens the masthead Menu opens over the page and Escape closes it', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the masthead shows its nav on wide screens')
  await gotoHydrated(page, '/')
  const button = page.locator('.rv-masthead').getByRole('button', { name: 'Menu', exact: true })
  await button.click()
  await expect(button).toHaveAttribute('aria-expanded', 'true')
  const menu = page.getByRole('navigation', { name: 'Site menu' })
  // The open menu covers the Menu button, so focus moves into it.
  await expect(menu.getByRole('button', { name: 'Close menu' })).toBeFocused()
  await expect(menu.getByRole('link', { name: 'How it works' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'How it works' })).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(button).toHaveAttribute('aria-expanded', 'false')
  await expect(button).toBeFocused()
  await button.click()
  await menu.getByRole('button', { name: 'Close menu' }).click()
  await expect(menu).toBeHidden()
  // Focus leaving the menu closes it, so it never covers the control that has focus.
  // The popover reports opening with an asynchronous toggle event, and only then does focus move in, so
  // wait for that before pressing keys: otherwise Shift+Tab moves from the Menu button, not from the menu.
  await button.click()
  await expect(menu.getByRole('button', { name: 'Close menu' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(menu).toBeHidden()
  await expect(button).toBeFocused()
  await button.click()
  await expect(menu.getByRole('button', { name: 'Close menu' })).toBeFocused()
  // Tab from the menu's last link leaves the menu, whichever pages are built.
  await menu.getByRole('link').last().focus()
  await page.keyboard.press('Tab')
  await expect(menu).toBeHidden()
  await expect(button).toHaveAttribute('aria-expanded', 'false')
})

test('the skip link is the first stop and lands past the logo and nav', async ({ page }) => {
  for (const path of ['/', '/how-it-works']) {
    await gotoHydrated(page, path)
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Skip to content' })
    await expect(skip).toBeFocused()
    await expect(skip).toBeInViewport()
    await skip.press('Enter')
    await expect(page).toHaveURL(/#content$/)
    await expect(page.locator('#content')).toBeFocused()
    await expect(page.locator('#content')).toContainText(path === '/' ? 'A Discord moderation bot' : 'How Reeve handles moderation')
  }
})

// Chrome-Citation-Home-1920: above content-max the whole page scales instead of growing margins.
test('above 1440px the page scales up as a whole, and opening a card still lands every item in place', async ({ page, isMobile }) => {
  test.skip(isMobile, 'runs once, at its own widths')
  await page.setViewportSize({ width: 1920, height: 1080 })
  await gotoHydrated(page, '/')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1920)
  const grid = page.getByRole('region', { name: 'What Reeve does' })
  const box = await grid.boundingBox()
  // 1360px of grid at 1440px, scaled by 1920 / 1440.
  expect(box?.width).toBeGreaterThan(1780)
  await page.getByRole('button', { name: /^Cases/ }).click()
  await page.waitForTimeout(700)
  const cases = await page.locator('[data-card="cases"]').boundingBox()
  expect(cases && box && cases.x >= box.x - 1 && cases.x + cases.width <= box.x + box.width + 1).toBe(true)
})

test('fonts and styles come from the site itself', async ({ page, baseURL }) => {
  const outside: string[] = []
  page.on('request', (request) => {
    if (!request.url().startsWith(baseURL ?? '') && !request.url().startsWith('data:')) outside.push(request.url())
  })
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  const families = await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family))
  expect(families.join()).toContain('Atkinson Hyperlegible')
  expect(families.join()).toContain('Spline Sans Mono')
  expect(outside).toEqual([])
})

// The privacy notes promise no cookies. Language detection would set i18n_redirected. The router keeps
// scroll positions for the tab in sessionStorage, which the privacy page has to mention; nothing else is stored.
test('the site sets no cookies and stores only the tab\'s scroll positions', async ({ page, context }) => {
  const response = await page.goto('/')
  expect(response?.headers()['set-cookie']).toBeUndefined()
  await page.waitForFunction(() => Boolean((document.querySelector('#__nuxt') as { __vue_app__?: unknown } | null)?.__vue_app__))
  expect(await context.cookies()).toEqual([])
  expect(await page.evaluate(() => localStorage.length)).toBe(0)
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter(key => key !== 'vue-router:scroll'))).toEqual([])
})
