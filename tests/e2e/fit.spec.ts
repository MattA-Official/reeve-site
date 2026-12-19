import { expect, test } from '@playwright/test'

// Regression tests from the UI review of December 2026: widths between the two board sizes where something
// was clipped by the box around it. Each runs once, at its own widths, whatever the project's viewport.

// Elements whose content is taller or wider than their box, ignoring boxes that are meant to scroll.
// The function runs in the page, so it can't close over anything: it names each element by its text.
const clipped = (els: Element[]) =>
  els.filter(el => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1)
    .map(el => (el.textContent ?? '').trim().slice(0, 40))

test('the home masthead keeps its header, heading and action inside its cell at every width', async ({ page, isMobile }) => {
  test.skip(isMobile, 'runs once, at its own widths')
  await page.goto('/')
  for (const width of [320, 340, 360, 390, 860, 900, 960, 1040, 1119, 1120, 1200, 1359, 1360, 1399, 1400, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const hero = page.locator('.rv-bento-hero')
    expect(await hero.evaluateAll(clipped), `at ${width}px`).toEqual([])
    // The header row inside it doesn't run past its own box either.
    expect(await hero.locator('.rv-header-in').evaluateAll(clipped), `header row at ${width}px`).toEqual([])
    // The action's whole box sits inside the hero's, so overflow: hidden can't cut it.
    const [cell, action] = await Promise.all([hero.boundingBox(), hero.locator('.rv-bento-actions button').boundingBox()])
    expect(action && cell && action.y + action.height <= cell.y + cell.height, `at ${width}px`).toBe(true)
  }
})

test('no card description ends in an ellipsis on wide layouts', async ({ page, isMobile }) => {
  test.skip(isMobile, 'runs once, at its own widths')
  for (const path of ['/', '/how-it-works']) {
    await page.goto(path)
    for (const width of [1120, 1200, 1280, 1359, 1360, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      const descs = page.locator('.rv-flip-desc:visible')
      expect(await descs.evaluateAll(clipped), `${path} at ${width}px`).toEqual([])
    }
  }
})

test('the Discord mock-ups fit their boxes at 320px', async ({ page, isMobile }) => {
  test.skip(isMobile, 'runs once, at its own widths')
  for (const path of ['/how-it-works', '/ai-moderation']) {
    await page.setViewportSize({ width: 320, height: 844 })
    await page.goto(path)
    expect(await page.locator('.rv-dc-box').evaluateAll(clipped), path).toEqual([])
  }
})
