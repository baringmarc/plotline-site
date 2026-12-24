// T8.7 share cards in every device-matrix project, both themes: the preview dialog for a player's card and the group
// card (no sideways scroll, no overlap, no console errors, a screenshot each), and the network log while making and
// sharing a card with an uploaded photo: nothing but the cards' fonts may be fetched (TASKS.md T8.7 and T10.7a Acceptance).
import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page, type Request } from '@playwright/test'
import { checkPage, setTheme, stubNetwork, watch } from './helpers.ts'
import { themes } from './matrix.ts'

const NAMES = ['Ana', 'Ben', 'Carla', 'Dante', 'Ella', 'Felix', 'Gia', 'Hugo', 'Ines', 'Jun'].join('\n')
const PHOTO = fileURLToPath(new URL('../public/demo/court-1.webp', import.meta.url))
const dialogCards = '.sc-studio > .sb-sheet-head, .sc-preview, .sc-panel'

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

/** No accessibility violations in the studio, and every control in it at least 44 px high (T10.7b). */
async function checkStudio(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))))
  const axe = await new AxeBuilder({ page }).include('.sc-studio').analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
  const small = await page.locator('.sc-studio :is(button, label)').evaluateAll((els) =>
    els
      .map((el) => ({ r: el.getBoundingClientRect(), name: el.getAttribute('aria-label') ?? el.textContent }))
      .filter(({ r }) => r.width > 0 && (r.width < 43.5 || r.height < 43.5))
      .map(({ r, name }) => `${name} ${Math.round(r.width)}×${Math.round(r.height)}`),
  )
  expect(small).toEqual([])
}

/** Opens one of the studio's tabs (T10.7b). */
async function openTab(page: Page, name: 'Font' | 'Court' | 'Layout' | 'Show') {
  await page.getByRole('dialog', { name: 'Share a card' }).getByRole('tab', { name }).click()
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

    // T10.7b: Save and Share stay on screen whatever the tab, everything is at least 44 px, and axe finds nothing.
    test('the card studio, tab by tab', async ({ page }, testInfo) => {
      test.slow() // four axe runs and a redraw: about 5 s alone, over 30 s on a busy machine
      await scoredBoard(page, theme)
      await page.getByRole('button', { name: /^Share card for / }).first().click()
      const dialog = page.getByRole('dialog', { name: 'Share a card' })
      await previewReady(page)
      for (const name of ['Font', 'Court', 'Layout', 'Show'] as const) {
        await openTab(page, name)
        for (const button of ['Save', 'Share']) await expect(dialog.getByRole('button', { name: button, exact: true })).toBeInViewport({ ratio: 1 })
        await checkStudio(page)
        await checkPage(page, testInfo, { name: `stack-studio-${name.toLowerCase()}-${theme}`, cards: dialogCards })
      }
      // Tab goes round inside the studio, past the last control and the other tabs' hidden ones.
      for (let i = 0; i < 9; i++) {
        await page.keyboard.press('Tab')
        expect(await dialog.evaluate((el) => el.contains(document.activeElement)), `Tab ${i + 1}`).toBe(true)
      }
      await openTab(page, 'Layout')
      await dialog.getByRole('radio', { name: 'Sticker' }).check()
      await expect(dialog.getByRole('radio', { name: 'Post' })).toHaveCount(0)
      // The sticker is drawn on a clear canvas: its corners are see-through.
      await expect
        .poll(
          () =>
            dialog.getByRole('img', { name: 'Preview of the card' }).evaluate((img: HTMLImageElement) => {
              const canvas = document.createElement('canvas')
              canvas.width = img.naturalWidth
              canvas.height = img.naturalHeight
              const ctx = canvas.getContext('2d')!
              ctx.drawImage(img, 0, 0)
              return [canvas.width, ctx.getImageData(1, 1, 1, 1).data[3], ctx.getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[3]]
            }),
          { timeout: 20_000 },
        )
        .toEqual([1000, 0, 255])
      await checkPage(page, testInfo, { name: `stack-studio-sticker-${theme}`, cards: dialogCards })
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
