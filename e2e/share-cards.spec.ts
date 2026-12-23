// T8.7 share cards in every device-matrix project, both themes: the preview dialog for a player's card and the group
// card (no sideways scroll, no overlap, no console errors, a screenshot each), and the network log while making and
// sharing a card with an uploaded photo: nothing but the cards' fonts may be fetched (TASKS.md T8.7 and T10.7a Acceptance).
import { fileURLToPath } from 'node:url'
import { expect, test, type Page, type Request } from '@playwright/test'
import { checkPage, setTheme, stubNetwork, watch } from './helpers.ts'
import { themes } from './matrix.ts'

const NAMES = ['Ana', 'Ben', 'Carla', 'Dante', 'Ella', 'Felix', 'Gia', 'Hugo', 'Ines', 'Jun'].join('\n')
const PHOTO = fileURLToPath(new URL('../public/demo/court-1.jpg', import.meta.url))
// The Share/Close bar is left out: it sticks to the bottom over the options on a phone, on purpose (opaque background).
const dialogCards = '.stack-card-preview, .stack-card-options'

async function scoredBoard(page: Page, theme: (typeof themes)[number], names = NAMES) {
  watch(page)
  await stubNetwork(page)
  await setTheme(page, theme)
  await page.goto('/paddle-stack')
  await page.getByRole('textbox', { name: 'Game title (optional)' }).fill('Sunday Open Play')
  await page.getByRole('textbox', { name: 'Players' }).fill(names)
  await page.getByRole('button', { name: /^Start with / }).click()
  const court1 = page.getByRole('region', { name: 'Court 1' })
  await court1.getByRole('button', { name: / won, court 1$/ }).first().click()
  await page.getByRole('dialog', { name: 'Court 1: who won?' }).getByRole('button', { name: 'Loser scored 7' }).click()
  // On a phone the standings are a tab of their own (T10.3b).
  const standings = page.getByRole('tab', { name: 'Standings' })
  if (await standings.count()) await standings.click()
  await page.getByRole('button', { name: 'Share standings' }).waitFor()
}

async function previewReady(page: Page) {
  const img = page.getByRole('dialog', { name: 'Share a card' }).getByRole('img', { name: 'Preview of the card' })
  // Encoding a 1080×1920 PNG takes about a second in headless browsers, longer with the matrix running in parallel.
  await expect(img).toHaveAttribute('src', /^blob:/, { timeout: 20_000 })
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { timeout: 20_000 }).toBe(true)
}

/** Opens one of the studio's tabs; before T10.7b every choice is on the page at once. */
async function openTab(page: Page, name: 'Font' | 'Court' | 'Layout' | 'Show') {
  const tab = page.getByRole('dialog', { name: 'Share a card' }).getByRole('tab', { name })
  if (await tab.count()) await tab.click()
}

/** Every request from now on but the page's own blobs and the cards' fonts, which come from Google Fonts (T10.7a). */
function otherRequests(page: Page): string[] {
  const requests: string[] = []
  page.on('request', (r: Request) => {
    const url = r.url()
    if (!/^(blob:|data:|https:\/\/fonts\.(googleapis|gstatic)\.com\/)/.test(url)) requests.push(`${r.method()} ${url}`)
  })
  return requests
}

// T9.1: a long session's standings are all on the card (two columns), or on more than one image.
const many = (n: number) => Array.from({ length: n }, (_, i) => `Player ${i + 1}`).join('\n')

for (const theme of themes) {
  test.describe(`share cards, ${theme}`, () => {
    test('player card preview', async ({ page }, testInfo) => {
      await scoredBoard(page, theme)
      await page.getByRole('button', { name: /^Share card for / }).first().click()
      await previewReady(page)
      await checkPage(page, testInfo, { name: `stack-card-player-${theme}`, cards: dialogCards })
    })

    test('group card preview, post size', async ({ page }, testInfo) => {
      await scoredBoard(page, theme)
      await page.getByRole('button', { name: 'Share standings' }).click()
      await page.getByRole('radio', { name: 'Post' }).check()
      await previewReady(page)
      await checkPage(page, testInfo, { name: `stack-card-group-${theme}`, cards: dialogCards })
    })

    for (const size of ['Story', 'Post'] as const) {
      test(`group card with 24 players, ${size.toLowerCase()} size`, async ({ page }, testInfo) => {
        await scoredBoard(page, theme, many(24))
        await page.getByRole('button', { name: 'Share standings' }).click()
        await page.getByRole('radio', { name: size }).check()
        await previewReady(page)
        await checkPage(page, testInfo, { name: `stack-card-group-24-${size.toLowerCase()}-${theme}`, cards: dialogCards })
      })
    }

    test('group card with 70 players takes two images', async ({ page }, testInfo) => {
      await scoredBoard(page, theme, many(70))
      await page.getByRole('button', { name: 'Share standings' }).click()
      const dialog = page.getByRole('dialog', { name: 'Share a card' })
      for (const n of [1, 2]) {
        const img = dialog.getByRole('img', { name: `Preview of image ${n} of 2` })
        await expect(img).toHaveAttribute('src', /^blob:/, { timeout: 20_000 })
      }
      await checkPage(page, testInfo, { name: `stack-card-group-70-${theme}`, cards: dialogCards })
    })
  })
}

test('nothing but fonts is fetched while making and sharing a card, uploaded photo included', async ({ page }) => {
  // Download, not the share sheet, so the run ends the same way in every engine.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  })
  await scoredBoard(page, 'light')
  await page.evaluate(() => document.fonts.ready.then(() => undefined))

  const requests = otherRequests(page)

  await page.getByRole('button', { name: /^Share card for / }).first().click()
  await previewReady(page)
  await openTab(page, 'Court')
  await page.getByLabel(/own photo/).setInputFiles(PHOTO)
  await expect(page.getByRole('radio', { name: 'Your photo' })).toBeChecked()
  await page.getByRole('slider', { name: 'Darken the photo' }).fill('70')
  await page.getByRole('radio', { name: 'Post' }).check()
  await previewReady(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Share', exact: true }).click()
  expect((await download).suggestedFilename()).toMatch(/^paddle-stack-.+\.png$/)

  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: 'Share standings' }).click()
  await previewReady(page)

  expect(requests).toEqual([])
})

// T10.7a: arranging the player card with a real pointer (mouse here; touch is the user's by-eye check), in every
// project and both themes: pick a font and a layout, drag the card, leave a part out, and it all comes back on
// reopening, for the next player too. Nothing but the cards' own fonts is fetched.
for (const theme of themes) {
  test(`arrange the player card, ${theme}`, async ({ page }, testInfo) => {
    await scoredBoard(page, theme)
    const requests = otherRequests(page)
    await page.getByRole('button', { name: /^Share card for / }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Share a card' })
    await previewReady(page)
    await expect(dialog.getByRole('radio', { name: 'Stadium' })).toBeChecked()
    await dialog.getByRole('radio', { name: 'Marker' }).check()

    await openTab(page, 'Layout')
    // Big score fills the image, so there's nothing to move until Tiles or Strip is picked.
    const card = dialog.getByRole('button', { name: 'Move the card' })
    await expect(dialog.getByRole('radio', { name: 'Big score' })).toBeChecked()
    await expect(card).toHaveCount(0)
    await dialog.getByRole('radio', { name: 'Tiles' }).check()
    await expect(card).toBeVisible({ timeout: 20_000 })
    const before = (await card.boundingBox())!
    const at = { x: before.x + before.width / 2, y: before.y + before.height / 2 }
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    await page.mouse.move(at.x, at.y - 40, { steps: 6 })
    await page.mouse.up()
    await expect.poll(async () => (await card.boundingBox())!.y).toBeLessThan(before.y - 15)
    await dialog.getByRole('slider', { name: 'Card size' }).fill('0.8')

    await openTab(page, 'Show')
    await dialog.getByRole('checkbox', { name: 'Best streak' }).uncheck()
    await previewReady(page)
    await checkPage(page, testInfo, { name: `stack-card-arranged-${theme}`, cards: dialogCards })

    await dialog.getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('button', { name: /^Share card for / }).nth(1).click()
    await previewReady(page)
    await expect(dialog.getByRole('radio', { name: 'Marker' })).toBeChecked()
    await openTab(page, 'Show')
    await expect(dialog.getByRole('checkbox', { name: 'Best streak' })).not.toBeChecked()
    await openTab(page, 'Layout')
    await expect(dialog.getByRole('radio', { name: 'Tiles' })).toBeChecked()
    await expect(dialog.getByRole('slider', { name: 'Card size' })).toHaveValue('0.8')
    await dialog.getByRole('button', { name: 'Reset layout' }).click()
    await expect(dialog.getByRole('slider', { name: 'Card size' })).toHaveValue('1')
    expect(requests).toEqual([])
  })
}
