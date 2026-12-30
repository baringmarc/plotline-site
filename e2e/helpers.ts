// Shared checks for the device-matrix specs (TASKS.md, Milestone 8 "Device matrix").
// The callbacks passed to page.evaluate run in the browser, so this file needs the DOM types (tsconfig.node has none).
/// <reference lib="dom" />
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test'
import { findOverlaps, type Box } from './overlap.ts'
import type { Theme } from './matrix.ts'

/** Hosts the page may really reach: the preview server and Google Fonts (so screenshots show the real type). */
function allowed(url: URL): boolean {
  return (
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  )
}

/**
 * Answers every other request with an empty 200, so no test touches production (the build uses `.env.production`).
 * Supabase REST reads get `[]`, so live lists show their empty state. WebSockets off the allowed hosts are mocked and
 * never connect (since T6.9 the organizer's page joins its stack's Realtime channel whenever a live key is saved).
 */
export async function stubNetwork(page: Page): Promise<void> {
  await page.routeWebSocket((url) => !allowed(url), () => {})
  await page.route(
    (url) => !allowed(url),
    (route) => {
      const url = new URL(route.request().url())
      if (url.pathname.startsWith('/rest/v1/')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
      }
      return route.fulfill({ status: 200, body: '' })
    },
  )
}

/** Collects console errors and uncaught page errors from now on; call the returned function to read them. */
export function watchConsole(page: Page): () => string[] {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(err.message))
  return () => [...errors]
}

/** The site follows `prefers-color-scheme`; there is no theme switch. */
export async function setTheme(page: Page, theme: Theme): Promise<void> {
  await page.emulateMedia({ colorScheme: theme })
  // No smooth scrolling: filling a box scrolls to it, and a click measured on the way lands where the button was.
  await page.addInitScript(() => {
    const still = () => document.documentElement.style.setProperty('scroll-behavior', 'auto')
    if (document.documentElement) still()
    else document.addEventListener('DOMContentLoaded', still)
  })
}

const consoles = new WeakMap<Page, () => string[]>()

/** `watchConsole`, remembered per page so `checkPage` can read it. */
export function watch(page: Page): () => string[] {
  const read = watchConsole(page)
  consoles.set(page, read)
  return read
}

export type CheckOptions = {
  /** The screenshot's file name, without `.png`. */
  name: string
  /** CSS selector for the page's cards; no two visible ones may overlap. */
  cards: string
  /** Console errors to check; defaults to the page's `watch()` collector, if any. */
  errors?: () => string[]
}

/** No sideways scroll, no overlapping cards, no console errors; saves a full-page screenshot under `test-results/`. */
export async function checkPage(page: Page, testInfo: TestInfo, options: CheckOptions): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, `sideways scroll on ${options.name}`).toBeLessThanOrEqual(clientWidth)

  const boxes: Box[] = await page.locator(options.cards).evaluateAll((els) =>
    els
      .filter((el) => {
        const style = getComputedStyle(el)
        return style.visibility !== 'hidden' && style.display !== 'none'
      })
      .map((el, i) => {
        const r = el.getBoundingClientRect()
        const label = `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').trim().replace(/\s+/g, '.')}#${i}`
        return { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height, label }
      }),
  )
  const overlaps = findOverlaps(boxes).map(([a, b]) => `${a.label} × ${b.label}`)
  expect(overlaps, `overlapping cards on ${options.name}`).toEqual([])

  const errors = (options.errors ?? consoles.get(page))?.() ?? []
  expect(errors, `console errors on ${options.name}`).toEqual([])

  // From the top, so the sticky nav and fixed layers (the TV board) sit where a visitor first sees them.
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: testInfo.outputPath(`${options.name}.png`), fullPage: true })
}

/**
 * Text inside `root` that sticks out of the painted box it stands in, or that breaks in the middle of a word (words of
 * 20 letters or more have to). Text a box cuts short on purpose is left out.
 */
export async function strayText(page: Page, root: string): Promise<string[]> {
  return page.locator(root).evaluateAll((roots) => {
    const stray = new Set<string>()
    const painted = (el: Element) => {
      const s = getComputedStyle(el)
      return s.display !== 'inline' && (s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderLeftWidth) + parseFloat(s.borderRightWidth) > 0)
    }
    for (const top of roots) {
      const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement!
        if (!parent.checkVisibility({ visibilityProperty: true }) || parent.closest('.sr-only, svg, script, style')) continue
        let box: Element = parent
        let cut = false
        while (box !== top && !painted(box)) {
          cut ||= getComputedStyle(box).overflowX !== 'visible'
          box = box.parentElement!
        }
        if (cut || getComputedStyle(box).overflowX !== 'visible') continue
        const edge = box.getBoundingClientRect()
        for (const word of node.textContent!.matchAll(/\S+/g)) {
          const range = document.createRange()
          range.setStart(node, word.index)
          range.setEnd(node, word.index + word[0].length)
          const lines = [...range.getClientRects()].filter((r) => r.width > 0)
          if (lines.some((r) => r.right > edge.right + 1 || r.left < edge.left - 1)) stray.add(`out of its box: ${word[0]}`)
          const rows = new Set(lines.map((r) => Math.round(r.top)))
          if (rows.size > 1 && word[0].length < 20 && !/[-–/]/.test(word[0])) stray.add(`broken: ${word[0]}`)
        }
      }
    }
    return [...stray]
  })
}

/** The one-line names and notes (`.hp-cut`) in `root` that don't fit and end in "…". */
export async function cutText(page: Page, root: string): Promise<string[]> {
  return page
    .locator(`${root} .hp-cut`)
    .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.textContent ?? ''))
}

/** The width a standings table needs before Win % has a column of its own (`st-table` in stack.css). */
const WIN_COLUMN_FROM = 520

/**
 * The standings table's Win % (T12.2): under W–L where the table is narrow, a column of its own where it isn't, never
 * both; a screen reader hears "Win %" with the number either way; no cell's text leaves its cell. `rows` are some of
 * its players' records and percents; `points` is false in a Winner only session.
 */
export async function checkWinPercent(table: Locator, rows: [record: string, percent: string][], points = true): Promise<void> {
  const width = await table.evaluate((el) => el.parentElement!.clientWidth)
  const own = width >= WIN_COLUMN_FROM
  const headers = ['#', 'Player', 'Last games', 'W–L', ...(own ? ['Win %'] : []), ...(points ? ['+/−'] : [])]
  await expect(table.getByRole('columnheader')).toHaveCount(headers.length)
  for (const name of headers) await expect(table.getByRole('columnheader', { name, exact: true }), `${name} at ${width} px`).toBeVisible()
  for (const [record, percent] of rows) {
    const row = table.getByRole('row').filter({ has: table.page().getByRole('cell', { name: own ? record : `${record} Win % ${percent}`, exact: true }) })
    await expect(row.first(), `${record}, ${percent} at ${width} px`).toBeVisible()
    if (own) await expect(row.first().getByRole('cell', { name: percent, exact: true })).toBeVisible()
  }
  const wrong = await table.evaluate((el) => {
    const out: string[] = []
    if (el.scrollWidth > el.parentElement!.clientWidth) out.push(`the table is ${el.scrollWidth} px wide`)
    for (const row of el.querySelectorAll('tr')) {
      const last = [...row.children].filter((c) => c.getBoundingClientRect().width > 0).at(-1)!
      if (getComputedStyle(last).paddingRight !== '0px') out.push('the last column stops short of the edge')
    }
    for (const cell of el.querySelectorAll('th, td')) {
      const box = cell.getBoundingClientRect()
      if (box.width === 0) continue
      const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        if (t.parentElement!.closest('.sr-only')) continue
        const range = document.createRange()
        range.selectNodeContents(t)
        for (const r of range.getClientRects()) {
          if (r.width > 0 && (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1)) out.push(`"${t.textContent}" leaves its cell`)
        }
      }
    }
    return [...new Set(out)]
  })
  expect(wrong, `at ${width} px`).toEqual([])
}
