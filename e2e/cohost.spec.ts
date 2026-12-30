// The co-host link in every device-matrix project, both themes (TASKS.md T12.6): the second part of the Live link
// dialog, and every way of opening `/paddle-stack?host=<code>#key=<secret>`. The build points at production, so the two
// RPCs are answered here as court-booking-system's `publish_live_stack` and `get_live_stack` do; the real ones are in
// `e2e/live/hosts.spec.ts`.
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { createSession, fillCourts, serialize } from '../src/features/stack/engine.ts'
import { buildSnapshot } from '../src/features/stack/live/snapshot.ts'
import type { Session } from '../src/features/stack/types.ts'
import { checkPage, setTheme, strayText, stubNetwork, watch } from './helpers.ts'
import { themes } from './matrix.ts'
import { worstStandings } from './worstStandings.ts'

const CODE = 'MatrixCode_1-x'
const SECRET = 'MatrixSecret_42-abcdefghijklmnopqrstuvwxyz0123456'
const LINK = `/paddle-stack?host=${CODE}#key=${SECRET}`
const KEY = 'plotline.paddle-stack.live'
/** The live key of a session this device runs itself. */
const OWN = { code: 'OwnCode', secret: 'OwnSecret', version: 7 }
const STACK = 'plotline.paddle-stack'
const boardCards = '.sb-header, .cohost-inapp, .sb-courts > *, .sb-next, .sb-courts-row, .sb-line, .sb-standings'

/** Long names, a long title, 20 players and a long night behind them (L7). */
const board = (): Session => ({ ...worstStandings(20), title: 'Sunday Open Play at the covered courts (ALL LEVELS WELCOME)' })
const own = () => fillCourts(createSession({ format: 'fair', courts: 1, title: 'My own Tuesday', names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'] }))

type Server = {
  /** What `get_live_stack` answers with; null is an unknown code. */
  stack?: Record<string, unknown> | null
  /** The hint a check of the key (version 0) gets. */
  check?: string
}

/** Answers the two RPCs, and collects what was published and every address asked for. */
async function serve(page: Page, { stack, check = 'stale_version' }: Server = {}) {
  const published: { p_version: number; p_secret: string }[] = []
  const urls: string[] = []
  page.on('request', (r) => urls.push(`${r.url()} ${r.headers().referer ?? ''}`))
  const refuse = (hint: string) => ({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'P0001', message: hint, hint, details: null }) })
  await page.route(
    (url) => url.pathname.endsWith('/rpc/get_live_stack'),
    (route) => {
      const { p_code } = route.request().postDataJSON() as { p_code: string }
      // The device's own live session is as it left it.
      const mine = { title: own().title, courts: 1, snapshot: buildSnapshot(own()) }
      return route.fulfill(
        stack === null
          ? refuse('not_found')
          : {
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({ title: board().title, courts: board().courts, snapshot: buildSnapshot(board()), version: 7, ended: false, expires_at: '2027-01-01T12:00:00+00:00', venue: null, ...stack, ...(p_code === OWN.code && mine) }),
            },
      )
    },
  )
  await page.route(
    (url) => url.pathname.endsWith('/rpc/publish_live_stack'),
    (route) => {
      const body = route.request().postDataJSON() as (typeof published)[number]
      if (body.p_version === 0) return route.fulfill(refuse(check))
      published.push(body)
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ version: body.p_version, expires_at: '2027-01-01T12:00:00+00:00' }) })
    },
  )
  return { published, urls }
}

async function prepare(page: Page, theme: (typeof themes)[number], server?: Server) {
  const read = watch(page)
  await stubNetwork(page)
  const seen = await serve(page, server)
  await page.routeWebSocket(/\/realtime\//, () => {})
  await setTheme(page, theme)
  // The clipboard and the share sheet, the same in every browser: each keeps what it was given.
  await page.addInitScript(() => {
    const kept = { copied: [] as string[], shared: [] as unknown[] }
    Object.assign(window, { kept })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string) => Promise.resolve(void kept.copied.push(t)) } })
    Object.defineProperty(navigator, 'share', { configurable: true, value: (d: unknown) => Promise.resolve(void kept.shared.push(d)) })
  })
  // The browser logs every 400, and a good key's check is one.
  const errors = () => read().filter((e) => !/Failed to load resource|status of 400/.test(e))
  return { ...seen, errors }
}
const kept = (page: Page) => page.evaluate(() => (window as unknown as { kept: { copied: string[]; shared: { title: string; url: string }[] } }).kept)
const stored = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem(k), key)
/** Opens another page once this one's fonts are in: Firefox logs a download that is cut short as an error. */
async function go(page: Page, path: string) {
  await page.evaluate(() => document.fonts.ready)
  await page.goto(path)
}
/** A session saved on this device before the link is opened. */
async function saveSession(page: Page, session: Session, liveKey?: object) {
  await go(page, '/privacy')
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [STACK, JSON.stringify({ ended: false, session: serialize(session) })])
  if (liveKey) await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(liveKey)])
}

/** No accessibility violations, every control at least 44 px both ways, no text out of its box or cut mid-word. */
async function checkScope(page: Page, scope: string) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))))
  const axe = await new AxeBuilder({ page }).include(scope).analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
  const small = await page.locator(`${scope} button`).evaluateAll((els) =>
    els
      .map((el) => ({ r: el.getBoundingClientRect(), name: el.getAttribute('aria-label') ?? el.textContent }))
      .filter(({ r }) => r.width > 0 && (r.width < 43.5 || r.height < 43.5))
      .map(({ r, name }) => `${name} ${Math.round(r.width)}×${Math.round(r.height)}`),
  )
  expect(small).toEqual([])
  expect(await strayText(page, scope)).toEqual([])
}

for (const theme of themes) {
  test.describe(`co-host link, ${theme}`, () => {
    test('opens the board as it stands, and hands the link on', async ({ page }, testInfo) => {
      const { published, urls, errors } = await prepare(page, theme)
      await go(page, LINK)
      await expect(page.getByRole('heading', { level: 1, name: board().title })).toBeFocused()
      await expect(page.locator('.sb-header')).toContainText('You’re a co-host')
      await expect(page).toHaveURL(/\/paddle-stack$/)
      expect(await stored(page, STACK)).toContain(JSON.stringify(serialize(board())).slice(1, -1))
      expect(JSON.parse((await stored(page, KEY))!)).toMatchObject({ code: CODE, secret: SECRET, version: 7, cohost: true })
      expect(published).toEqual([])
      await checkScope(page, '.sb-header')
      await checkPage(page, testInfo, { name: `cohost-board-${theme}`, cards: boardCards, errors })

      await page.getByRole('button', { name: 'Live', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Live link' })
      const origin = new URL(page.url()).origin
      const players = dialog.getByRole('region', { name: 'For players' })
      await expect(players.getByRole('textbox', { name: 'Link for players' })).toHaveValue(`${origin}/paddle-stack/live/${CODE}`)
      expect(await dialog.innerHTML()).not.toContain(SECRET)
      await dialog.getByRole('button', { name: 'Add a co-host' }).click()
      const cohost = dialog.getByRole('region', { name: 'For a co-host' })
      const field = cohost.getByRole('textbox', { name: 'Link for a co-host' })
      await expect(field).toHaveValue(origin + LINK)
      await expect(field).toBeFocused()
      await cohost.getByRole('button', { name: 'Copy link' }).click()
      await expect(cohost.getByText('Link copied.')).toBeVisible()
      await cohost.getByRole('button', { name: 'Send link' }).click()
      await players.getByRole('button', { name: 'Copy link' }).click()
      await players.getByRole('button', { name: 'Send link' }).click()
      expect(await kept(page)).toMatchObject({
        copied: [origin + LINK, `${origin}/paddle-stack/live/${CODE}`],
        shared: [{ url: origin + LINK }, { url: `${origin}/paddle-stack/live/${CODE}` }],
      })
      await checkScope(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `cohost-links-${theme}`, cards: '.sb-sheet > *', errors })
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Live', exact: true })).toBeFocused()

      // The key was never in an address, nor in the one a request came from.
      expect(urls.filter((u) => u.includes(SECRET))).toEqual([])
      expect(await page.evaluate(() => JSON.stringify(history.state) + location.href)).not.toContain(SECRET)
    })

    test('a session already here asks first', async ({ page }, testInfo) => {
      const { errors } = await prepare(page, theme)
      await saveSession(page, own(), OWN)
      const before = [await stored(page, STACK), await stored(page, KEY)]
      await go(page, LINK)
      const ask = page.getByRole('alertdialog')
      await expect(ask).toBeVisible()
      await checkScope(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `cohost-ask-${theme}`, cards: '.sb-sheet > *', errors })
      await page.keyboard.press('Escape')
      await expect(ask).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1, name: 'My own Tuesday' })).toBeFocused()
      expect([await stored(page, STACK), await stored(page, KEY)]).toEqual(before)

      await go(page, '/privacy')
      await go(page, LINK)
      await ask.getByRole('button', { name: 'Open the live session' }).click()
      await expect(page.getByRole('heading', { level: 1, name: board().title })).toBeFocused()
      expect(JSON.parse((await stored(page, KEY))!)).toMatchObject({ code: CODE, secret: SECRET })
    })

    const refused: [string, Server, RegExp][] = [
      ['a wrong key', { check: 'forbidden' }, /doesn’t work/],
      ['an unknown code', { stack: null, check: 'not_found' }, /ended or expired/],
      ['a session that has ended', { stack: { ended: true }, check: 'ended' }, /ended or expired/],
      ['a board from a page too old to host from', { stack: { snapshot: { ...buildSnapshot(board()), save: undefined } } }, /can’t be run from a second device/],
    ]
    test('links that can’t be opened say why, and leave the device alone', async ({ page }, testInfo) => {
      for (const [name, server, words] of refused) {
        await page.unrouteAll({ behavior: 'ignoreErrors' })
        const { errors } = await prepare(page, theme, server)
        await go(page, '/privacy')
        await go(page, LINK)
        await expect(page.getByRole('alert'), name).toHaveText(words)
        // On the screen as it opens, not under the start form.
        await expect(page.getByRole('alert'), name).toBeInViewport({ ratio: 1 })
        await expect(page).toHaveURL(/\/paddle-stack$/)
        expect([await stored(page, STACK), await stored(page, KEY)], name).toEqual([null, null])
        await checkPage(page, testInfo, { name: `cohost-refused-${name.replace(/ /g, '-')}-${theme}`, cards: '.st-card, .stack-guide-grid > *', errors })
      }
      const axe = await new AxeBuilder({ page }).analyze()
      expect(axe.violations.map((v) => v.id)).toEqual([])
    })
  })

  test.describe(`co-host link inside Messenger, ${theme}`, () => {
    test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/500.0.0]' })

    test('the note copies the link for Safari or Chrome, and closes', async ({ page }, testInfo) => {
      const { errors } = await prepare(page, theme)
      await go(page, LINK)
      const note = page.getByRole('region', { name: 'Open in Safari or Chrome' })
      await expect(note).toBeVisible()
      await note.getByRole('button', { name: 'Copy link' }).click()
      await expect(note.getByText('Link copied.')).toBeVisible()
      expect((await kept(page)).copied).toEqual([new URL(page.url()).origin + LINK])
      await checkScope(page, '.cohost-inapp')
      await checkPage(page, testInfo, { name: `cohost-messenger-${theme}`, cards: boardCards, errors })
      await note.getByRole('button', { name: 'Close' }).click()
      await expect(note).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
      await page.evaluate(() => document.fonts.ready)
      await page.reload()
      await expect(page.getByRole('heading', { level: 1, name: board().title })).toBeVisible()
      await expect(note).toHaveCount(0)
    })
  })
}
