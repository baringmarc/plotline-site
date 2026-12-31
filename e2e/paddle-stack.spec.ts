// `/paddle-stack` in every device-matrix project, both themes (TASKS.md T8.1): the start screen, a started board,
// TV mode (only in the `*-pc` projects, 1920×1080) and the `?tv=1` window; T8.3 adds a singles board and TV with a title;
// T8.5 the full start screen (name chips with levels, the format grid: one column below 820 px, two from 820);
// T8.6 the TV's logo, court bands with a last result, and who's on a break; T8.9 pairs locked among the name chips
// and a mixed doubles board (solos and locked pairs, Pair with… and Unlock).
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { addPlayers, createSession, fillCourts, serialize } from '../src/features/stack/engine.ts'
import { checkPage, checkWinPercent, setTheme, stubNetwork, watch } from './helpers.ts'
import { themes, tvViewport } from './matrix.ts'
import { worstStandings } from './worstStandings.ts'

const NAMES = ['Ana', 'Ben', 'Carla', 'Dante', 'Ella', 'Felix', 'Gia', 'Hugo', 'Ines', 'Jun'].join('\n')

const startCards = '.st-card, .st-rotation, .st-switches > *, .st-courts, .st-title, .stack-guide-grid > *, .stack-faq'
const boardCards = '.sb-header, .sb-courts > *, .sb-next, .sb-courts-row, .sb-line, .sb-standings'
const recapCards = '.rc-hero, .rc-find, .rc-panel, .rc-actions'
const tvCards = '.stack-tv-logo, .stack-tv-title, .stack-tv-banner, .stack-tv-courts > *, .stack-tv-bottom'
const tvJoinCards = '.stack-tv-logo, .stack-tv-title, .stack-tv-courts > *, .stack-tv-bottom-main, .stack-tv-qr'
const TITLE = 'Sunday Open Play (ALL LEVELS)'

async function open(page: Page, theme: (typeof themes)[number], path = '/paddle-stack') {
  watch(page)
  await stubNetwork(page)
  await setTheme(page, theme)
  await page.goto(path)
}

async function startStack(page: Page, opts: { singles?: boolean; title?: string; winnerOnly?: boolean; names?: string } = {}) {
  if (opts.title) await page.getByRole('textbox', { name: 'Game title (optional)' }).fill(opts.title)
  if (opts.singles) await page.getByRole('radio', { name: 'Singles' }).check()
  if (opts.winnerOnly) await page.getByRole('radio', { name: 'Winner only' }).check()
  await page.getByRole('textbox', { name: 'Players' }).fill(opts.names ?? NAMES)
  await page.getByRole('button', { name: /^Start with \d+ players on / }).click()
  await page.getByRole('button', { name: 'Session menu' }).waitFor()
}

/** Opens a player's sheet from their chip on the start screen, closing the typed list first (T10.4). */
async function chip(page: Page, names: string) {
  const done = page.getByRole('button', { name: 'Done', exact: true })
  if (await done.count()) await done.click()
  await page.getByRole('button', { name: names, exact: true }).click()
  return page.locator('.sb-sheet')
}

/** Locks two players as a pair on the start screen (T10.4). */
async function pairChips(page: Page, a: string, b: string) {
  const sheet = await chip(page, a)
  await sheet.getByRole('button', { name: 'Pair with someone' }).click()
  await sheet.getByRole('button', { name: b, exact: true }).click()
  await expect(sheet).toHaveCount(0)
}

/** Sets the number of courts on the start screen, from the first 2 (T10.4). */
async function setCourts(page: Page, n: number) {
  if (n < 2) await page.getByRole('button', { name: 'One court fewer' }).click()
  for (let i = 2; i < n; i++) await page.getByRole('button', { name: 'One court more' }).click()
  await expect(page.getByRole('group', { name: 'Courts' }).getByRole('status')).toHaveText(String(n))
}

/** Picks an item from the session menu (T10.3a). */
async function menu(page: Page, item: string) {
  await page.getByRole('button', { name: 'Session menu' }).click()
  await page.getByRole('dialog', { name: 'Session menu' }).getByRole('button', { name: item, exact: true }).click()
}

/** Opens one of the board's tabs (T10.3b); on a wide screen there are none, and everything shows. */
async function tab(page: Page, name: 'Courts' | 'Line' | 'Standings') {
  const wide = (page.viewportSize()?.width ?? 0) >= 900
  if (wide) return
  const it = page.getByRole('tab', { name: name === 'Line' ? /^Line \(\d+\)$/ : name })
  await it.click()
  await expect(it).toHaveAttribute('aria-selected', 'true')
}

/** Opens a waiting (or resting) player's or pair's menu from the line (T10.3b). */
async function playerMenu(page: Page, names: string) {
  await page.getByRole('region', { name: 'Up next' }).getByRole('button', { name: `Options for ${names}`, exact: true }).click()
  return page.getByRole('dialog', { name: names, exact: true })
}

/** Picks an item from a court's menu (T10.3a). */
async function courtMenu(page: Page, court: number, item: string) {
  await page.getByRole('button', { name: `Court ${court} options` }).click()
  await page.getByRole('dialog', { name: `Court ${court}` }).getByRole('button', { name: item, exact: true }).click()
}

/** Scores a court in two taps: the first side won, and the loser's points. */
async function twoTaps(page: Page, court: number, loser: number) {
  await page.getByRole('region', { name: `Court ${court}` }).getByRole('button', { name: / won, court / }).first().click()
  await page.getByRole('dialog', { name: `Court ${court}: who won?` }).getByRole('button', { name: `Loser scored ${loser}`, exact: true }).click()
}

/** No accessibility violations, and every control in `scope` at least 44 px both ways (T10.3a). */
async function checkControls(page: Page, scope: string) {
  // The sheet's rise animation would be measured half way.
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
}

/** Every control that takes focus while it's behind the bar at the bottom of the screen scrolls clear of it (T10.4). */
async function checkClearOf(page: Page, controls: string, bar: string) {
  const covered = await page.locator(controls).evaluateAll((els, barSelector) => {
    document.documentElement.style.scrollBehavior = 'auto'
    const top = () => document.querySelector(barSelector)!.getBoundingClientRect().top
    return els.flatMap((el) => {
      const control = el as HTMLElement
      control.blur()
      window.scrollBy(0, control.getBoundingClientRect().bottom - innerHeight + 5)
      control.focus()
      const under = control.getBoundingClientRect().bottom - top()
      return under > 1 ? [`${control.getAttribute('aria-label') || control.textContent || control.id}: ${Math.round(under)} px under the bar`] : []
    })
  }, bar)
  expect(covered).toEqual([])
}

/** TV names that leave their half of the court, are cut, or run over a partner's name or a streak chip (T10.5). */
const namesOutside = (page: Page) =>
  page.locator('.stack-tv-side').evaluateAll((sides) =>
    sides.flatMap((side) => {
      const court = side.closest('.stack-tv-pitch')!.getBoundingClientRect()
      const style = getComputedStyle(side)
      const box = side.getBoundingClientRect()
      const [left, right] = [box.left + parseFloat(style.paddingLeft), box.right - parseFloat(style.paddingRight)]
      const items = [...side.querySelectorAll('.stack-tv-name, .stack-tv-streak')].map((el) => ({ el, r: el.getBoundingClientRect() }))
      return items.flatMap(({ el, r }, i) => {
        const wrong = []
        if (el.matches('.stack-tv-name') && (r.left < left - 1 || r.right > right + 1)) wrong.push('leaves its box')
        if (r.top < court.top - 1 || r.bottom > court.bottom + 1) wrong.push('leaves the court')
        if (el.scrollWidth > el.clientWidth + 1) wrong.push('is cut')
        if (items.slice(i + 1).some(({ r: o }) => r.bottom > o.top + 1 && o.bottom > r.top + 1)) wrong.push('runs over the next')
        return wrong.map((w) => `${el.textContent} ${w}`)
      })
    }),
  )

/** Words of the TV's names (on court and in the next game) that a line break cuts in two (T10.5). */
const brokenWords = (page: Page) =>
  page.locator('.stack-tv-name, .stack-tv-next li > span:last-child').evaluateAll((els) =>
    els.flatMap((el) => {
      const text = el.firstChild!
      return [...text.textContent!.matchAll(/[^\s-]+/g)].flatMap((m) => {
        const range = document.createRange()
        range.setStart(text, m.index)
        range.setEnd(text, m.index + m[0].length)
        return range.getClientRects().length > 1 ? [`${m[0]} in ${text.textContent}`] : []
      })
    }),
  )

/** A full board where team A has won twice on every court, with the names that are hardest to fit (T10.5). */
function streakyStack(courts: number) {
  const HARD = ['Maria Consolacion dela Cruz-Villanueva', 'Juan dela Cruz', 'Jose Miguel de la Cruz', 'Bartholomew Christopher Santos III', 'Ma. Theresa Cruz', 'Ana']
  const names = Array.from({ length: courts * 4 + 8 }, (_, i) => HARD[i] ?? `${HARD[i % HARD.length]} ${i}`)
  const s = fillCourts(addPlayers(createSession({ format: 'fair', courts, title: TITLE }), names))
  const won = ['x', 'y'].flatMap((n) => s.games.map((g) => ({ ...g, id: `${g.id}${n}`, status: 'scored' as const, scoreA: 11, scoreB: 5 })))
  return { ...s, games: [...won, ...s.games] }
}

/** Every name is inside its court, and no name is cut or runs over another. */
async function checkNames(page: Page) {
  const bad = await page.locator('.sb-court').evaluateAll((courts) =>
    courts.flatMap((court) => {
      const pitch = court.querySelector('.sb-pitch')!.getBoundingClientRect()
      const names = [...court.querySelectorAll('.sb-name > span')].map((el) => ({ text: el.textContent, r: el.getBoundingClientRect() }))
      const out = names.filter(({ r }) => r.left < pitch.left || r.right > pitch.right || r.top < pitch.top || r.bottom > pitch.bottom)
      const over = names.filter(({ r }, i) =>
        names.some(({ r: q }, j) => j > i && Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1),
      )
      return [...out, ...over].map((n) => n.text)
    }),
  )
  expect(bad).toEqual([])
}

/** Texts that leave the screen sideways, are cut, or take more than `rows` lines (T11.10). */
const outOfRow = (page: Page, selector: string, rows = 1) =>
  page.locator(selector).evaluateAll(
    (els, max) =>
      els.flatMap((el) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        const lines = [...range.getClientRects()].filter((r) => r.width > 0)
        const wrong = []
        if (lines.some((r) => r.left < 0 || r.right > document.documentElement.clientWidth)) wrong.push('leaves the screen')
        if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) wrong.push('is cut')
        if (new Set(lines.map((r) => Math.round(r.top))).size > max) wrong.push(`takes over ${max} line(s)`)
        return wrong.map((w) => `${el.textContent} ${w}`)
      }),
    rows,
  )

const isTvProject = (projectName: string) => projectName.endsWith(`-${tvViewport}`)

for (const theme of themes) {
  test.describe(`PaddleLine, ${theme}`, () => {
    test('start screen', async ({ page }, testInfo) => {
      await open(page, theme)
      await page.getByRole('button', { name: 'Start the stack' }).waitFor()
      await checkControls(page, '.stack-start')
      await checkPage(page, testInfo, { name: `stack-start-${theme}`, cards: startCards })
    })

    test('start screen with players, levels and locked pairs', async ({ page }, testInfo) => {
      await open(page, theme)
      await page.getByRole('textbox', { name: 'Players' }).fill(NAMES)
      const ana = await chip(page, 'Ana')
      await ana.getByRole('radio', { name: 'Advanced' }).check()
      await checkControls(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `stack-start-sheet-${theme}`, cards: '.sb-sheet > *' })
      await ana.getByRole('button', { name: 'Pair with someone' }).click()
      await ana.getByRole('button', { name: 'Dante', exact: true }).click()
      await pairChips(page, 'Ella', 'Jun')
      await expect(page.getByRole('button', { name: 'Ana Advanced & Dante' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Ella & Jun' })).toBeVisible()
      await checkControls(page, '.stack-start')
      // Rotations: a sideways row on a phone, two columns once there's room.
      const row = await page.locator('.stack-formats').evaluate((el) => ({ over: el.scrollWidth > el.clientWidth + 1, display: getComputedStyle(el).display }))
      const width = page.viewportSize()?.width ?? 0
      expect(row).toEqual(width >= 820 ? { over: false, display: 'grid' } : { over: true, display: 'flex' })
      await checkPage(page, testInfo, { name: `stack-start-full-${theme}`, cards: '.stack-format, .stack-format-details, .st-switches > *, .st-courts, .st-title' })
      await checkPage(page, testInfo, { name: `stack-start-chips-${theme}`, cards: '.st-chip' })
    })

    test('the Start button is on screen with 14 and 40 players, and every rotation can be reached (T10.4)', async ({ page }) => {
      await open(page, theme)
      const box = page.getByRole('textbox', { name: 'Players' })
      for (const n of [14, 40]) {
        await box.fill(Array.from({ length: n }, (_, i) => `Player ${i + 1}`).join('\n'))
        await page.getByRole('button', { name: 'Done', exact: true }).click()
        const go = page.getByRole('button', { name: `Start with ${n} players on 2 courts` })
        await expect(go).toBeInViewport({ ratio: 1 })
        await page.getByRole('button', { name: 'Edit the list' }).click()
        await expect(box).toBeFocused()
        await expect(go).toBeInViewport({ ratio: 1 })
        await box.fill('')
      }
      // By keyboard the picked rotation scrolls into view, up to the last of the row.
      const radios = page.locator('.stack-format').getByRole('radio')
      const last = (await radios.count()) - 1
      await radios.first().focus()
      for (let i = 0; i < last; i++) await page.keyboard.press('ArrowRight')
      await expect(radios.nth(last)).toBeChecked()
      await expect(radios.nth(last)).toBeInViewport({ ratio: 1 })
      // Any control that takes focus while it's behind the Start bar scrolls clear of it.
      await checkClearOf(page, '.stack-start :is(button, input):not(.st-bar *, :disabled)', '.st-bar')
    })

    test('mixed doubles board: solos and locked pairs', async ({ page }, testInfo) => {
      await open(page, theme)
      await page.getByRole('textbox', { name: 'Players' }).fill(NAMES)
      await pairChips(page, 'Ana', 'Ben')
      await page.getByRole('button', { name: /^Start with / }).click()
      await page.getByRole('button', { name: 'Session menu' }).waitFor()
      // Ana & Ben play the next two solos on court 1; court 2 takes the next four solos.
      await expect(page.getByRole('region', { name: 'Court 1' }).getByRole('button', { name: 'Ana & Ben won, court 1' })).toBeVisible()
      const upNext = page.getByRole('region', { name: 'Up next' })
      // Lock two waiting players on the board; the pair stands at the further-back partner's spot.
      await tab(page, 'Line')
      const ines = await playerMenu(page, 'Ines')
      await checkControls(page, '.sb-sheet')
      await ines.getByRole('button', { name: 'Pair with someone' }).click()
      await ines.getByRole('button', { name: 'Jun', exact: true }).click()
      await expect(upNext.getByRole('listitem').filter({ hasText: 'Ines & Jun' })).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-board-pairs-${theme}`, cards: boardCards })
      await (await playerMenu(page, 'Ines & Jun')).getByRole('button', { name: 'Unlock' }).click()
      await expect(upNext.getByRole('listitem').filter({ hasText: 'Ines & Jun' })).toHaveCount(0)
      await expect(upNext.getByRole('button', { name: 'Options for Ines', exact: true })).toBeVisible()
    })

    test('a waiting pair with long names and different game counts keeps its names whole (T10.3b)', async ({ page }, testInfo) => {
      await open(page, theme)
      const names = ['Alexandra', 'Bernadette', 'Catherine', 'Dominique', 'Ella', 'Felix', 'Gia', 'Hugo', 'Ines', 'Jun', 'Kiko', 'Lea', 'Mia', 'Christopher']
      await page.getByRole('textbox', { name: 'Players' }).fill(names.join('\n'))
      await page.getByRole('button', { name: /^Start / }).click()
      await twoTaps(page, 1, 7)
      await tab(page, 'Line')
      const christopher = await playerMenu(page, 'Christopher')
      await christopher.getByRole('button', { name: 'Pair with someone' }).click()
      await christopher.getByRole('button', { name: 'Alexandra', exact: true }).click()
      const row = page.getByRole('region', { name: 'Up next' }).getByRole('listitem').filter({ hasText: 'Christopher' })
      await expect(row).toContainText('Alexandra')
      await expect(row).toContainText(/0 and 1 games|1 and 0 games/)
      // No name is broken across two lines, in the row or in the next game.
      const broken = () =>
        page.locator('.sb-row b, .sb-next-player > span').evaluateAll((els) =>
          els.flatMap((el) => {
            const text = el.firstChild as Text
            return [...text.data.matchAll(/\S+/g)]
              .filter((m) => {
                const range = document.createRange()
                range.setStart(text, m.index)
                range.setEnd(text, m.index + m[0].length)
                return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1
              })
              .map((m) => m[0])
          }),
        )
      expect(await broken()).toEqual([])
      await tab(page, 'Courts')
      await expect(page.locator('.sb-next-player')).toHaveCount(4)
      expect(await broken()).toEqual([])
      await checkPage(page, testInfo, { name: `stack-next-long-${theme}`, cards: boardCards })
      await tab(page, 'Line')
      await checkControls(page, '.sb-line')
      await checkPage(page, testInfo, { name: `stack-line-pair-${theme}`, cards: boardCards })
    })

    test('started board', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      // The site's own header and footer step aside, and court 1 starts near the top (T10.3a).
      await expect(page.locator('header.nav, footer, .stack-guide')).toHaveCount(0)
      await expect(page.getByRole('region', { name: 'Court 1' }).getByText('Just started')).toBeVisible()
      if (testInfo.project.name.endsWith('-phone')) {
        const top = await page.getByRole('region', { name: 'Court 1' }).evaluate((el) => el.getBoundingClientRect().top)
        expect(top).toBeLessThan(200)
      }
      await checkControls(page, '.sb-header')
      await checkControls(page, '.sb-courts')
      await checkControls(page, '.sb-courts-row')
      await checkControls(page, '.sb-next')
      await checkNames(page)
      await checkPage(page, testInfo, { name: `stack-board-${theme}`, cards: boardCards })
    })

    test('started singles board with a title', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page, { singles: true, title: TITLE })
      await page.getByRole('heading', { level: 1, name: TITLE }).waitFor()
      await checkPage(page, testInfo, { name: `stack-board-singles-${theme}`, cards: boardCards })
    })

    test('singles TV mode with a title', async ({ page }, testInfo) => {
      test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
      await open(page, theme)
      await startStack(page, { singles: true, title: TITLE })
      await menu(page, 'TV mode')
      await page.locator('.stack-tv-title').waitFor()
      await checkPage(page, testInfo, { name: `stack-tv-singles-${theme}`, cards: tvCards })
    })

    test('TV mode', async ({ page }, testInfo) => {
      test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
      await open(page, theme)
      await startStack(page)
      await menu(page, 'TV mode')
      await page.getByRole('button', { name: 'Exit TV mode' }).waitFor()
      // Not live, so the join QR's place takes no room (T10.5).
      await expect(page.locator('.stack-tv-qr')).toBeHidden()
      await checkPage(page, testInfo, { name: `stack-tv-${theme}`, cards: tvCards })
    })

    test('two taps score a game, and Undo takes it back (T10.3a)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      const court1 = page.getByRole('region', { name: 'Court 1' })
      const side = court1.getByRole('button', { name: / won, court 1$/ }).first()
      const won = ((await side.getAttribute('aria-label')) ?? '').replace(' won, court 1', '')
      await side.click()
      const sheet = page.getByRole('dialog', { name: 'Court 1: who won?' })
      await expect(sheet.getByRole('button', { name: won, exact: true })).toHaveAttribute('aria-pressed', 'true')
      await checkControls(page, '.sb-sheet')
      // The whole sheet is on screen: no scrolling to reach the last button.
      const { top, bottom, height } = await page.locator('.sb-sheet').evaluate((el) => {
        const r = el.getBoundingClientRect()
        return { top: r.top, bottom: r.bottom, height: innerHeight }
      })
      expect(top).toBeGreaterThanOrEqual(0)
      expect(bottom).toBeLessThanOrEqual(height + 0.5)
      await checkPage(page, testInfo, { name: `stack-score-sheet-${theme}`, cards: '.sb-sheet > *' })
      await sheet.getByRole('button', { name: '10 or more' }).click()
      await checkPage(page, testInfo, { name: `stack-score-sheet-long-${theme}`, cards: '.sb-sheet > *' })
      await sheet.getByRole('button', { name: '0 to 9' }).click()
      await sheet.getByRole('button', { name: 'Loser scored 7' }).click()
      const message = page.getByRole('status').filter({ hasText: `${won} won 11–7` })
      await expect(message).toBeVisible()
      await checkControls(page, '.sb-message')
      await checkPage(page, testInfo, { name: `stack-scored-${theme}`, cards: boardCards })
      await message.getByRole('button', { name: 'Undo' }).click()
      await expect(side).toHaveAttribute('aria-label', `${won} won, court 1`)
      await tab(page, 'Standings')
      await expect(page.getByText('No scores yet.')).toBeVisible()
    })

    test('the line and a player’s menu (T10.3b)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      await tab(page, 'Line')
      await checkControls(page, '.sb-line')
      const ines = await playerMenu(page, 'Ines')
      await expect(ines.getByText('0 games played, 1 in line')).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-player-menu-${theme}`, cards: '.sb-sheet > *' })
      await ines.getByRole('button', { name: 'Leaves for the day' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Ines left' })).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-line-${theme}`, cards: boardCards })
      await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
      await (await playerMenu(page, 'Ines')).getByRole('button', { name: 'Take a break' }).click()
      await expect(page.getByRole('button', { name: 'Back in line Ines' })).toBeVisible()
      await checkControls(page, '.sb-line')
      await checkPage(page, testInfo, { name: `stack-line-break-${theme}`, cards: boardCards })
    })

    test('the tabs on a phone, by keyboard; everything at once on a wide screen (T10.3b)', async ({ page }) => {
      await open(page, theme)
      await startStack(page)
      const court1 = page.getByRole('region', { name: 'Court 1' })
      const line = page.getByRole('region', { name: 'Up next' })
      const standings = page.getByRole('region', { name: 'Standings' })
      if ((page.viewportSize()?.width ?? 0) >= 900) {
        await expect(page.getByRole('tab')).toHaveCount(0)
        for (const it of [court1, line, standings]) await expect(it).toBeVisible()
        // Two columns: the line stands beside the courts, not under them.
        const [a, b] = await Promise.all([court1.boundingBox(), line.boundingBox()])
        expect(b!.x).toBeGreaterThan(a!.x + a!.width)
        return
      }
      await checkControls(page, '.sb-tabs')
      await page.getByRole('tab', { name: 'Courts' }).focus()
      await page.keyboard.press('ArrowRight')
      await expect(page.getByRole('tab', { name: 'Line (2)' })).toBeFocused()
      await expect(line).toBeVisible()
      await expect(court1).toBeHidden()
      await checkClearOf(page, '.sb-page :is(button, input):not(.sb-tabs *, :disabled)', '.sb-tabs')
      await page.getByRole('tab', { name: 'Line (2)' }).focus()
      await page.keyboard.press('End')
      await expect(standings).toBeVisible()
      await expect(line).toBeHidden()
    })

    test('the standings after a few games, and 40 players (T10.3b)', async ({ page }, testInfo) => {
      await open(page, theme)
      await page.getByRole('textbox', { name: 'Players' }).fill(Array.from({ length: 40 }, (_, i) => (i === 3 ? 'Anna-Liza dela Cruz-Montenegro' : `Player ${i + 1}`)).join('\n'))
      await page.getByRole('button', { name: /^Start / }).click()
      for (const loser of [7, 3, 9]) await twoTaps(page, 1, loser)
      await tab(page, 'Standings')
      await checkControls(page, '.sb-standings')
      const { scroll, client } = await page.locator('.sb-table').evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }))
      expect(scroll).toBeLessThanOrEqual(client)
      await checkPage(page, testInfo, { name: `stack-standings-40-${theme}`, cards: boardCards })
      await tab(page, 'Line')
      await checkPage(page, testInfo, { name: `stack-line-40-${theme}`, cards: boardCards })
    })

    // T12.2: long names, "10–12", "100%" and "+105" in one table, on the board and in the recap's sheet.
    for (const scoring of [undefined, 'winner'] as const) {
      test(`Win % in the standings${scoring ? ', Winner only' : ''} (T12.2)`, async ({ page }, testInfo) => {
        const session = serialize(worstStandings(20, scoring))
        const save = (ended: boolean) => page.evaluate((saved) => localStorage.setItem('plotline.paddle-stack', saved), JSON.stringify({ ended, session, target: null }))
        const rows: [string, string][] = [['10–0', '100%'], ['12–10', '55%'], ['10–12', '45%'], ['0–10', '0%']]
        const shot = `stack-win-percent${scoring ? '-winner' : ''}`
        await open(page, theme)
        await save(false)
        await page.goto('/paddle-stack')
        await page.evaluate(() => document.fonts.ready)
        await tab(page, 'Standings')
        await checkWinPercent(page.getByRole('table', { name: 'Standings' }), rows, !scoring)
        await checkControls(page, '.sb-standings')
        await checkPage(page, testInfo, { name: `${shot}-${theme}`, cards: boardCards })

        await save(true)
        await page.goto('/paddle-stack')
        await page.getByRole('button', { name: 'Full standings', exact: true }).click()
        await checkWinPercent(page.getByRole('dialog', { name: 'Full standings' }).getByRole('table'), rows, !scoring)
        await checkControls(page, '.sb-sheet')
        await checkPage(page, testInfo, { name: `${shot}-recap-${theme}`, cards: '.sb-sheet > *' })
      })
    }

    test('the menus (T10.3a)', async ({ page }, testInfo) => {
      test.slow() // many axe runs: about 10 s alone, over 30 s on a busy machine
      await open(page, theme)
      await startStack(page)
      await page.getByRole('button', { name: 'Session menu' }).click()
      await checkControls(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `stack-menu-${theme}`, cards: '.sb-sheet > *' })
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Session menu' })).toBeFocused()
      await page.getByRole('button', { name: 'Go live' }).click()
      await checkControls(page, '.sb-sheet')
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Court 2 options' }).click()
      await checkControls(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `stack-court-menu-${theme}`, cards: '.sb-sheet > *' })
      // The Live link sheet once live (its Copy link): with a saved key nothing is published until the board changes.
      await page.evaluate(() => localStorage.setItem('plotline.paddle-stack.live', JSON.stringify({ code: 'k7m2q9', secret: 's', version: 0 })))
      await page.goto('/paddle-stack')
      await page.getByRole('button', { name: 'Live', exact: true }).click()
      await expect(page.locator('.sb-sheet').getByRole('button', { name: 'Copy link' })).toBeVisible()
      await checkControls(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `stack-live-sheet-${theme}`, cards: '.sb-sheet > *' })
    })

    test('long names, a locked pair and a win streak stay inside the court (T10.3a)', async ({ page }, testInfo) => {
      await open(page, theme)
      const long = ['Maximiliano Bartholomew', 'Wolfeschlegelsteinhausen', 'Ñ', 'Kristina Mae', 'Bea', 'Christopherson', 'Jo', 'Anna-Liza dela Cruz']
      await page.getByRole('textbox', { name: 'Players' }).fill(long.join('\n'))
      await pairChips(page, long[0], long[1])
      await page.getByRole('radio', { name: /^Winners stay/ }).check()
      await page.getByRole('button', { name: /^Start with / }).click()
      await checkNames(page)
      await twoTaps(page, 1, 5)
      await checkNames(page)
      await checkPage(page, testInfo, { name: `stack-long-names-${theme}`, cards: boardCards })
    })

    test('a Winner only session records who won, with no points (T9.3)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page, { winnerOnly: true })
      const court1 = page.getByRole('region', { name: 'Court 1' })
      await court1.getByRole('button', { name: / won, court 1$/ }).first().click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      const table = page.getByRole('table').first()
      await tab(page, 'Standings')
      await expect(table.getByRole('columnheader', { name: 'W–L' })).toBeVisible()
      await expect(table.getByRole('columnheader', { name: '+/−' })).toHaveCount(0)
      await checkPage(page, testInfo, { name: `stack-winner-only-${theme}`, cards: boardCards })
    })

    for (const format of ['Americano (Round Robin)', 'Mexicano'])
      test(`${format}: a court that finishes takes its next game while the other plays on (T10.6c)`, async ({ page }, testInfo) => {
        test.slow() // many axe runs: about 10 s alone, over 30 s on a busy machine
        await open(page, theme)
        await page.getByRole('radio', { name: format }).check()
        await startStack(page)
        const court = (n: number) => page.getByRole('region', { name: `Court ${n}`, exact: true })
        const sides = (n: number) => court(n).getByRole('button', { name: / won, court / })
        const names = async (n: number) => (await sides(n).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).join()
        const [first, second] = [await names(1), await names(2)]
        await twoTaps(page, 1, 7)
        await expect(sides(1)).toHaveCount(2)
        // The two who were waiting are on, and the other court's game is untouched.
        expect(await names(1)).not.toBe(first)
        for (const waiting of ['Ines', 'Jun']) await expect(court(1)).toContainText(waiting)
        expect(await names(2)).toBe(second)
        await checkPage(page, testInfo, { name: `stack-refill-${format.slice(0, 8)}-${theme}`, cards: boardCards })
      })

    test('adding and removing a court during a session (T9.4)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      // Ten players on two courts: both courts busy, two waiting.
      await page.getByRole('button', { name: 'Add a court' }).click()
      const court3 = page.getByRole('region', { name: 'Court 3' })
      await expect(court3.getByText('Waiting for 4 players')).toBeVisible()
      // Closing is in each court's own menu, for any court (the user's call, 2026-12-24): a free one goes at once.
      await expect(page.getByRole('button', { name: /^Close court/ })).toHaveCount(0)
      await courtMenu(page, 3, 'Close court 3')
      await expect(court3).toHaveCount(0)
      // A busy court closes after its game (the user's call, 2026-12-08), and the other keeps its number.
      const court1 = page.getByRole('region', { name: 'Court 1' })
      const court2 = page.getByRole('region', { name: 'Court 2' })
      await courtMenu(page, 1, 'Close court 1')
      await expect(court1.getByText('Closing after this game')).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-courts-closing-${theme}`, cards: boardCards })
      await courtMenu(page, 1, 'No score')
      await expect(court1).toHaveCount(0)
      await expect(court2).toBeVisible()
      await expect(page.getByText('1 court open')).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-courts-closed-${theme}`, cards: boardCards })
      // Add a court opens the closed one again.
      await page.getByRole('button', { name: 'Add a court' }).click()
      await expect(court1).toBeVisible()
      await expect(court3).toHaveCount(0)
    })

    test('replacing a player on court (T9.5)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      // Ten players on two courts: Ana & Carla vs Ben & Dante on court 1; Ines and Jun wait.
      const court1 = page.getByRole('region', { name: 'Court 1' })
      await courtMenu(page, 1, 'Replace a player')
      const who = page.getByRole('dialog', { name: 'Court 1' })
      await expect(who.getByText('Who’s going off?')).toBeVisible()
      await checkControls(page, '.sb-sheet')
      await who.getByRole('button', { name: 'Ana', exact: true }).click()
      const dialog = page.getByRole('dialog', { name: 'Replace Ana' })
      await expect(dialog.getByRole('combobox', { name: 'Who comes in' })).toHaveValue('')
      await expect(dialog.getByText('Where does Ana go?')).toBeVisible()
      await checkControls(page, '.stack-replace-dialog')
      await checkPage(page, testInfo, { name: `stack-replace-dialog-${theme}`, cards: '.stack-replace-dialog' })
      await dialog.getByRole('button', { name: 'On a break' }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(court1.getByRole('button', { name: 'Ines & Carla won, court 1' })).toBeVisible()
      await tab(page, 'Line')
      await expect(page.getByRole('button', { name: 'Back in line Ana' })).toBeVisible()
    })

    test('a fixed match in Up next (T9.6)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      // Ten players on two courts, Ines and Jun waiting; two more join: Kim and Leo.
      await tab(page, 'Line')
      await page.getByRole('textbox', { name: 'Add players' }).fill('Kim, Leo')
      await page.getByRole('button', { name: 'Add', exact: true }).click()
      const upNext = page.getByRole('region', { name: 'Up next' })
      await upNext.getByRole('button', { name: 'Fixed match' }).click()
      const dialog = page.getByRole('dialog', { name: 'Set up a fixed match' })
      await dialog.getByRole('combobox', { name: 'Team A, player 1' }).selectOption({ label: 'Ines' })
      await dialog.getByRole('combobox', { name: 'Team A, player 2' }).selectOption({ label: 'Leo' })
      await dialog.getByRole('combobox', { name: 'Team B, player 1' }).selectOption({ label: 'Jun' })
      await dialog.getByRole('combobox', { name: 'Team B, player 2' }).selectOption({ label: 'Kim' })
      await checkPage(page, testInfo, { name: `stack-match-dialog-${theme}`, cards: '.stack-match-dialog' })
      await dialog.getByRole('button', { name: 'Set up match' }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      const entry = upNext.getByRole('listitem').filter({ hasText: 'Fixed match:' })
      await expect(entry).toContainText('Fixed match: Ines & Leo vs Jun & Kim')
      await checkPage(page, testInfo, { name: `stack-match-upnext-${theme}`, cards: boardCards })
      await entry.getByRole('button', { name: 'Options for Ines & Leo vs Jun & Kim' }).click()
      await expect(page.getByRole('dialog').getByRole('button', { name: 'Cancel match' })).toBeVisible()
      await checkControls(page, '.sb-sheet')
      await page.keyboard.press('Escape')
      await tab(page, 'Courts')
      // Its turn: court 1 frees up and the match goes on as picked.
      const court1 = page.getByRole('region', { name: 'Court 1' })
      await courtMenu(page, 1, 'No score')
      await expect(court1.getByRole('button', { name: 'Ines & Leo won, court 1' })).toBeVisible()
      await expect(court1.getByRole('button', { name: 'Jun & Kim won, court 1' })).toBeVisible()
      await expect(entry).toHaveCount(0)
    })

    test('12 courts on the board (T9.4)', async ({ page }, testInfo) => {
      await open(page, theme)
      await setCourts(page, 11)
      await startStack(page)
      await page.getByRole('button', { name: 'Add a court' }).click()
      await page.getByRole('region', { name: 'Court 12' }).waitFor()
      await expect(page.getByRole('button', { name: 'Add a court' })).toBeDisabled()
      await expect(page.getByText('12 courts is the most.')).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-courts-12-${theme}`, cards: boardCards })
    })

    test('12 courts on the TV (T9.4)', async ({ page }, testInfo) => {
      test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
      await open(page, theme)
      await setCourts(page, 11)
      await startStack(page)
      await page.getByRole('button', { name: 'Add a court' }).click()
      await menu(page, 'TV mode')
      await page.getByRole('region', { name: 'Court 12' }).waitFor()
      await checkPage(page, testInfo, { name: `stack-tv-courts-12-${theme}`, cards: tvCards })
    })

    test('a winning score under 11 is refused (T9.2)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      await page.getByRole('region', { name: 'Court 1' }).getByRole('button', { name: / won, court 1$/ }).first().click()
      const sheet = page.getByRole('dialog', { name: 'Court 1: who won?' })
      await sheet.getByRole('button', { name: 'Other score' }).click()
      const boxes = sheet.getByRole('textbox')
      await boxes.nth(0).fill('10')
      await boxes.nth(1).fill('8')
      await sheet.getByRole('button', { name: 'Save score' }).click()
      await expect(sheet.getByText('The winning score must be 11 or more.')).toBeVisible()
      await expect(boxes.nth(0)).toHaveValue('10')
      await checkControls(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `stack-low-score-${theme}`, cards: '.sb-sheet > *' })
      // A win by one goes in here (the user's call, 2026-12-23).
      await boxes.nth(0).fill('11')
      await boxes.nth(1).fill('10')
      await sheet.getByRole('button', { name: 'Save score' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'won 11–10' })).toBeVisible()
    })

    test('the recap after the session (T10.6b)', async ({ page }, testInfo) => {
      test.slow() // many axe runs: about 10 s alone, over 30 s on a busy machine
      await open(page, theme)
      await startStack(page, { title: TITLE })
      await twoTaps(page, 1, 7)
      await twoTaps(page, 2, 9)
      await menu(page, 'End session')
      await page.getByRole('button', { name: 'Yes, end it' }).click()
      const recap = page.getByRole('region', { name: 'Final standings' })
      await expect(recap).toBeVisible()
      await expect(recap.getByRole('region', { name: 'Highlights' })).toContainText('11–9')
      await checkControls(page, '.rc')
      await checkPage(page, testInfo, { name: `stack-recap-${theme}`, cards: recapCards })

      await recap.getByRole('searchbox', { name: 'Find your name' }).fill('carl')
      await checkControls(page, '.rc')
      await checkPage(page, testInfo, { name: `stack-recap-find-${theme}`, cards: '.rc-hero, .rc-find' })
      await page.keyboard.press('Enter')
      const day = page.getByRole('dialog', { name: 'Carla' })
      await expect(day.getByRole('button', { name: 'Make this card' })).toBeVisible()
      await checkControls(page, '.sb-sheet')
      await checkPage(page, testInfo, { name: `stack-recap-player-${theme}`, cards: '.sb-sheet > *' })
      await page.keyboard.press('Escape')
      await expect(day).toHaveCount(0)

      for (const [name, shot] of [['Full standings', 'standings'], ['All games', 'games']]) {
        await recap.getByRole('button', { name, exact: true }).click()
        await expect(page.getByRole('dialog', { name })).toBeVisible()
        await checkPage(page, testInfo, { name: `stack-recap-${shot}-${theme}`, cards: '.sb-sheet > *' })
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog', { name })).toHaveCount(0)
      }
    })

    test('TV mode with a last result and a break', async ({ page }, testInfo) => {
      test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
      await open(page, theme)
      await startStack(page, { title: TITLE })
      await twoTaps(page, 1, 7)
      const upNext = page.getByRole('region', { name: 'Up next' })
      await upNext.getByRole('button', { name: /^Options for/ }).first().click()
      await page.getByRole('dialog').getByRole('button', { name: 'Take a break' }).click()
      await menu(page, 'TV mode')
      await expect(page.locator('.stack-tv-logo img')).toBeVisible()
      await expect(page.locator('.stack-tv-last').first()).toHaveText('Last game 11–7')
      await expect(page.locator('.stack-tv-break')).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-tv-results-${theme}`, cards: tvCards })
    })

    // T10.5: the courts fill the screen, every name stays inside its box, and nothing scrolls.
    for (const courts of [1, 2, 4, 6, 12]) {
      test(`TV names fit their boxes on ${courts} court(s) (T10.5)`, async ({ page }, testInfo) => {
        test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
        await open(page, theme)
        const names = Array.from({ length: courts * 4 + 8 }, (_, i) => (i % 3 === 0 ? `Maximiliana Santos ${i + 1}` : `Player ${i + 1}`))
        await setCourts(page, courts)
        await startStack(page, { names: names.join('\n'), title: TITLE })
        // The window, since TV mode is full screen and can't be resized.
        await page.evaluate(() => document.fonts.ready)
        await page.goto('/paddle-stack?tv=1')
        await expect(page.locator('.stack-tv-name')).toHaveCount(courts * 4)
        await page.evaluate(() => document.fonts.ready)
        // A TV, a small laptop, and a tablet both ways up.
        for (const [width, height] of [[1280, 720], [1180, 820], [820, 1180], [1920, 1080]]) {
          await page.setViewportSize({ width, height })
          const outside = await namesOutside(page)
          expect(outside, `${width} × ${height}`).toEqual([])
          const { share, scroll } = await page.evaluate(() => {
            const board = document.querySelector('.stack-tv')!
            const box = document.querySelector('.stack-tv-courts')!.getBoundingClientRect()
            return { share: box.height / innerHeight, scroll: board.scrollHeight - board.clientHeight }
          })
          expect(scroll, `${width} × ${height}: no scrolling`).toBeLessThanOrEqual(1)
          expect(share, `${width} × ${height}: the courts take most of the screen`).toBeGreaterThan(0.45)
          if (width !== 1920) await checkPage(page, testInfo, { name: `stack-tv-fit-${courts}-${width}-${theme}`, cards: tvCards })
        }
        await checkPage(page, testInfo, { name: `stack-tv-fit-${courts}-${theme}`, cards: tvCards })
      })
    }

    // T10.5: the hard case. Names of three to five words, a win streak on every court and a venue in the header.
    for (const courts of [1, 4, 12]) {
      test(`TV with long names, streaks and a venue on ${courts} court(s) (T10.5)`, async ({ page }, testInfo) => {
        test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
        await open(page, theme)
        await page.evaluate(
          ([stack, key]) => {
            localStorage.setItem('plotline.paddle-stack', stack)
            localStorage.setItem('plotline.paddle-stack.live', key)
          },
          [
            JSON.stringify({ ended: false, session: serialize(streakyStack(courts)), target: null }),
            JSON.stringify({ code: 'k7m2q9', secret: 's', version: 0, venue: { name: 'Claudex Courts Quezon City', logoPath: null } }),
          ],
        )
        await page.evaluate(() => document.fonts.ready)
        await page.goto('/paddle-stack?tv=1')
        await expect(page.locator('.stack-tv-name')).toHaveCount(courts * 4)
        await expect(page.locator('.stack-tv-streak')).toHaveCount(courts)
        await expect(page.locator('.stack-tv-venue')).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        for (const [width, height] of [[1280, 720], [820, 1180], [1920, 1080]]) {
          await page.setViewportSize({ width, height })
          expect(await namesOutside(page), `${width} × ${height}`).toEqual([])
          expect(await brokenWords(page), `${width} × ${height}: words whole`).toEqual([])
          const scroll = await page.locator('.stack-tv').evaluate((el) => el.scrollHeight - el.clientHeight)
          expect(scroll, `${width} × ${height}: no scrolling`).toBeLessThanOrEqual(1)
          await checkPage(page, testInfo, { name: `stack-tv-hard-${courts}-${width}-${theme}`, cards: tvJoinCards })
        }
        if (courts === 4) {
          // As large as fits: a three-word name on a wide court fills its half on two lines, rather than shrinking to stand on three.
          const lines = await page.locator('.stack-tv-side:not(.streak) .stack-tv-name', { hasText: /^Juan dela Cruz$/ }).evaluate((el) => {
            const half = el.closest('.stack-tv-pitch')!.clientHeight / 2
            return half / (parseFloat(getComputedStyle(el).fontSize) * 1.12)
          })
          expect(lines).toBeGreaterThan(1.9)
          expect(lines).toBeLessThan(2.1)
        }
      })
    }

    test('the ?tv=1 window', async ({ page }, testInfo) => {
      test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
      await open(page, theme)
      await startStack(page)
      // Let the stack font finish first: navigating mid-download makes Firefox log the aborted woff2 as an error.
      await page.evaluate(() => document.fonts.ready)
      // The window reads the stack this browser saved, like the one "Open TV in a new window" opens.
      await page.goto('/paddle-stack?tv=1')
      await page.locator('.stack-tv').waitFor()
      await checkPage(page, testInfo, { name: `stack-tv-window-${theme}`, cards: tvCards })
    })

    // T11.10: the name is on one line in the heading, and the TV's footer ("PaddleLine by Plotline · free at …") fits at
    // every size, beside the longest format name.
    test('the PaddleLine name fits in the heading and the TV footer (T11.10)', async ({ page }, testInfo) => {
      await open(page, theme)
      const heading = page.getByRole('heading', { level: 1, name: 'PaddleLine', exact: true })
      await expect(heading).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      expect(await outOfRow(page, 'h1'), 'the heading').toEqual([])
      const s = fillCourts(addPlayers(createSession({ format: 'americano', courts: 2, title: TITLE }), NAMES.split('\n')))
      await page.evaluate((saved) => localStorage.setItem('plotline.paddle-stack', saved), JSON.stringify({ ended: false, session: serialize(s), target: null }))
      await page.goto('/paddle-stack?tv=1')
      const foot = page.locator('.stack-tv-foot')
      await expect(foot).toContainText('PaddleLine by Plotline · free at plotline.fit/paddle-stack')
      await expect(foot).toContainText('Americano (Round Robin) · Doubles')
      await page.evaluate(() => document.fonts.ready)
      expect(await outOfRow(page, '.stack-tv-foot > *', 2), 'the footer').toEqual([])
      const linesOfAddress = await foot.locator('span').first().evaluate((el) => {
        const text = el.firstChild!
        const range = document.createRange()
        range.setStart(text, text.textContent!.indexOf('plotline.fit'))
        range.setEnd(text, text.textContent!.length)
        return range.getClientRects().length
      })
      expect(linesOfAddress, 'the address is whole, on one line').toBe(1)
      await checkPage(page, testInfo, { name: `paddleline-tv-${theme}`, cards: '.stack-tv-foot > *' })
    })

    // T6.6: with a live key on this device the TV's bottom slot shows the join QR and short link. Nothing is
    // published until the board changes, so no backend is needed.
    test('TV mode and the ?tv=1 window with the join QR', async ({ page }, testInfo) => {
      test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
      await open(page, theme)
      await startStack(page, { title: TITLE })
      await page.evaluate(() => {
        localStorage.setItem('plotline.paddle-stack.live', JSON.stringify({ code: 'k7m2q9', secret: 's', version: 0 }))
        return document.fonts.ready
      })
      await page.goto('/paddle-stack?tv=1')
      const slot = page.locator('.stack-tv-qr')
      await expect(slot.locator('canvas')).toBeVisible()
      await expect(slot).toContainText('/paddle-stack/live/k7m2q9')
      await checkPage(page, testInfo, { name: `stack-tv-join-window-${theme}`, cards: tvJoinCards })
      await page.goto('/paddle-stack')
      await menu(page, 'TV mode')
      await expect(page.locator('.stack-tv-qr canvas')).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-tv-join-${theme}`, cards: tvJoinCards })
    })

    // T6.6: below 640 px the TV board has no room for the QR, so the slot stays hidden even while live.
    test('the ?tv=1 window hides the join QR below 640 px', async ({ page }) => {
      test.skip((page.viewportSize()?.width ?? 0) >= 640, 'only for phone widths')
      await open(page, theme)
      await startStack(page)
      await page.evaluate(() => {
        localStorage.setItem('plotline.paddle-stack.live', JSON.stringify({ code: 'k7m2q9', secret: 's', version: 0 }))
        return document.fonts.ready
      })
      await page.goto('/paddle-stack?tv=1')
      await page.locator('.stack-tv').waitFor()
      await expect(page.locator('.stack-tv-qr canvas')).toBeAttached()
      await expect(page.locator('.stack-tv-qr')).toBeHidden()
    })
  })
}
