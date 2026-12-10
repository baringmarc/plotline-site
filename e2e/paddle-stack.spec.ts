// `/paddle-stack` in every device-matrix project, both themes (TASKS.md T8.1): the start screen, a started board,
// TV mode (only in the `*-pc` projects, 1920×1080) and the `?tv=1` window; T8.3 adds a singles board and TV with a title;
// T8.5 the full start screen (name chips with levels, the format grid: one column below 820 px, two from 820);
// T8.6 the TV's logo, court bands with a last result, and who's on a break; T8.9 pairs locked among the name chips
// and a mixed doubles board (solos and locked pairs, Pair with… and Unlock).
import { expect, test, type Page } from '@playwright/test'
import { checkPage, setTheme, stubNetwork, watch } from './helpers.ts'
import { themes, tvViewport } from './matrix.ts'

const NAMES = ['Ana', 'Ben', 'Carla', 'Dante', 'Ella', 'Felix', 'Gia', 'Hugo', 'Ines', 'Jun'].join('\n')

const startCards = '.formcard.stack-start, .stack-guide-grid > *, .stack-faq'
const boardCards = '.stack-title, .stack-courts > *, .stack-line, .stack-standings, .stack-actions'
const tvCards = '.stack-tv-logo, .stack-tv-title, .stack-tv-banner, .stack-tv-courts > *, .stack-tv-bottom'
const tvJoinCards = '.stack-tv-logo, .stack-tv-title, .stack-tv-courts > *, .stack-tv-bottom-main, .stack-tv-qr'
const TITLE = 'Sunday Open Play (ALL LEVELS)'

async function open(page: Page, theme: (typeof themes)[number], path = '/paddle-stack') {
  watch(page)
  await stubNetwork(page)
  await setTheme(page, theme)
  await page.goto(path)
}

async function startStack(page: Page, opts: { singles?: boolean; title?: string; winnerOnly?: boolean } = {}) {
  if (opts.title) await page.getByRole('textbox', { name: 'Game title (optional)' }).fill(opts.title)
  if (opts.singles) await page.getByRole('radio', { name: 'Singles' }).check()
  if (opts.winnerOnly) await page.getByRole('radio', { name: 'Winner only' }).check()
  await page.getByRole('textbox', { name: 'Players' }).fill(NAMES)
  await page.getByRole('button', { name: 'Start the stack' }).click()
  await page.getByRole('button', { name: 'TV mode' }).waitFor()
}

const isTvProject = (projectName: string) => projectName.endsWith(`-${tvViewport}`)

for (const theme of themes) {
  test.describe(`paddle stack, ${theme}`, () => {
    test('start screen', async ({ page }, testInfo) => {
      await open(page, theme)
      await page.getByRole('button', { name: 'Start the stack' }).waitFor()
      await checkPage(page, testInfo, { name: `stack-start-${theme}`, cards: startCards })
    })

    test('start screen with players, levels and locked pairs', async ({ page }, testInfo) => {
      await open(page, theme)
      await page.getByRole('textbox', { name: 'Players' }).fill(NAMES)
      await page.getByRole('combobox', { name: 'Level for Ana' }).selectOption({ label: 'Advanced' })
      await page.getByRole('combobox', { name: 'Pair Ana with…' }).selectOption('Dante')
      await page.getByRole('combobox', { name: 'Pair Ella with…' }).selectOption('Jun')
      await page.getByRole('group', { name: 'Ana & Dante' }).waitFor()
      await page.getByRole('group', { name: 'Ella & Jun' }).waitFor()
      await expect(page.getByRole('radio', { name: 'Fixed pairs' })).toHaveCount(0)
      const columns = await page
        .locator('.stack-formats')
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length)
      const width = page.viewportSize()?.width ?? 0
      expect(columns).toBe(width >= 820 ? 2 : 1)
      await checkPage(page, testInfo, { name: `stack-start-full-${theme}`, cards: '.stack-formats > *, .stack-chips > *, .stack-format-details' })
    })

    test('mixed doubles board: solos and locked pairs', async ({ page }, testInfo) => {
      await open(page, theme)
      await page.getByRole('textbox', { name: 'Players' }).fill(NAMES)
      await page.getByRole('combobox', { name: 'Pair Ana with…' }).selectOption('Ben')
      await page.getByRole('button', { name: 'Start the stack' }).click()
      await page.getByRole('button', { name: 'TV mode' }).waitFor()
      // Ana & Ben play the next two solos on court 1; court 2 takes the next four solos.
      await expect(page.getByRole('region', { name: 'Court 1' })).toContainText('Ana & Ben')
      const upNext = page.getByRole('region', { name: 'Up next' })
      // Lock two waiting players on the board; the pair stands at the further-back partner's spot.
      await upNext.getByRole('combobox', { name: 'Pair Ines with…' }).selectOption({ label: 'Jun' })
      await expect(upNext.getByRole('listitem').filter({ hasText: 'Ines & Jun' })).toBeVisible()
      await expect(upNext.getByRole('button', { name: 'Unlock Ines & Jun' })).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-board-pairs-${theme}`, cards: boardCards })
      await upNext.getByRole('button', { name: 'Unlock Ines & Jun' }).click()
      await expect(upNext.getByRole('listitem').filter({ hasText: 'Ines & Jun' })).toHaveCount(0)
      await expect(upNext.getByRole('combobox', { name: 'Pair Ines with…' })).toBeVisible()
    })

    test('started board', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      await checkPage(page, testInfo, { name: `stack-board-${theme}`, cards: boardCards })
    })

    test('started singles board with a title', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page, { singles: true, title: TITLE })
      await page.locator('.stack-title').waitFor()
      await checkPage(page, testInfo, { name: `stack-board-singles-${theme}`, cards: boardCards })
    })

    test('singles TV mode with a title', async ({ page }, testInfo) => {
      test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
      await open(page, theme)
      await startStack(page, { singles: true, title: TITLE })
      await page.getByRole('button', { name: 'TV mode' }).click()
      await page.locator('.stack-tv-title').waitFor()
      await checkPage(page, testInfo, { name: `stack-tv-singles-${theme}`, cards: tvCards })
    })

    test('TV mode', async ({ page }, testInfo) => {
      test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
      await open(page, theme)
      await startStack(page)
      await page.getByRole('button', { name: 'TV mode' }).click()
      await page.getByRole('button', { name: 'Exit TV mode' }).waitFor()
      await checkPage(page, testInfo, { name: `stack-tv-${theme}`, cards: tvCards })
    })

    test('a Winner only session records who won, with no points (T9.3)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page, { winnerOnly: true })
      const court1 = page.getByRole('region', { name: 'Court 1' })
      await expect(court1.getByRole('button', { name: 'Enter score' })).toHaveCount(0)
      await court1.getByRole('button', { name: / won$/ }).first().click()
      const table = page.getByRole('table').first()
      await expect(table.getByRole('columnheader', { name: 'W' })).toBeVisible()
      await expect(table.getByRole('columnheader', { name: '+/−' })).toHaveCount(0)
      await checkPage(page, testInfo, { name: `stack-winner-only-${theme}`, cards: boardCards })
    })

    test('adding and removing a court during a session (T9.4)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      // Ten players on two courts: both courts busy, two waiting.
      await page.getByRole('button', { name: 'Add a court' }).click()
      const court3 = page.getByRole('region', { name: 'Court 3' })
      await expect(court3.getByText('Waiting for 4 players')).toBeVisible()
      await page.getByRole('button', { name: 'Remove court 3' }).click()
      await expect(page.getByRole('region', { name: 'Court 3' })).toHaveCount(0)
      // A busy last court closes after its game (the user's call, 2026-12-08).
      const court2 = page.getByRole('region', { name: 'Court 2' })
      await page.getByRole('button', { name: 'Remove court 2' }).click()
      await expect(court2.getByText('Closing after this game')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Remove court 2' })).toBeDisabled()
      await expect(page.getByText('Court 2 closes after this game.')).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-courts-closing-${theme}`, cards: boardCards })
      await court2.getByRole('button', { name: 'Skip score' }).click()
      await expect(page.getByRole('region', { name: 'Court 2' })).toHaveCount(0)
      await expect(page.getByRole('region', { name: 'Court 1' })).toBeVisible()
    })

    test('replacing a player on court (T9.5)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      // Ten players on two courts: Ana & Carla vs Ben & Dante on court 1; Ines and Jun wait.
      const court1 = page.getByRole('region', { name: 'Court 1' })
      await court1.getByRole('button', { name: 'Replace Ana' }).click()
      const dialog = page.getByRole('dialog', { name: 'Replace Ana' })
      await expect(dialog.getByRole('combobox', { name: 'Who comes in' })).toHaveValue('')
      await expect(dialog.getByText('Where does Ana go?')).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-replace-dialog-${theme}`, cards: '.stack-replace-dialog' })
      await dialog.getByRole('button', { name: 'Time out' }).click()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(court1.getByRole('button', { name: 'Replace Ines' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Back in line Ana' })).toBeVisible()
    })

    test('a fixed match in Up next (T9.6)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      // Ten players on two courts, Ines and Jun waiting; two more join: Kim and Leo.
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
      const entry = upNext.locator('li.stack-line-match')
      await expect(entry).toContainText('Fixed match: Ines & Leo vs Jun & Kim')
      await expect(entry.getByRole('button', { name: 'Cancel the fixed match Ines & Leo vs Jun & Kim' })).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-match-upnext-${theme}`, cards: boardCards })
      // Its turn: court 1 frees up and the match goes on as picked.
      const court1 = page.getByRole('region', { name: 'Court 1' })
      await court1.getByRole('button', { name: 'Skip score' }).click()
      await expect(court1.getByRole('button', { name: 'Replace Ines' })).toBeVisible()
      await expect(court1.getByRole('button', { name: 'Replace Kim' })).toBeVisible()
      await expect(entry).toHaveCount(0)
    })

    test('12 courts on the board (T9.4)', async ({ page }, testInfo) => {
      await open(page, theme)
      await page.getByRole('combobox', { name: 'Courts' }).selectOption('11')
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
      await page.getByRole('combobox', { name: 'Courts' }).selectOption('11')
      await startStack(page)
      await page.getByRole('button', { name: 'Add a court' }).click()
      await page.getByRole('button', { name: 'TV mode' }).click()
      await page.getByRole('region', { name: 'Court 12' }).waitFor()
      await checkPage(page, testInfo, { name: `stack-tv-courts-12-${theme}`, cards: tvCards })
    })

    test('a winning score under 11 is refused (T9.2)', async ({ page }, testInfo) => {
      await open(page, theme)
      await startStack(page)
      const court1 = page.getByRole('region', { name: 'Court 1' })
      await court1.getByRole('button', { name: 'Enter score' }).click()
      const boxes = court1.getByRole('textbox')
      await boxes.nth(0).fill('10')
      await boxes.nth(1).fill('8')
      await court1.getByRole('button', { name: 'Save score' }).click()
      await expect(court1.getByText('The winning score must be 11 or more.')).toBeVisible()
      await expect(boxes.nth(0)).toHaveValue('10')
      await checkPage(page, testInfo, { name: `stack-low-score-${theme}`, cards: boardCards })
    })

    test('TV mode with a last result and a break', async ({ page }, testInfo) => {
      test.skip(!isTvProject(testInfo.project.name), 'the TV board runs only at 1920×1080')
      await open(page, theme)
      await startStack(page, { title: TITLE })
      const court1 = page.getByRole('region', { name: 'Court 1' })
      await court1.getByRole('button', { name: 'Enter score' }).click()
      const boxes = court1.getByRole('textbox')
      await boxes.nth(0).fill('11')
      await boxes.nth(1).fill('7')
      await court1.getByRole('button', { name: 'Save score' }).click()
      const upNext = page.getByRole('region', { name: 'Up next' })
      await upNext.getByRole('button', { name: /Time out/ }).first().click()
      await page.getByRole('button', { name: 'TV mode' }).click()
      await expect(page.locator('.stack-tv-logo img')).toBeVisible()
      await expect(page.locator('.stack-tv-last').first()).toHaveText('Last game 11–7')
      await expect(page.locator('.stack-tv-break')).toBeVisible()
      await checkPage(page, testInfo, { name: `stack-tv-results-${theme}`, cards: tvCards })
    })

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
      await page.getByRole('button', { name: 'TV mode' }).click()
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
