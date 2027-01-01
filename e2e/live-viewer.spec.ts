// `/paddle-stack/live/<code>` in every device-matrix project, both themes (TASKS.md T6.4): a venue's stack mid-play
// and its final standings. The build points at production, so `get_live_stack` is answered here with a stack made
// by the engine, and the Realtime WebSocket is held open without answering (the page stays on its first read).
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { addPlayers, createSession, fillCourts, recordScore, timeOut } from '../src/features/stack/engine.ts'
import { buildSnapshot } from '../src/features/stack/live/snapshot.ts'
import type { Game, Session } from '../src/features/stack/types.ts'
import { checkPage, checkWinPercent, setTheme, stubNetwork, watch } from './helpers.ts'
import { themes } from './matrix.ts'
import { worstStandings } from './worstStandings.ts'

const NAMES = ['Ana', 'Ben', 'Carla', 'Dante', 'Ella', 'Felix', 'Gia', 'Hugo', 'Ines', 'Jun', 'Kiko', 'Lea']
const cards = '.lv-header, .stack-viewer-venue, .lv-me, .lv-court, .lv-panel, .lv-actions, .rc-hero, .rc-find, .rc-panel, .rc-actions, aside.stack-venue'

const HARD = ['Maria Consolacion dela Cruz-Villanueva', 'Juan dela Cruz', 'Jose Miguel de la Cruz', 'Bartholomew Christopher Santos III', 'Ma. Theresa Cruz', 'Ana']

/** 30 players with hard names, the same four winning twice, the last one on a break. */
function hardStack() {
  const names = Array.from({ length: 30 }, (_, i) => (i < HARD.length ? HARD[i] : `${HARD[i % HARD.length]} ${i}`))
  let s = fillCourts(addPlayers(createSession({ format: 'fair', courts: 3, title: 'Sunday Open Play (ALL LEVELS)' }), names))
  const won = ['x', 'y'].flatMap((n) => s.games.map((g) => ({ ...g, id: `${g.id}${n}`, status: 'scored' as const, scoreA: 11, scoreB: 5 })))
  s = { ...s, games: [...won, ...s.games] }
  return timeOut(s, s.line[s.line.length - 1])
}

function stack(ended: boolean, hard = false, s = hard ? hardStack() : midStack()) {
  return {
    title: s.title,
    courts: s.courts,
    snapshot: buildSnapshot(s),
    version: 7,
    ended,
    expires_at: '2026-11-20T12:00:00+00:00',
    venue: { name: 'Claudex Courts', slug: 'claudex-courts', logo_path: null },
  }
}

function midStack() {
  let s = createSession({ format: 'fair', courts: 2, title: 'Sunday Open Play (ALL LEVELS)' })
  s = fillCourts(addPlayers(s, NAMES))
  s = fillCourts(recordScore(s, s.games[0].id, 11, 7))
  s = fillCourts(recordScore(s, s.games[2].id, 11, 9))
  s = timeOut(s, s.line[s.line.length - 1])
  return s
}

/** T12.3 at its worst (L7): the longest name with three long-named partners tied at 2–0, uneven averages, and a game on court. */
function statsStack(): Session {
  const s = fillCourts(addPlayers(createSession({ format: 'fair', courts: 1, title: 'Sunday Open Play (ALL LEVELS)' }), [...HARD, 'Kiko', 'Lea']))
  const id = (i: number) => s.players[i].id
  const game = (n: number, partner: number, scoreA: number, scoreB: number): Game => ({
    id: `s${n}`,
    court: 1,
    teamA: [id(0), id(partner)],
    teamB: [id(4), id(5)],
    status: 'scored',
    scoreA,
    scoreB,
  })
  const played = [1, 1, 2, 2, 3, 3].map((partner, i) => game(i, partner, 11, i % 2 ? 9 : 7))
  return { ...s, games: [...played, game(6, 6, 5, 11), ...s.games] }
}
const STATS = [
  ['Average points', '10.1 scored, 8.4 given up'],
  ['Best partner', `${HARD[1]}, ${HARD[2]}, ${HARD[3]}, 2–0 together`],
  ['Best win streak', '6 in a row'],
]
const statsIn = (scope: Locator) => scope.locator('dl > div').evaluateAll((rows) => rows.map((r) => [...r.children].map((c) => c.textContent)))

/** Words that a line break cuts in two, no accessibility violations, and every control at least 44 px (T10.6a). */
async function checkHard(page: Page, scope: string) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))))
  const axe = await new AxeBuilder({ page }).include(scope).analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
  const wrong = await page.locator(scope).evaluate((root) => {
    const out: string[] = []
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      if (t.parentElement!.closest('.sr-only, select')) continue
      for (const m of t.textContent!.matchAll(/[^\s-]+/g)) {
        const range = document.createRange()
        range.setStart(t, m.index)
        range.setEnd(t, m.index + m[0].length)
        if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) out.push(`${m[0]} is broken in "${t.textContent}"`)
      }
    }
    for (const el of root.querySelectorAll('button, select, a.btn')) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && (r.width < 43.5 || r.height < 43.5)) out.push(`${el.textContent} is ${Math.round(r.width)}×${Math.round(r.height)}`)
    }
    return out
  })
  expect(wrong).toEqual([])
}

async function open(page: Page, theme: (typeof themes)[number], ended: boolean, hard = false, session?: Session) {
  watch(page)
  await stubNetwork(page)
  await page.route(
    (url) => url.pathname.endsWith('/rest/v1/rpc/get_live_stack'),
    (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(stack(ended, hard, session)) }),
  )
  await page.routeWebSocket(/\/realtime\//, () => {})
  await setTheme(page, theme)
  await page.goto('/paddle-stack/live/MatrixCode_1')
}

for (const theme of themes) {
  test.describe(`live stack player view, ${theme}`, () => {
    test('mid-play', async ({ page }, testInfo) => {
      await open(page, theme, false)
      await expect(page.getByRole('region', { name: /^Court 2\b/ })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Book a court' })).toHaveAttribute('href', 'https://claudex-courts.plotline.fit/book')
      // The board has its own header (T10.6a); the site's comes back once the stack has ended.
      await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
      await checkPage(page, testInfo, { name: `live-viewer-${theme}`, cards })
      await page.getByRole('button', { name: 'Full standings' }).click()
      await expect(page.getByRole('dialog', { name: 'Standings' }).getByRole('table', { name: 'Standings' })).toBeVisible()
      await checkPage(page, testInfo, { name: `live-viewer-standings-${theme}`, cards: '.sb-sheet > *' })
    })

    test('the recap with long names and 30 players (T10.6b)', async ({ page }, testInfo) => {
      test.slow() // many axe runs: about 10 s alone, over 30 s on a busy machine
      await open(page, theme, true, true)
      const recap = page.getByRole('region', { name: 'Final standings' })
      await expect(recap).toBeVisible()
      await checkHard(page, '.stack-viewer')
      await checkPage(page, testInfo, { name: `live-recap-hard-${theme}`, cards })
      const find = recap.getByRole('searchbox', { name: 'Find your name' })
      await find.fill('ma')
      await checkHard(page, '.stack-viewer')
      const found = recap.getByRole('listitem').getByRole('button').first()
      const player = (await found.textContent())!
      await found.click()
      await expect(page.getByRole('dialog', { name: player, exact: true })).toBeVisible()
      await checkHard(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `live-recap-hard-player-${theme}`, cards: '.sb-sheet > *' })
      await page.keyboard.press('Escape')
      await find.fill('')
      for (const name of ['Full standings', 'All games']) {
        await recap.getByRole('button', { name, exact: true }).click()
        await checkHard(page, '.sb-sheet')
        await checkPage(page, testInfo, { name: `live-recap-hard-${name.split(' ')[1]}-${theme}`, cards: '.sb-sheet > *' })
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog', { name })).toHaveCount(0)
      }
    })

    test('long names and 30 players (T10.6a)', async ({ page }, testInfo) => {
      await open(page, theme, false, true)
      const place = page.getByRole('region', { name: 'Your place' })
      await place.getByRole('combobox', { name: 'Your name' }).selectOption({ label: HARD[0] })
      await place.getByRole('button', { name: 'Show my place' }).click()
      await expect(place).toContainText(`${HARD[0]}, you’re`)
      await checkHard(page, '.stack-viewer')
      await checkPage(page, testInfo, { name: `live-viewer-hard-${theme}`, cards })
      await page.getByRole('button', { name: 'Full standings' }).click()
      await checkHard(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `live-viewer-hard-standings-${theme}`, cards: '.sb-sheet > *' })
    })

    // T12.2: long names, "10–12", "100%" and "+105" in one table, on a player's phone.
    test('Win % in the full standings (T12.2)', async ({ page }, testInfo) => {
      await open(page, theme, false, false, worstStandings(20))
      await page.getByRole('button', { name: 'Full standings' }).click()
      await page.evaluate(() => document.fonts.ready)
      await checkWinPercent(page.getByRole('dialog', { name: 'Standings' }).getByRole('table'), [['10–0', '100%'], ['12–10', '55%'], ['10–12', '45%'], ['0–10', '0%']])
      await checkHard(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `live-viewer-win-percent-${theme}`, cards: '.sb-sheet > *' })
    })

    // T12.7: the Full standings popup uses the room a wide screen has, so Win % gets its own column; on a phone, and in
    // every other popup, nothing changes.
    test('the Full standings popup is wide on a wide screen (T12.7)', async ({ page }, testInfo) => {
      test.skip(!testInfo.project.name.endsWith('-laptop'), 'sets its own width, so once per engine')
      const rows: [string, string][] = [['10–0', '100%'], ['12–10', '55%'], ['10–12', '45%'], ['0–10', '0%']]
      const width = () => page.locator('.sb-sheet').evaluate((el) => (el as HTMLElement).offsetWidth)
      for (const ended of [false, true]) {
        await open(page, theme, ended, false, worstStandings(20))
        await page.evaluate(() => document.fonts.ready)
        const full = page.getByRole('button', { name: /^Full standings/ })
        await full.click()
        const table = page.getByRole('dialog', { name: /standings$/i }).getByRole('table')
        for (const [screen, sheet, ownColumn] of [[360, 360, false], [551, 551, false], [639, 560, true], [640, 608, true], [820, 720, true], [1280, 720, true]] as const) {
          await page.setViewportSize({ width: screen, height: 800 })
          expect(await width(), `at ${screen} px`).toBe(sheet)
          expect(await table.locator('th.st-rate-col').isVisible(), `Win % in a column at ${screen} px`).toBe(ownColumn)
          await checkWinPercent(table, rows)
          await checkPage(page, testInfo, { name: `full-standings-${ended ? 'recap' : 'live'}-${screen}-${theme}`, cards: '.sb-sheet > *' })
        }
        await checkHard(page, '.sb-sheet')
        await page.keyboard.press('Escape')
        await expect(full).toBeFocused()
        if (!ended) continue
        await page.getByRole('button', { name: /^All games/ }).click()
        expect(await width(), 'All games keeps its width').toBe(440)
      }
    })

    // T12.3: the same three stats on the player's phone and in the recap, for the same games.
    test('more about each player (T12.3)', async ({ page }, testInfo) => {
      await open(page, theme, false, false, statsStack())
      const place = page.getByRole('region', { name: 'Your place' })
      await place.getByRole('combobox', { name: 'Your name' }).selectOption({ label: HARD[0] })
      await place.getByRole('button', { name: 'Show my place' }).click()
      const mine = page.getByRole('region', { name: 'Your games today' })
      expect(await statsIn(mine)).toEqual(STATS)
      await checkHard(page, '.stack-viewer')
      await checkPage(page, testInfo, { name: `live-viewer-stats-${theme}`, cards })

      await open(page, theme, true, false, statsStack())
      const recap = page.getByRole('region', { name: 'Final standings' })
      await recap.getByRole('searchbox', { name: 'Find your name' }).fill(HARD[0])
      await recap.getByRole('listitem').getByRole('button', { name: HARD[0], exact: true }).click()
      const sheet = page.getByRole('dialog', { name: HARD[0], exact: true })
      expect(await statsIn(sheet)).toEqual(STATS)
      await checkHard(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `live-recap-stats-${theme}`, cards: '.sb-sheet > *' })
    })

    // T10.6a: a player says who they are once, and the page says where they stand, also after a reload.
    test('where you stand', async ({ page }, testInfo) => {
      await open(page, theme, false)
      const place = page.getByRole('region', { name: 'Your place' })
      await checkPage(page, testInfo, { name: `live-viewer-ask-${theme}`, cards })
      await place.getByRole('combobox', { name: 'Your name' }).selectOption({ label: 'Carla' })
      await place.getByRole('button', { name: 'Show my place' }).click()
      await expect(place).toContainText('Carla, you’re')
      await expect(page.getByRole('region', { name: 'Your games today' })).toBeVisible()
      const words = await place.innerText()
      await checkPage(page, testInfo, { name: `live-viewer-place-${theme}`, cards })
      await page.evaluate(() => document.fonts.ready)
      await page.reload()
      await expect(place).toContainText('Carla, you’re')
      expect(await place.innerText()).toBe(words)
      await place.getByRole('button', { name: 'Not Carla? Change the name' }).click()
      await expect(place.getByRole('combobox', { name: 'Your name' })).toBeVisible()
    })

    test('ended', async ({ page }, testInfo) => {
      await open(page, theme, true)
      const recap = page.getByRole('region', { name: 'Final standings' })
      await expect(recap.getByRole('searchbox', { name: 'Find your name' })).toBeVisible()
      await expect(recap.getByRole('button', { name: 'Share standings' })).toBeEnabled()
      // The board's own header goes with it, so the site's menu is back.
      await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(1)
      await checkPage(page, testInfo, { name: `live-viewer-ended-${theme}`, cards })
    })

    // T6.5, T10.6a: a player picks their name and their card is made on the phone, with nothing sent anywhere.
    test('make my card', async ({ page }, testInfo) => {
      await open(page, theme, false)
      // The page's own typeface (added on mount) finishes loading first; the card then fetches only its fonts (T10.7a).
      await expect(page.locator('link[href*="Bricolage"]')).toHaveCount(1)
      await page.evaluate(async () => {
        const link = document.querySelector<HTMLLinkElement>('link[href*="Bricolage"]')!
        if (!link.sheet) await new Promise((done) => link.addEventListener('load', done, { once: true }))
        await Promise.all(['700 16px "Bricolage Grotesque"', '800 16px "Bricolage Grotesque"'].map((f) => document.fonts.load(f)))
        await document.fonts.ready
      })
      const requests: string[] = []
      // The viewer's own reads (a poll, Realtime) aren't the card's; anything else is.
      page.on('request', (r) => {
        const url = r.url()
        if (/^(blob:|data:|https:\/\/fonts\.(googleapis|gstatic)\.com\/)|get_live_stack|\/realtime\//.test(url)) return
        requests.push(`${r.method()} ${url}`)
      })
      await page.getByRole('button', { name: 'Make my card' }).click()
      const pick = page.getByRole('dialog', { name: 'Whose card?' })
      await checkPage(page, testInfo, { name: `live-viewer-pick-${theme}`, cards: '.sb-sheet > *' })
      await pick.getByRole('combobox', { name: 'Your name' }).selectOption({ label: 'Carla' })
      await pick.getByRole('button', { name: 'Make the card' }).click()
      const dialog = page.getByRole('dialog', { name: 'Share a card' })
      await expect(dialog).toBeVisible()
      const img = dialog.getByRole('img', { name: 'Preview of the card' })
      await expect(img).toHaveAttribute('src', /^blob:/, { timeout: 20_000 })
      await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { timeout: 20_000 }).toBe(true)
      expect(requests).toEqual([])
      await dialog.getByRole('button', { name: 'Close' }).click()
      await expect(dialog).toBeHidden()
      await expect(page.getByRole('button', { name: 'Make my card' })).toBeVisible()
    })
  })
}

// T13.1 (L7): a card seen full screen stays as it opened while the board behind it changes, and Escape still closes only it.
test('a card full screen while the board changes', async ({ page }) => {
  await open(page, 'light', false)
  let send: (snapshot: unknown, version: number) => void = () => {}
  // The Realtime channel, answered here: joined at once, then a board sent when the test says so.
  await page.routeWebSocket(/\/realtime\//, (ws) => {
    ws.onMessage((message) => {
      const [joinRef, ref, topic, event] = JSON.parse(String(message)) as [string | null, string, string, string]
      ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]))
      if (event === 'phx_join') {
        send = (snapshot, version) =>
          ws.send(JSON.stringify([null, null, topic, 'broadcast', { type: 'broadcast', event: 'snapshot', payload: { version, snapshot, ended: false } }]))
      }
    })
  })
  await page.reload()
  await page.getByRole('combobox', { name: 'Your name' }).selectOption({ label: 'Carla' })
  await page.getByRole('button', { name: 'Show my place' }).click()
  await page.getByRole('button', { name: 'Make my card' }).click()
  const studio = page.getByRole('dialog', { name: 'Share a card' })
  const small = studio.getByRole('img', { name: 'Preview of the card' })
  await expect(small).toBeVisible({ timeout: 20_000 })
  const first = await small.getAttribute('src')
  await small.click()
  const view = page.getByRole('dialog', { name: 'Your card' })
  const img = view.getByRole('img', { name: 'The card' })
  await expect(img).toBeVisible()
  const src = await img.getAttribute('src')

  const s = midStack()
  const next = fillCourts(recordScore(s, s.games.find((g) => g.status === 'playing')!.id, 11, 2))
  send(buildSnapshot(next), 8)
  await expect(small, 'the studio has the new board’s card').not.toHaveAttribute('src', first!, { timeout: 20_000 })
  await expect(img).toHaveAttribute('src', src!)
  // Still there to save: the picture's address works.
  expect(await page.evaluate((url) => fetch(url).then((r) => r.blob()).then((b) => b.type), src!)).toBe('image/png')
  await page.keyboard.press('Escape')
  await expect(view).toHaveCount(0)
  await expect(studio).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(studio).toHaveCount(0)
})
