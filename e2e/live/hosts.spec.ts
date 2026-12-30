// Two hosts on one live session (TASKS.md T12.5), in Chromium against court-booking-system's local stack: the real
// `publish_live_stack` and Realtime between two browsers. The organizer goes live and adds a co-host, whose phone opens the
// link they were sent (T12.6).
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'

const STUB_TURNSTILE = `window.turnstile = { render(el, o) { setTimeout(() => o.callback('local-token'), 0); return 'w' }, reset() {}, remove() {} };`
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }
const SESSION = 'plotline.paddle-stack'
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kim', 'Leo']

/** What this device has saved: the whole session as text, and whether it ended. */
const saved = (page: Page) =>
  page.evaluate((key) => {
    const { session, ended } = JSON.parse(localStorage.getItem(key) ?? '{}') as { session?: string; ended?: boolean }
    return { session, ended }
  }, SESSION)

type SavedGame = { court: number; status: string; scoreA?: number; scoreB?: number }
const games = async (page: Page) => (JSON.parse((await saved(page)).session!) as { session: { games: SavedGame[] } }).session.games
const scored = async (page: Page) => (await games(page)).filter((g) => g.status === 'scored')

/** Both devices hold the very same session. */
async function expectSameBoard(a: Page, b: Page) {
  await expect.poll(async () => (await saved(b)).session === (await saved(a)).session, { timeout: 20_000 }).toBe(true)
}

/** The organizer goes live on two courts, on a phone, and a second phone opens the co-host link. */
async function twoHosts(browser: Browser, names = NAMES): Promise<{ a: Page; b: Page; link: string }> {
  const a = await (await browser.newContext(PHONE)).newPage()
  await a.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: STUB_TURNSTILE }),
  )
  await a.goto('/paddle-stack')
  await a.getByRole('textbox', { name: 'Players', exact: true }).fill(names.join('\n'))
  await a.getByRole('button', { name: /^Start with / }).click()
  await a.getByRole('button', { name: 'Go live', exact: true }).click()
  await a.getByRole('dialog', { name: 'Live link' }).getByRole('button', { name: 'Go live', exact: true }).click()
  await expect(a.getByLabel('Live status')).toHaveText('Live')
  await a.getByRole('button', { name: 'Add a co-host' }).click()
  const link = await a.getByRole('textbox', { name: 'Link for a co-host' }).inputValue()
  await a.keyboard.press('Escape')

  const b = await (await browser.newContext(PHONE)).newPage()
  await b.goto(link)
  // The board opens as it stands, not a start screen, and the key is out of the address bar.
  await expect(b.getByText('You’re a co-host')).toBeVisible()
  await expect(b).toHaveURL(/\/paddle-stack$/)
  await expectSameBoard(a, b)
  return { a, b, link }
}

/** Taps the first side on this court and picks the loser's score. */
async function score(page: Page, court: number, loser: number) {
  await page.getByRole('region', { name: `Court ${court}` }).getByRole('button', { name: new RegExp(` won, court ${court}$`) }).first().click()
  await page.getByRole('dialog', { name: `Court ${court}: who won?` }).getByRole('button', { name: `Loser scored ${loser}` }).click()
}

test('two hosts run one session: each sees the other’s changes, and either ends it for both', async ({ browser }) => {
  const { a, b, link } = await twoHosts(browser)

  await score(a, 1, 4)
  await expect.poll(async () => (await scored(b)).length, { timeout: 8_000 }).toBe(1)
  await score(b, 2, 6)
  await expect.poll(async () => (await scored(a)).length, { timeout: 8_000 }).toBe(2)
  await expectSameBoard(a, b)

  // The other host's change took the undo steps with it.
  await a.getByRole('button', { name: 'Session menu' }).click()
  await expect(a.getByRole('dialog', { name: 'Session menu' }).getByRole('button', { name: 'Undo' })).toBeDisabled()
  await a.keyboard.press('Escape')

  // At the same moment, on two courts: both results are kept, and both boards end up the same.
  await Promise.all([score(a, 1, 1), score(b, 2, 2)])
  await expect.poll(async () => (await scored(a)).length, { timeout: 15_000 }).toBe(4)
  await expect.poll(async () => (await scored(b)).length, { timeout: 15_000 }).toBe(4)
  await expectSameBoard(a, b)

  await b.getByRole('button', { name: 'Session menu' }).click()
  await b.getByRole('dialog', { name: 'Session menu' }).getByRole('button', { name: 'End session' }).click()
  await b.getByRole('button', { name: 'Yes, end it' }).click()
  await expect(a.getByRole('heading', { name: 'Final standings' })).toBeVisible({ timeout: 8_000 })
  expect(await saved(a)).toEqual(await saved(b))

  // The link stopped working with it.
  const late = await (await browser.newContext(PHONE)).newPage()
  await late.goto(link)
  await expect(late.getByRole('alert')).toHaveText(/ended or expired/)
})

test('a made-up key for the organizer’s own code changes nothing on their phone, and a co-host can add another', async ({ browser }) => {
  const { a, b, link } = await twoHosts(browser)
  await a.goto(link.replace(/key=.*/, 'key=made-up'))
  await expect(a.getByRole('alert')).toHaveText(/doesn’t work/)
  await score(a, 1, 4)
  await expect.poll(async () => (await scored(b)).length, { timeout: 8_000 }).toBe(1)

  await b.getByRole('button', { name: 'Live', exact: true }).click()
  await b.getByRole('button', { name: 'Add a co-host' }).click()
  await expect(b.getByRole('textbox', { name: 'Link for a co-host' })).toHaveValue(link)
  const c = await (await browser.newContext(PHONE)).newPage()
  await c.goto(link)
  await expect(c.getByText('You’re a co-host')).toBeVisible()
  await score(c, 2, 6)
  await expect.poll(async () => (await scored(a)).length, { timeout: 8_000 }).toBe(2)
  await expectSameBoard(a, c)
})

test('the same game scored on both phones: the first is kept, the second is told', async ({ browser }) => {
  // The longest names, on the narrowest phone: the message names two of them.
  const { a, b } = await twoHosts(browser, NAMES.map((n) => `${n} ${'Montgomery-Villanueva'.slice(0, 23 - n.length)}`))
  await Promise.all([score(a, 1, 3), score(b, 1, 8)])

  const told = (page: Page) => page.getByText(/^Another host got there first/)
  await expect.poll(async () => (await told(a).count()) + (await told(b).count()), { timeout: 10_000 }).toBe(1)
  await expectSameBoard(a, b)
  expect(await scored(a)).toHaveLength(1)

  for (const page of [a, b]) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    const axe = await new AxeBuilder({ page }).analyze()
    expect(axe.violations).toEqual([])
  }
})

test('a host who loses the network keeps scoring, and what still fits goes in when it is back', async ({ browser }) => {
  test.setTimeout(90_000)
  const { a, b } = await twoHosts(browser)
  // Nothing gets through from b: no publish, no read, no channel.
  await b.route(/\/rest\/v1\/rpc\//, (route) => route.abort())
  await b.context().setOffline(true)
  await score(b, 2, 5)
  await score(b, 2, 7)
  await score(a, 1, 4)
  await expect.poll(async () => (await scored(a)).length).toBe(1)

  await b.unroute(/\/rest\/v1\/rpc\//)
  await b.context().setOffline(false)
  await expectSameBoard(a, b)
  // Court 2's own game counts. The one b started offline had players a had already sent to court 1.
  const results = (await scored(a)).map((g) => [g.court, Math.min(g.scoreA!, g.scoreB!)])
  expect(results).toContainEqual([1, 4])
  expect(results).toContainEqual([2, 5])
})
