// `/` in every device-matrix project, both themes (TASKS.md T8.1; the redesigned page, Milestone 11).
/// <reference lib="dom" />
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { checkPage, setTheme, stubNetwork, watch } from './helpers.ts'
import { themes } from './matrix.ts'

/** The worst names the feed can hold: 80 characters, one of them without a space. */
const LONG = ['Sentrong Pampalakasan at Pickleball ng Barangay San Antonio de Padua, Cagayan', 'W'.repeat(80), 'PRJ Pickle Court']

/** Answers the venue feed with these names (after `stubNetwork`, so it wins). */
async function feed(page: Page, names: string[]): Promise<void> {
  const rows = names.map((name, i) => ({ slug: `venue-${i}`, name, city: 'Consolacion', logo_url: null }))
  await page.route('**/rest/v1/public_venues*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }),
  )
}

async function open(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('heading', { level: 1 }).waitFor()
  await page.waitForLoadState('networkidle')
}

/** Everything that fades in on scroll is shown at once, so axe reads the finished colours. */
async function axe(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const result = await new AxeBuilder({ page }).analyze()
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
}

for (const theme of themes) {
  test(`landing page, ${theme}`, async ({ page }, testInfo) => {
    watch(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await stubNetwork(page)
    await setTheme(page, theme)
    await open(page)

    // The page's blocks, one after another (the phone's bar floats over them), then the cards inside them.
    await checkPage(page, testInfo, { name: `landing-${theme}`, cards: 'main > *:not(.hp-bar)' })
    await checkPage(page, testInfo, { name: `landing-cards-${theme}`, cards: '.card, .vcard' })
    await axe(page)
  })

  test(`landing page with long venue names, ${theme}`, async ({ page }, testInfo) => {
    watch(page)
    await stubNetwork(page)
    await feed(page, LONG)
    await setTheme(page, theme)
    await open(page)
    await expect(page.locator('.hp-hero-now')).toContainText(LONG[1])
    await checkPage(page, testInfo, { name: `landing-long-${theme}`, cards: 'main > *:not(.hp-bar)' })
  })

  test(`landing page menu, ${theme}`, async ({ page }, testInfo) => {
    await stubNetwork(page)
    await setTheme(page, theme)
    await open(page)
    const menu = page.getByRole('button', { name: 'Menu' })
    test.skip(!(await menu.isVisible()), 'the links fit in the header at this width')
    await menu.click()
    await expect(page.locator('#menupanel')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath(`landing-menu-${theme}.png`) })
    await axe(page)
    await page.keyboard.press('Escape')
    await expect(page.locator('#menupanel')).toBeHidden()
    await expect(menu).toBeFocused()
  })
}

test('on a phone held sideways, the sticky header’s menu scrolls to its last entry', async ({ page }) => {
  await stubNetwork(page)
  await page.setViewportSize({ width: 740, height: 360 })
  await page.goto('/terms')
  await page.getByRole('button', { name: 'Menu' }).click()
  const panel = page.locator('#menupanel')
  const box = await panel.boundingBox()
  expect(box!.y + box!.height).toBeLessThanOrEqual(360)
  const last = panel.getByRole('link').last()
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('the landing page holds still while it loads', async ({ page }) => {
  await stubNetwork(page)
  await page.addInitScript(() => {
    const w = window as unknown as { shift: number }
    w.shift = 0
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.shift += e.value
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await open(page)
  // 0.1 is the "good" limit of Core Web Vitals; engines without layout-shift entries report 0.
  expect(await page.evaluate(() => (window as unknown as { shift: number }).shift)).toBeLessThan(0.1)
})
