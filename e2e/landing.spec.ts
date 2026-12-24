// `/` in every device-matrix project, both themes (TASKS.md T8.1; the redesigned page, Milestone 11).
/// <reference lib="dom" />
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { checkPage, cutText, setTheme, strayText, stubNetwork, watch } from './helpers.ts'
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

/** Cloudflare's check, passing at once, and `site-contact`, answering ok (after `stubNetwork`, so they win). */
async function letItSend(page: Page): Promise<void> {
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: `window.turnstile = { render: (box, o) => { setTimeout(() => o.callback('token')); return 'id' }, reset() {}, remove() {} }`,
    }),
  )
  await page.route('**/functions/v1/site-contact', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      body: JSON.stringify({ ok: true }),
    }),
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
    await checkPage(page, testInfo, { name: `landing-cards-${theme}`, cards: '.card, .hp-venue-grid > *' })
    await axe(page)
  })

  test(`landing page with long venue names, ${theme}`, async ({ page }, testInfo) => {
    watch(page)
    await stubNetwork(page)
    await feed(page, LONG)
    await setTheme(page, theme)
    await open(page)
    await expect(page.locator('#venues')).toContainText(LONG[1])
    // The hero names no venue (user, 2026-12-24).
    await expect(page.locator('.hp-hero')).not.toContainText(LONG[2])
    await checkPage(page, testInfo, { name: `landing-long-${theme}`, cards: 'main > *:not(.hp-bar)' })
  })

  test(`the two-step form, started in the hero and sent from the closing band, ${theme}`, async ({ page }, testInfo) => {
    watch(page)
    await stubNetwork(page)
    await letItSend(page)
    await setTheme(page, theme)
    await open(page)
    const hero = page.locator('#contact')
    const closing = page.locator('#final')
    await hero.getByLabel('Your venue’s name').fill(LONG[1])
    await hero.getByLabel('City or town').fill('Consolacion')
    await hero.getByLabel('Courts').fill('50')
    await expect(closing.getByRole('heading', { level: 2 })).toContainText(LONG[1])
    // the four steps are drawn with it
    await expect(page.locator('#start .hp-court-live')).toContainText('Consolacion · 50 courts')
    await checkPage(page, testInfo, { name: `landing-court-${theme}`, cards: '#start ol > li' })
    await checkPage(page, testInfo, { name: `landing-named-${theme}`, cards: 'main > *:not(.hp-bar)' })
    await hero.getByRole('button', { name: 'Continue' }).click()

    await expect(hero.getByLabel('First name')).toBeFocused()
    await checkPage(page, testInfo, { name: `landing-step-two-${theme}`, cards: 'main > *:not(.hp-bar)' })
    await axe(page)
    await hero.getByLabel('First name').fill('Ana')
    await hero.getByLabel('Last name').fill('Reyes')
    await hero.getByLabel('Mobile number').fill('0917 123 4567')
    await hero.getByLabel('Email').fill('ana@example.com')
    await hero.getByRole('checkbox').check()

    // the first press on the other form: its check appears where its room was kept, and Send doesn't move away
    const send = closing.getByRole('button', { name: 'Send' })
    await send.scrollIntoViewIfNeeded()
    const before = await send.boundingBox()
    await closing.getByLabel('Email').focus()
    expect((await send.boundingBox())!.y).toBeCloseTo(before!.y, 0)
    await expect(async () => {
      await send.click()
      await expect(closing.getByRole('heading', { name: 'Thanks, we’ll be in touch' })).toBeFocused({ timeout: 1000 })
    }).toPass()
    await expect(hero.getByRole('status')).toBeVisible()
    await checkPage(page, testInfo, { name: `landing-thanks-${theme}`, cards: 'main > *:not(.hp-bar)' })
    await axe(page)
  })

  test(`the day in the group chat, ${theme}`, async ({ page }, testInfo) => {
    await stubNetwork(page)
    await setTheme(page, theme)
    await open(page)
    await page.getByRole('button', { name: 'Before', exact: true }).click()
    await expect(page.locator('.hp-chat')).toBeVisible()
    await checkPage(page, testInfo, { name: `landing-before-${theme}`, cards: '#features .hp-board' })
    await axe(page)
  })

  test(`the admin tour and its video, ${theme}`, async ({ page }, testInfo) => {
    await stubNetwork(page)
    await setTheme(page, theme)
    // the video itself has its own test below; here only its place on the page counts
    await page.route('**/admin-demo.{webm,mp4}', (route) => route.abort())
    await open(page)
    const tour = page.locator('#tour')
    const shot = (await tour.locator('.hp-shots img').first().boundingBox())!
    await tour.getByRole('button', { name: 'Watch the admin in 70 seconds' }).click()
    const video = (await tour.locator('video').boundingBox())!
    // the same width as the screenshots' place, 16:9, and never wider than the page
    expect(video.width / video.height).toBeCloseTo(16 / 9, 1)
    expect(video.x).toBeCloseTo(shot.x, 0)
    await checkPage(page, testInfo, { name: `landing-video-${theme}`, cards: '#tour .hp-tour-stage' })
    await axe(page)
    await tour.getByRole('tab', { name: 'Settings' }).click()
    await expect(tour.locator('video')).toHaveCount(0)
    await expect(tour.getByRole('tab', { name: 'Settings' })).toBeInViewport({ ratio: 1 })
    await checkPage(page, testInfo, { name: `landing-settings-${theme}`, cards: '#tour .hp-tour-stage' })
  })

  test(`venues and approved reviews, ${theme}`, async ({ page }, testInfo) => {
    await stubNetwork(page)
    await setTheme(page, theme)
    // Leonard's has a photo; 24 venues with the worst names; one review as long as the form lets it be
    const names = ['Leonard’s Pickleball', ...LONG, ...Array.from({ length: 20 }, (_, i) => `Venue ${i + 4}`)]
    const venues = names.map((name, i) => ({ slug: i ? `venue-${i}` : 'leonards', name, city: i % 3 ? 'Consolacion' : null, logo_url: i === 1 ? 'acme/banner.webp' : null }))
    const review = { name: 'Ana Maria Clara de los Reyes', role: 'owner', venue: 'W'.repeat(80), rating: 4, created_at: '2026-12-01T00:00:00Z' }
    const reviews = ['Great courts. '.repeat(28).trim(), 'W'.repeat(400), 'Good.', 'Fast to book.'].map((quote, i) => ({ ...review, id: `r${i}`, quote }))
    // the feed's picture is a photo of any shape: it fills its square
    await page.route('**/storage/v1/object/public/venue-media/**', (route) => route.fulfill({ path: 'public/home/hero.webp' }))
    for (const [table, rows] of Object.entries({ public_venues: venues, reviews })) {
      await page.route(`**/rest/v1/${table}*`, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) }),
      )
    }
    await open(page)
    const section = page.locator('#venues')
    await expect(section.locator('.hp-venue-large')).toContainText('Leonard’s Pickleball')
    await expect(section.locator('#reviews figure')).toHaveCount(4)
    const fromFeed = section.locator('img[src*="venue-media"]')
    await fromFeed.scrollIntoViewIfNeeded()
    await expect.poll(() => fromFeed.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0)
    expect(await fromFeed.evaluate((i) => getComputedStyle(i).objectFit)).toBe('cover')
    await checkPage(page, testInfo, { name: `landing-venues-${theme}`, cards: '.hp-venue-grid > *' })
    await section.getByRole('button', { name: 'Show all 24 venues' }).click()
    await expect(section.locator('.hp-venue-large, .hp-venue')).toHaveCount(24)
    // the button is gone: the first venue it brought in has the focus
    await expect(section.locator('.hp-venue-large, .hp-venue').nth(6)).toBeFocused()
    await checkPage(page, testInfo, { name: `landing-all-venues-${theme}`, cards: '.hp-venue-grid > *' })
    expect(await strayText(page, '#venues')).toEqual([])
    await axe(page)
  })

  test(`the review page, ${theme}`, async ({ page }, testInfo) => {
    await stubNetwork(page)
    await setTheme(page, theme)
    await page.route('**/functions/v1/site-review', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        body: JSON.stringify({ ok: true, message: 'Thanks! We read every review before it shows here.' }),
      }),
    )
    await open(page)
    await page.getByRole('contentinfo').getByRole('link', { name: 'Write a review' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Write a review' })).toBeVisible()
    await expect(page).toHaveTitle('Write a review | Plotline')
    await checkPage(page, testInfo, { name: `review-${theme}`, cards: 'main form' })
    await axe(page)
    await page.getByRole('button', { name: '4 stars' }).click()
    await page.getByLabel('Your name').fill('Ana R.')
    await page.getByLabel('Your review').fill('Easy to book, and the courts were ready.')
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: 'Send review' }).click()
    await expect(page.getByRole('heading', { level: 2 })).toBeFocused()
    await axe(page)
  })

  test(`your own rate, and every answer in the FAQ, ${theme}`, async ({ page }, testInfo) => {
    await stubNetwork(page)
    await setTheme(page, theme)
    await open(page)
    const pricing = page.locator('#pricing')
    await pricing.getByRole('button', { name: '₱600' }).click()
    await pricing.getByRole('button', { name: '3 hours' }).click()
    await expect(pricing.locator('dl').first()).toContainText('₱1,810')
    await checkPage(page, testInfo, { name: `landing-rate-${theme}`, cards: '#pricing .hp-try, .hp-cost-facts > div' })
    const faq = page.locator('#faq')
    for (const tab of await faq.getByRole('tab').all()) {
      await tab.click()
      for (const question of await faq.locator('[role="tabpanel"]:not([hidden]) summary').all()) await question.click()
      expect(await strayText(page, '#faq')).toEqual([])
      await axe(page)
    }
    await checkPage(page, testInfo, { name: `landing-faq-${theme}`, cards: '#faq [role="tabpanel"]:not([hidden]) details' })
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

for (const width of [360, 390, 821, 834, 1000, 1121]) {
  test(`every word stays whole and inside its box at ${width} px, with nothing typed and with the longest name`, async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.endsWith('-laptop'), 'sets its own width, so once per engine')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await stubNetwork(page)
    await page.setViewportSize({ width, height: 900 })
    await open(page)
    expect(await strayText(page, 'main, footer')).toEqual([])
    const hero = page.locator('#contact')
    await hero.getByLabel('Your venue’s name').fill(LONG[1])
    await hero.getByLabel('City or town').fill('Barangay San Antonio de Padua, Cagayan de Oro')
    await hero.getByLabel('Courts').fill('50')
    expect(await strayText(page, 'main, footer')).toEqual([])
    await page.getByRole('button', { name: 'Before', exact: true }).click()
    expect(await strayText(page, '#features')).toEqual([])
    expect(await cutText(page, '#features')).toEqual([])
    await page.getByRole('button', { name: 'With Plotline' }).click()
    expect(await cutText(page, '#features')).toEqual([])
    // the words painted on the court stand clear of the net
    const touching = await page.locator('.hp-kitchen-a, .hp-kitchen-b').evaluateAll((words) => {
      const net = document.querySelector('.hp-net')!.getBoundingClientRect()
      return words.filter((w) => {
        const range = document.createRange()
        range.selectNodeContents(w)
        return [...range.getClientRects()].some((r) => r.left < net.right && r.right > net.left && r.top < net.bottom && r.bottom > net.top)
      }).length
    })
    expect(touching).toBe(0)
  })
}

for (const width of [360, 390, 820]) {
  test(`the day board opens at the evening at ${width} px, and scrolls under its court names`, async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.endsWith('-laptop'), 'sets its own width, so once per engine')
    await stubNetwork(page)
    await page.setViewportSize({ width, height: 800 })
    await open(page)
    const board = page.getByRole('region', { name: 'The day’s bookings by court' })
    const place = () =>
      board.evaluate((el) => {
        const name = el.querySelector('li > b')!.getBoundingClientRect()
        const evening = [...el.querySelectorAll('.hp-block')].find((b) => b.textContent!.startsWith('4–6 PM'))!.getBoundingClientRect()
        return { left: el.scrollLeft, end: el.scrollWidth - el.clientWidth, name: name.left, clear: evening.left - name.right }
      })
    const start = await place()
    // the 4 PM booking is out from under the court's name; on a phone it's the first thing beside it
    expect(start.left).toBeGreaterThan(0)
    expect(start.clear).toBeGreaterThanOrEqual(0)
    if (width < 400) expect(start.clear).toBeLessThan(24)
    for (const left of [0, start.end]) {
      await board.evaluate((el, x) => el.scrollTo({ left: x, behavior: 'instant' }), left)
      expect((await place()).name).toBeCloseTo(start.name, 0)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  })
}

test('the day board starts at 6 AM where nearly the whole day fits', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.endsWith('-laptop'), 'sets its own width, so once per engine')
  await stubNetwork(page)
  for (const width of [1100, 1120]) {
    await page.setViewportSize({ width, height: 800 })
    await open(page)
    expect(await page.getByRole('region', { name: 'The day’s bookings by court' }).evaluate((el) => el.scrollLeft), `${width}`).toBe(0)
  }
})

for (const width of [821, 834, 971, 1120]) {
  test(`the hero's form card leaves the player link free at ${width} px`, async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.endsWith('-laptop'), 'sets its own width, so once per engine')
    await stubNetwork(page)
    await page.setViewportSize({ width, height: 1100 })
    await open(page)
    const link = (await page.locator('.hp-hero-player').boundingBox())!
    const card = (await page.locator('.hp-hero-card').boundingBox())!
    expect(card.y).toBeGreaterThanOrEqual(link.y + link.height)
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

test('the admin video loads nothing until it is asked for, then plays without sound', async ({ page, browserName }) => {
  await stubNetwork(page)
  const asked: string[] = []
  page.on('request', (r) => {
    if (/admin-demo\./.test(r.url())) asked.push(r.url())
  })
  await open(page)
  await page.locator('#tour').scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  expect(asked).toEqual([])
  await page.getByRole('button', { name: 'Watch the admin in 70 seconds' }).click()
  const video = page.locator('#tour video')
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { message: browserName }).toBeGreaterThanOrEqual(2)
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true)
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0)
})

test('the venues have three placeholders while the feed loads, each with a height', async ({ page }, testInfo) => {
  await stubNetwork(page)
  await page.route('**/rest/v1/public_venues*', () => {}) // never answers, so the page never goes quiet: no `open` here
  await page.goto('/')
  const wait = page.locator('#venues').getByRole('status')
  await wait.scrollIntoViewIfNeeded()
  const boxes = await wait.locator('span').evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map((b) => [b.width, b.height]))
  expect(boxes).toHaveLength(3)
  for (const [width, height] of boxes) {
    expect(width).toBeGreaterThan(200)
    expect(height).toBeGreaterThan(100)
  }
  await checkPage(page, testInfo, { name: 'landing-venues-loading', cards: '.hp-venue-wait span' })
})

test('the landing page holds still while it loads', async ({ page }) => {
  await stubNetwork(page)
  await feed(page, ['Leonard’s Pickleball', 'PRJ Pickle Court Sports Center', 'Three S Paddle Court'])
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

test('the homepage’s largest paint is in the hero, and none of Paddle Stack’s styles or code load with it', async ({ page }) => {
  await stubNetwork(page)
  await feed(page, ['Leonard’s Pickleball', 'PRJ Pickle Court Sports Center', 'Three S Paddle Court'])
  const files: string[] = []
  page.on('request', (r) => files.push(r.url()))
  await page.addInitScript(() => {
    const w = window as unknown as { largest: string }
    w.largest = PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint') ? '' : 'not measured'
    if (w.largest) return
    new PerformanceObserver((list) => {
      const last = list.getEntries().at(-1) as unknown as { element: Element | null }
      w.largest = last.element?.closest('.hp-hero') ? 'hero' : (last.element?.outerHTML.slice(0, 200) ?? 'gone')
    }).observe({ type: 'largest-contentful-paint', buffered: true })
  })
  await open(page)
  expect(await page.evaluate(() => (window as unknown as { largest: string }).largest)).toMatch(/^(hero|not measured)$/)
  expect(files.filter((f) => /StackPage|PlayerView|stack-|Bricolage/i.test(new URL(f).pathname + new URL(f).search))).toEqual([])
  const rules = await page.evaluate(() =>
    [...document.styleSheets].filter((s) => s.href?.startsWith(location.origin)).flatMap((s) => [...s.cssRules].map((r) => r.cssText)),
  )
  expect(rules.length).toBeGreaterThan(100)
  expect(rules.filter((r) => /\.(paddle-stack|stack-|sb-|sc-|lv-|rc-|st-)/.test(r))).toEqual([])
})

test('the header’s logo lines up with the footer’s, and the open menu with both, on every page', async ({ page }) => {
  await stubNetwork(page)
  const left = (selector: string) => page.locator(selector).evaluate((e) => e.getBoundingClientRect().left)
  // This project's own size, then 1000 px: no size in the matrix is between 821 and 1120 px, where the menu has its own padding.
  for (const width of [page.viewportSize()!.width, 1000]) {
    await page.setViewportSize({ width, height: 800 })
    for (const path of ['/', '/terms', '/review', '/paddle-stack']) {
      await page.goto(path)
      await page.getByRole('heading', { level: 1 }).waitFor()
      const logo = await left('.nav .logo')
      expect(Math.abs(logo - (await left('.hp-foot-brand'))), `${path} at ${width} px`).toBeLessThanOrEqual(1)
      const menu = page.getByRole('button', { name: 'Menu' })
      if (!(await menu.isVisible())) continue
      await menu.click()
      expect(Math.abs(logo - (await left('#menupanel a:first-child'))), `${path} at ${width} px, the menu`).toBeLessThanOrEqual(1)
    }
  }
})
