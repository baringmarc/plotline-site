// T8.7 share cards in every device-matrix project, both themes: the preview dialog for a player's card and the group
// card (no sideways scroll, no overlap, no console errors, a screenshot each), and the network log while making and
// sharing a card with an uploaded photo: nothing but the cards' fonts may be fetched (TASKS.md T8.7 and T10.7a Acceptance).
import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page, type Request } from '@playwright/test'
import { serialize } from '../src/features/stack/engine.ts'
import { checkPage, setTheme, stubNetwork, watch } from './helpers.ts'
import { themes } from './matrix.ts'
import { findOverlaps, type Box } from './overlap.ts'
import { worstStandings } from './worstStandings.ts'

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
  expect((await download).suggestedFilename()).toMatch(/^paddleline-.+\.png$/)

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
    // T12.1: how solid the card is, remembered with the rest.
    await expect(dialog.getByRole('slider', { name: 'Card background' })).toHaveValue('100')
    await dialog.getByRole('slider', { name: 'Card background' }).fill('40')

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
    await expect(dialog.getByRole('slider', { name: 'Card background' }), 'Reset layout leaves it').toHaveValue('40')
    expect(requests).toEqual([])
  })
}

/** The colour of one pixel of the previewed picture, in card pixels, as [r, g, b, a]. */
const pixel = (page: Page, x: number, y: number) =>
  page.getByRole('dialog', { name: 'Share a card' }).getByRole('img', { name: 'Preview of the card' }).evaluate(
    (img: HTMLImageElement, [px, py]) => {
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0)
      return [...ctx.getImageData(px, py, 1, 1).data]
    },
    [x, y],
  )
/** Waits until the picture has a colour there, give or take the rounding. */
const expectPixel = (page: Page, [x, y]: [number, number], want: number[], what: string) =>
  expect.poll(async () => (await pixel(page, x, y)).every((v, i) => Math.abs(v - want[i]) <= 3), { message: what, timeout: 20_000 }).toBe(true)

/** The lowest contrast of a colour with the sticker preview's two checks. */
async function checksContrast(page: Page, colour: readonly number[]) {
  const image = await page.locator('.sc-clear').evaluate((el) => getComputedStyle(el).backgroundImage)
  const checks = [...image.matchAll(/rgb\((\d+), (\d+), (\d+)\)/g)].map((m) => m.slice(1).map(Number))
  expect(checks.length, image).toBeGreaterThanOrEqual(2)
  const light = (c: readonly number[]) => {
    const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05
  }
  return Math.min(...checks.map((c) => Math.max(light(c), light(colour)) / Math.min(light(c), light(colour))))
}

// T12.1: the Card background slider in a real browser, over a photo: on Tiles, Strip and Sticker only, by keyboard too,
// and the picture itself at 100, 50 and 0%.
for (const theme of themes) {
  test(`see-through cards, ${theme}`, async ({ page }, testInfo) => {
    test.slow() // a dozen redraws and three axe runs
    await scoredBoard(page, theme)
    await page.getByRole('button', { name: /^Share card for / }).first().click()
    const dialog = page.getByRole('dialog', { name: 'Share a card' })
    const slider = dialog.getByRole('slider', { name: 'Card background' })
    await previewReady(page)
    await openTab(page, 'Court')
    await page.getByLabel(/own photo/).setInputFiles(PHOTO)
    await openTab(page, 'Layout')
    await expect(slider, 'none on Big score').toHaveCount(0)

    // A place on each panel with nothing on it: just in from its left edge.
    const spots: ['Tiles' | 'Strip', [number, number]][] = [
      ['Tiles', [100, 900]],
      ['Strip', [30, 1254]],
    ]
    for (const [look, at] of spots) {
      await dialog.getByRole('radio', { name: look }).check()
      await slider.fill('100')
      await expectPixel(page, at, [29, 22, 19, 255], `${look}, solid`)
      const solid = await pixel(page, ...at)
      await slider.fill('0')
      await expect.poll(async () => Math.abs((await pixel(page, ...at))[0] - solid[0]), { message: `${look}, the photo alone`, timeout: 20_000 }).toBeGreaterThan(8)
      const photo = await pixel(page, ...at)
      await slider.fill('50')
      await expectPixel(page, at, solid.map((v, i) => (v + photo[i]) / 2), `${look}, half`)
      await checkStudio(page)
      await checkPage(page, testInfo, { name: `stack-card-half-${look.toLowerCase()}-${theme}`, cards: dialogCards })
    }

    // The value is one for the three layouts; the keys move it by 5 and it's read out as a percent.
    await dialog.getByRole('radio', { name: 'Sticker' }).check()
    await expect(slider).toHaveValue('50')
    await expect(slider).toHaveAttribute('aria-valuetext', '50%')
    await expect.poll(async () => (await pixel(page, 81, 439))[3], { message: 'Sticker, half', timeout: 20_000 }).toBe(128)
    await checkStudio(page)
    await checkPage(page, testInfo, { name: `stack-card-half-sticker-${theme}`, cards: dialogCards })
    await slider.focus()
    await page.keyboard.press('ArrowLeft')
    await expect(slider).toHaveValue('45')
    await expect(slider).toHaveAttribute('aria-valuetext', '45%')
    await page.keyboard.press('End')
    await expect(slider).toHaveValue('100')
    await expect.poll(async () => (await pixel(page, 81, 439))[3], { message: 'Sticker, solid', timeout: 20_000 }).toBe(255)
    await page.keyboard.press('Home')
    await expect(slider).toHaveValue('0')
    await expect.poll(async () => (await pixel(page, 81, 439))[3], { message: 'Sticker, clear', timeout: 20_000 }).toBe(0)
    for (const corner of [1, 998] as const) expect((await pixel(page, corner, 1))[3], 'its corners stay clear').toBe(0)
    // With no panel its text stands on the preview's checks: small text still reads there, light or dark, in both themes.
    for (const [court, small] of [
      ['Clay', [246, 228, 221]],
      ['Night', [230, 217, 198]],
      ['Sage', [59, 47, 42]],
      ['Sand', [90, 74, 66]],
    ] as const) {
      await openTab(page, 'Court')
      await dialog.getByRole('radio', { name: court }).check()
      await expect.poll(() => checksContrast(page, small), { message: `${court}’s small text on the checks`, timeout: 20_000 }).toBeGreaterThanOrEqual(4.5)
    }
  })
}

/** Remembers every text a canvas draws, with its box in card pixels in the font it really got (T12.2). */
function recordCanvasText(page: Page) {
  return page.addInitScript(() => {
    const cards: { width: number; height: number; done: boolean; texts: { text: string; font: string; x: number; y: number; width: number; height: number }[] }[] = []
    const of = new WeakMap<HTMLCanvasElement, (typeof cards)[number]>()
    Object.assign(window, { drawnCards: cards })
    const { fillText } = CanvasRenderingContext2D.prototype
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
      let card = of.get(this.canvas)
      if (!card) {
        card = { width: this.canvas.width, height: this.canvas.height, done: false, texts: [] }
        of.set(this.canvas, card)
        cards.push(card)
      }
      const m = this.getTransform()
      const box = this.measureText(text)
      card.texts.push({
        text,
        font: this.font,
        x: m.e + (x - box.actualBoundingBoxLeft) * m.a,
        y: m.f + (y - box.actualBoundingBoxAscent) * m.d,
        width: (box.actualBoundingBoxLeft + box.actualBoundingBoxRight) * m.a,
        height: (box.actualBoundingBoxAscent + box.actualBoundingBoxDescent) * m.d,
      })
      return fillText.call(this, text, x, y, ...rest)
    }
    const { toBlob } = HTMLCanvasElement.prototype
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      const card = of.get(this)
      if (card) card.done = true
      return toBlob.apply(this, args)
    }
  })
}
type DrawnCard = { width: number; height: number; done: boolean; texts: { text: string; font: string; x: number; y: number; width: number; height: number }[] }
/** The last finished card, once it's in this font and size. */
async function lastCard(page: Page, family: string, height: number): Promise<DrawnCard> {
  const read = () => page.evaluate(() => (window as unknown as { drawnCards: DrawnCard[] }).drawnCards.at(-1))
  await expect
    .poll(async () => {
      const card = await read()
      return card?.done && card.height === height && card.texts.some((t) => t.font.includes(family))
    }, { message: `${family} at ${height}`, timeout: 20_000 })
    .toBe(true)
  return (await read())!
}

// T12.2: the standings card with long names, "10–12", "100%" and "+105", drawn with the real fonts: Win % in the rows up
// to the most players one column holds, only on the paddles past it, and in +/−'s place in a Winner only session.
const FAMILIES = { Stadium: 'Anton', Wide: 'Unbounded', Speed: 'Kanit', Marker: 'Permanent Marker' } as const
test('Win % on the standings card, in every font', async ({ page }, testInfo) => {
  test.slow() // twenty redraws
  const errors = watch(page)
  await stubNetwork(page)
  await recordCanvasText(page)
  await setTheme(page, 'light')
  await page.goto('/paddle-stack')
  const dialog = page.getByRole('dialog', { name: 'Share a card' })
  for (const [size, height, players, scoring] of [
    ['Story', 1920, 19, undefined],
    ['Story', 1920, 20, undefined],
    ['Post', 1350, 16, undefined],
    ['Post', 1350, 17, undefined],
    ['Post', 1350, 17, 'winner'],
  ] as const) {
    const session = serialize(worstStandings(players, scoring))
    await page.evaluate((saved) => localStorage.setItem('plotline.paddle-stack', saved), JSON.stringify({ ended: true, session, target: null }))
    await page.goto('/paddle-stack')
    await page.getByRole('button', { name: 'Share standings' }).click()
    await dialog.getByRole('radio', { name: size }).check()
    for (const [name, family] of Object.entries(FAMILIES)) {
      await openTab(page, 'Font')
      await dialog.getByRole('radio', { name }).check()
      const what = `${players} players${scoring ? ', Winner only' : ''}, ${size}, ${name}`
      const card = await lastCard(page, family, height)
      const texts = card.texts.filter((t) => t.text !== 'km')
      const words = texts.map((t) => t.text)
      const boxes: Box[] = texts.map((t) => ({ ...t, label: t.text }))
      expect(findOverlaps(boxes).map(([a, b]) => `"${a.label}" × "${b.label}"`), `${what}: text over text`).toEqual([])
      expect(texts.filter((t) => t.x < 0 || t.y < 0 || t.x + t.width > card.width || t.y + t.height > card.height).map((t) => t.text), `${what}: off the card`).toEqual([])
      const rows = players - 3
      const oneColumn = players === (size === 'Story' ? 19 : 16)
      // "—" for the odd one out, who hasn't played.
      const percents = words.filter((w) => /^(\d+%|—)$/.test(w)).length
      expect(percents, `${what}: Win %`).toBe((oneColumn || scoring ? rows : 0) + (size === 'Post' ? 3 : 0))
      expect(words.filter((w) => /^(1st|2nd|3rd), \d+%$/.test(w)), `${what}: the paddles`).toHaveLength(size === 'Story' ? 3 : 0)
      expect(words.includes('+105'), `${what}: +/−`).toBe(!scoring)
      expect(words, what).toEqual(expect.arrayContaining(['10–0', '10–12']))
      if (oneColumn || scoring) expect(words, what).toContain('100%')
      await previewReady(page)
      await dialog.getByRole('img', { name: 'Preview of the card' }).screenshot({ path: testInfo.outputPath(`win-percent-${size}-${players}${scoring ? '-winner' : ''}-${name}.png`) })
    }
  }
  expect(errors()).toEqual([])
})

// T13.1: a card seen full screen, at the sizes its picture was measured at: two phones with the browser's bars showing,
// a laptop, and a phone on its side.
const SCREENS = [
  { name: 'a phone, 360×640', width: 360, height: 640, upright: true },
  { name: 'a phone, 390×664', width: 390, height: 664, upright: true },
  { name: 'a laptop', width: 1280, height: 800, upright: false },
  { name: 'a phone on its side', width: 740, height: 360, upright: false },
] as const
const STORY = [1080, 1920]
const POST = [1080, 1350]

/** A touch screen in every engine, as far as the page can ask (Firefox can't be made one). */
const touchScreen = (page: Page) =>
  page.addInitScript(() => {
    const real = window.matchMedia.bind(window)
    window.matchMedia = (query) => (query === '(pointer: coarse)' ? Object.defineProperty(real(query), 'matches', { value: true }) : real(query))
  })

const studio = (page: Page) => page.getByRole('dialog', { name: 'Share a card' })
const fullScreen = (page: Page) => page.getByRole('dialog', { name: 'Your card' })
const sizeOf = (img: Locator) => img.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])
const middleOf = async (el: Locator) => {
  const b = (await el.boundingBox())!
  return [b.x + b.width / 2, b.y + b.height / 2] as const
}
/** A press in the middle of the studio's picture, on whatever is there: the picture or the box over it. */
const tapCard = async (page: Page) => page.mouse.click(...(await middleOf(studio(page).getByRole('img').first())))

/** What's wrong with the picture: cut off, out of shape, or something over it that a press and hold would land on. */
const pictureFaults = (img: Locator) =>
  img.evaluate((el: HTMLImageElement) => {
    const out = new Set<string>()
    const r = el.getBoundingClientRect()
    if (r.left < 0 || r.top < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight) out.add(`off the screen: ${JSON.stringify(r)}`)
    if (Math.abs(r.width / r.height / (el.naturalWidth / el.naturalHeight) - 1) > 0.01) out.add(`out of shape: ${r.width}×${r.height}`)
    for (let i = 0; i <= 24; i++) {
      for (let j = 0; j <= 24; j++) {
        const top = document.elementFromPoint(r.left + 1 + ((r.width - 2) * i) / 24, r.top + 1 + ((r.height - 2) * j) / 24)
        if (top !== el) out.add(`${top?.tagName}.${top?.className} over it`)
      }
    }
    return [...out]
  })

/** What a person selects around the picture: a double click on each text, then a press dragged from `from` to `to`. */
async function selectedText(page: Page, texts: Locator, from: Locator, to: Locator): Promise<string[]> {
  const read = () => page.evaluate(() => window.getSelection()!.toString().trim())
  const out: string[] = []
  for (const text of await texts.all()) {
    await page.mouse.dblclick(...(await middleOf(text)))
    out.push(await read())
  }
  await page.mouse.move(...(await middleOf(from)))
  await page.mouse.down()
  await page.mouse.move(...(await middleOf(to)), { steps: 8 })
  out.push(await read())
  await page.mouse.up()
  return out.filter(Boolean)
}

/** Everything about a card seen full screen that doesn't depend on which card it is. */
async function checkFullScreen(page: Page, img: Locator, note?: string) {
  const view = fullScreen(page)
  await expect(img).toBeVisible()
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))))
  expect(await pictureFaults(img)).toEqual([])
  for (const name of ['Save', 'Share', 'Close']) await expect(view.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
  if (note) await expect(view.getByText(note)).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'sideways scroll').toBeLessThanOrEqual(0)
  const title = view.getByRole('heading', { name: 'Your card' })
  expect(await selectedText(page, view.locator('h2, h2 + p, .scf-count'), title, view.getByRole('button', { name: 'Close' }))).toEqual([])
  const axe = await new AxeBuilder({ page }).include('.scf').analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
}

for (const theme of themes) {
  for (const { name, width, height, upright } of SCREENS) {
    test(`every card full screen on ${name}, ${theme}`, async ({ page }, testInfo) => {
      test.skip(!testInfo.project.name.endsWith('-laptop'), 'sets its own size, so once per engine')
      test.slow() // nine cards drawn and nine axe runs
      await page.setViewportSize({ width, height })
      await touchScreen(page)
      await scoredBoard(page, theme, many(70))
      const view = fullScreen(page)
      const img = view.getByRole('img').first()

      const see = async (what: string, size: number[]) => {
        // Tapped while the change is still being drawn: what opens is the card picked.
        await tapCard(page)
        await expect(view, what).toBeVisible({ timeout: 20_000 })
        await expect.poll(() => sizeOf(img), { message: what }).toEqual(size)
        await test.step(what, () => checkFullScreen(page, img, 'Press and hold to save it to Photos.'))
        const [full, small] = [(await img.boundingBox())!.width, (await studio(page).getByRole('img').first().boundingBox())!.width]
        if (upright && size === STORY) expect(full / small, `${what}: ${full} px, ${small} in the studio`).toBeGreaterThanOrEqual(2)
        else if (upright) expect(full, what).toBeGreaterThanOrEqual(width - 24)
        else expect(full, `${what}: ${small} in the studio`).toBeGreaterThan(small * 1.05)
        await page.screenshot({ path: testInfo.outputPath(`full-${what.replace(/\W+/g, '-')}-${theme}.png`) })
        await page.keyboard.press('Escape')
        await expect(view).toHaveCount(0)
      }

      await page.getByRole('button', { name: /^Share card for / }).first().click()
      await previewReady(page)
      const title = studio(page).getByRole('heading', { name: 'Share a card' })
      expect(await selectedText(page, title, title, studio(page).getByRole('tab', { name: 'Show' })), 'around the studio’s preview').toEqual([])
      for (const look of ['Big score', 'Tiles', 'Strip'] as const) {
        await openTab(page, 'Layout')
        await studio(page).getByRole('radio', { name: 'Story' }).check()
        await studio(page).getByRole('radio', { name: look }).check()
        await see(`${look}, story`, STORY)
        await studio(page).getByRole('radio', { name: 'Post' }).check()
        await see(`${look}, post`, POST)
      }
      await studio(page).getByRole('radio', { name: 'Sticker' }).check()
      await see('Sticker', [1000, 820])
      await studio(page).getByRole('button', { name: 'Close', exact: true }).click()

      await page.getByRole('button', { name: 'Share standings' }).click()
      await expect(studio(page).getByRole('img').first()).toBeVisible({ timeout: 20_000 })
      await see('70 players, story', STORY)
      await studio(page).getByRole('radio', { name: 'Post' }).check()
      await see('70 players, post', POST)
    })
  }

  test(`in and out of full screen, ${theme}`, async ({ page }, testInfo) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }))
    await scoredBoard(page, theme)
    const requests = otherRequests(page)
    const view = fullScreen(page)
    await page.getByRole('button', { name: /^Share card for / }).first().click()
    await previewReady(page)
    await openTab(page, 'Layout')
    await studio(page).getByRole('radio', { name: 'Tiles' }).check()
    const box = studio(page).getByRole('button', { name: 'Move the card' })
    await expect(box).toBeVisible({ timeout: 20_000 })

    // A drag moves the box and opens nothing, its click included; a press that slips 5 px opens the card and moves nothing.
    const before = (await box.boundingBox())!
    const [x, y] = await middleOf(box)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - 30, { steps: 5 })
    await page.mouse.up()
    await expect.poll(async () => (await box.boundingBox())!.y).toBeLessThan(before.y - 15)
    await expect(view).toHaveCount(0)
    const moved = (await box.boundingBox())!
    await page.mouse.move(x, y - 30)
    await page.mouse.down()
    await page.mouse.move(x + 4, y - 27, { steps: 3 })
    await page.mouse.up()
    await expect(view).toBeVisible({ timeout: 20_000 })
    expect(await box.boundingBox()).toEqual(moved)
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))))
    await checkPage(page, testInfo, { name: `stack-card-full-${theme}`, cards: '.scf > .sb-sheet-head, .scf-picture, .scf .sc-actions' })
    await expect(view.getByText(/Press and hold/), 'not on a computer').toHaveCount(0)

    await page.keyboard.press('Escape')
    await expect(view).toHaveCount(0)
    await expect(box).toBeFocused()

    // By keyboard, from the corner button: Tab stays inside, and Close gives the focus back.
    await page.keyboard.press('Tab')
    const corner = studio(page).getByRole('button', { name: 'See the card full screen' })
    await expect(corner).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(view).toBeVisible()
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab')
      expect(await view.evaluate((el) => el.contains(document.activeElement)), `Tab ${i + 1}`).toBe(true)
    }
    for (const button of ['Save', 'Share']) {
      const download = page.waitForEvent('download')
      await view.getByRole('button', { name: button, exact: true }).click()
      expect((await download).suggestedFilename()).toMatch(/^paddleline-.+\.png$/)
    }
    await view.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(view).toHaveCount(0)
    await expect(corner).toBeFocused()
    await expect(studio(page)).toBeVisible()
    expect(requests).toEqual([])
  })
}

test('standings on several images open at the one tapped, and go from one to the next', async ({ page }) => {
  test.slow() // four images at a time
  await scoredBoard(page, 'light', many(150))
  await page.getByRole('button', { name: 'Share standings' }).click()
  const small = studio(page).getByRole('img')
  await expect(small.first()).toBeVisible({ timeout: 20_000 })
  const of = await small.count()
  expect(of).toBeGreaterThan(2)
  const view = fullScreen(page)
  const image = (n: number) => view.getByRole('img', { name: `Image ${n} of ${of}` })
  /** That image is the one on screen, whole, and the count says so. */
  const at = async (n: number) => {
    await expect(view.getByText(`${n} of ${of}`, { exact: true })).toBeVisible()
    await expect.poll(() => pictureFaults(image(n)), { message: `image ${n}` }).toEqual([])
    for (let other = 1; other <= of; other++) if (other !== n) await expect(image(other)).not.toBeInViewport()
  }

  await small.nth(1).click()
  await at(2)
  const row = view.getByRole('group', { name: `The ${of} images, side by side` })
  await row.focus()
  await page.keyboard.press('ArrowRight')
  await at(3)
  // Turning the device keeps the image.
  const { width, height } = page.viewportSize()!
  await page.setViewportSize({ width: height, height: width })
  await at(3)
  await page.setViewportSize({ width, height })
  await at(3)
  await row.focus()
  await page.keyboard.press('ArrowLeft')
  await at(2)
  await page.keyboard.press('Escape')

  // The corner button opens an image that's in view in the studio.
  await studio(page).locator('.sc-pages').evaluate((el) => (el.scrollLeft = el.scrollWidth))
  await expect(small.last()).toBeInViewport({ ratio: 0.9 })
  const shown = await small.evaluateAll((els) => {
    const r = els[0].parentElement!.getBoundingClientRect()
    return els.findIndex((el) => el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2 >= r.left)
  })
  expect(shown).toBeGreaterThan(0)
  await studio(page).getByRole('button', { name: 'See the card full screen' }).click()
  await at(shown + 1)
})

// The worst case of the notes (T13.1): Messenger's own browser, where the studio's note leaves its picture the least room.
test.describe('inside Messenger', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/437.0.0.33.116;FBDV/iPhone14,2;FBMD/iPhone;FBSN/iOS;FBSV/17.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]',
  })
  for (const theme of themes) {
    for (const { name, width, height, upright } of SCREENS) {
      test(`the note and the card on ${name}, ${theme}`, async ({ page }, testInfo) => {
        test.skip(!testInfo.project.name.endsWith('-laptop'), 'sets its own size, so once per engine')
        await page.setViewportSize({ width, height })
        await touchScreen(page)
        await scoredBoard(page, theme)
        await page.getByRole('button', { name: /^Share card for / }).first().click()
        await previewReady(page)
        await expect(studio(page).getByText(/Tap the card, then press and hold it/)).toBeVisible()
        await tapCard(page)
        const img = fullScreen(page).getByRole('img')
        await checkFullScreen(page, img, 'This app’s browser can’t save or share images. Press and hold the card to save it, or open this page in Safari or Chrome (••• → Open in browser).')
        const [full, small] = [(await img.boundingBox())!.width, (await studio(page).getByRole('img').boundingBox())!.width]
        expect(full / small).toBeGreaterThanOrEqual(upright ? 2 : 1.05)
        await page.screenshot({ path: testInfo.outputPath(`full-in-app-${theme}.png`) })
      })
    }
  }
})
