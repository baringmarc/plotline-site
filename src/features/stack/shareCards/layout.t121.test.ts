// T12.1 Card opacity is back: the setting and how it's saved (TASKS.md Milestone 12, the user's calls, 2026-12-30). "a
// slider Card background, 0–100% in steps of 5 … for Tiles, Strip and Sticker. Big score has none." My choices there:
// "it starts at 100% …; one value for the three layouts, kept with the saved layout on the device; a layout saved before
// this task, the ones from before T10.7a with their old `opacity` too, opens solid; Reset layout doesn't change it".
// Acceptance: "saved and read back; bad or missing values and old saves open solid".
//
// Contract (the plan's names, `./layout`): `CardLayout.opacity`, a whole percent 0–100, saved at the top level of the
// object under `CARD_LAYOUT_KEY`; `OPACITY_STEP`; `setOpacity(layout, percent)`, which keeps it within 0–100 and to the
// nearest step, whatever the layout picked, and gives back the same object when nothing changes or the percent isn't a
// finite number; `hasPanel(look)`: whether the layout has a panel to fade.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CARD_SIZES, type CardSize } from './cardData'
import {
  CARD_LAYOUT_KEY,
  CARD_LOOKS,
  OPACITY_STEP,
  cardBox,
  defaultLayout,
  fitLayout,
  hasPanel,
  loadCardLayout,
  moveCard,
  resetCard,
  resizeCard,
  saveCardLayout,
  setFont,
  setLook,
  setOpacity,
  showPart,
  type CardLayout,
} from './layout'

// Node 25's own (file-less) `localStorage` global shadows jsdom's in this test environment and has no methods,
// so each test gets a fresh in-memory Storage on both `globalThis` and `window`.
class MemoryStorage {
  #items = new Map<string, string>()
  getItem(k: string) {
    return this.#items.has(k) ? this.#items.get(k)! : null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
}

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const SIZES: CardSize[] = ['story', 'post']
const PANELS = ['tiles', 'strip', 'sticker'] as const
const store = (data: unknown) => localStorage.setItem(CARD_LAYOUT_KEY, typeof data === 'string' ? data : JSON.stringify(data))
const saved = () => JSON.parse(localStorage.getItem(CARD_LAYOUT_KEY)!) as Record<string, unknown>

/** A layout unlike the default in every way but the opacity. */
const arranged = (): CardLayout => {
  const l = showPart(setFont(setLook(defaultLayout(), 'tiles'), 'speed'), 'streak', false)
  return moveCard(resizeCard(l, 'story', 0.8), 'story', 20, 40)
}

describe('the card background’s opacity (T12.1)', () => {
  it('starts at 100%, solid, and goes in steps of 5', () => {
    expect(defaultLayout().opacity).toBe(100)
    expect(OPACITY_STEP).toBe(5)
  })

  it('is for Tiles, Strip and Sticker; Big score has no panel to fade', () => {
    expect(CARD_LOOKS.map((look) => [look, hasPanel(look)])).toEqual([
      ['big', false],
      ['tiles', true],
      ['strip', true],
      ['sticker', true],
    ])
  })

  it('takes every step from 0 to 100', () => {
    for (let percent = 0; percent <= 100; percent += 5) {
      expect(setOpacity(defaultLayout(), percent).opacity).toBe(percent)
      // From 0 too, so 100 isn't only the default left as it was.
      expect(setOpacity(setOpacity(defaultLayout(), 0), percent).opacity, 'from 0').toBe(percent)
    }
  })

  it('goes to the nearest step, and stays within 0–100', () => {
    for (const [percent, step] of [
      [52, 50],
      [53, 55],
      [49.9, 50],
      [2, 0],
      [3, 5],
      [97, 95],
      [-5, 0],
      [-400, 0],
      [101, 100],
      [5000, 100],
    ]) {
      expect(setOpacity(setOpacity(defaultLayout(), 30), percent).opacity, String(percent)).toBe(step)
    }
  })

  it('changes nothing else, and never the layout it was given', () => {
    const start = arranged()
    const before = JSON.parse(JSON.stringify(start)) as CardLayout
    expect(setOpacity(start, 40)).toEqual({ ...before, opacity: 40 })
    expect(start).toEqual(before)
  })

  it('gives back the same layout when nothing changes or the value isn’t a number', () => {
    const start = setOpacity(arranged(), 40)
    for (const percent of [40, 41, 38, Number.NaN, Infinity, -Infinity, undefined, null, '60']) {
      expect(setOpacity(start, percent as number), String(percent)).toBe(start)
    }
    const solid = defaultLayout()
    for (const percent of [100, 98, 250]) expect(setOpacity(solid, percent), String(percent)).toBe(solid)
  })

  it('is one value for the three layouts, whichever was picked when it was set', () => {
    for (const look of CARD_LOOKS) {
      const l = setOpacity(setLook(defaultLayout(), look), 35)
      for (const other of CARD_LOOKS) expect(setLook(l, other).opacity, `set on ${look}, then ${other}`).toBe(35)
    }
  })

  it('Reset layout doesn’t change it, nor does moving, sizing, a font, a part, or fitting it to the card', () => {
    for (const look of PANELS) {
      const l = setOpacity(setLook(arranged(), look), 0)
      const changed: Record<string, CardLayout> = {
        font: setFont(l, 'wide'),
        part: showPart(l, 'name', false),
        fit: fitLayout(l),
      }
      for (const size of SIZES) {
        changed[`reset ${size}`] = resetCard(l, size)
        changed[`move ${size}`] = moveCard(l, size, 30, -30)
        changed[`resize ${size}`] = resizeCard(l, size, 0.6)
      }
      for (const [what, next] of Object.entries(changed)) expect(next.opacity, `${look}: ${what}`).toBe(0)
    }
  })
})

describe('saving it with the layout (T12.1)', () => {
  it('is read back as it was, with the rest of the layout, on every layout', () => {
    for (const look of CARD_LOOKS) {
      for (const percent of [0, 5, 50, 95, 100]) {
        const l = setOpacity(setLook(arranged(), look), percent)
        expect(saveCardLayout(l)).toBe(true)
        expect(saved(), `${look} ${percent}: one value beside the layout`).toMatchObject({ look, opacity: percent })
        expect(loadCardLayout(), `${look} ${percent}`).toEqual(l)
        expect(loadCardLayout().opacity).toBe(percent)
      }
    }
  })

  // As T10.7b's code writes it, which is what is on people's phones today.
  it.each(CARD_LOOKS)('a %s layout saved before this task opens solid, and as it was left', (look) => {
    store({
      look,
      font: 'marker',
      hidden: ['streak'],
      spots: {
        story: { tiles: { x: 100, y: 700, scale: 0.8 }, strip: { x: 60, y: 900, scale: 0.7 } },
        post: { tiles: { x: 90, y: 300, scale: 0.6 }, strip: { x: 40, y: 500, scale: 0.9 } },
      },
    })
    const l = loadCardLayout()
    expect(l).toMatchObject({ look, font: 'marker', hidden: ['streak'], opacity: 100 })
    const tiles = cardBox(setLook(l, 'tiles'), 'story')!
    expect([tiles.x, tiles.y]).toEqual([100, 700])
    const strip = cardBox(setLook(l, 'strip'), 'post')!
    expect([strip.x, strip.y, strip.w]).toEqual([40, 500, CARD_SIZES.post.width * 0.9])
  })

  it.each([
    ['null', 'null'],
    ['a string', '"50"'],
    ['a word', '"solid"'],
    ['true', 'true'],
    ['a list', '[50]'],
    ['an object', '{"story":50}'],
    ['below 0', '-5'],
    ['over 100', '105'],
    ['a fraction over', '100.5'],
    ['too large to be a number', '1e999'],
  ])('a saved opacity that is %s opens solid, and the rest of the layout stays', (_, bad) => {
    const l = setOpacity(arranged(), 45)
    // Put in as text: JSON.stringify can't write 1e999.
    const { opacity, ...rest } = l
    expect(opacity).toBe(45)
    store(`${JSON.stringify(rest).slice(0, -1)},"opacity":${bad}}`)
    expect(saved(), 'the save is read at all').toHaveProperty('opacity')
    expect(loadCardLayout()).toEqual({ ...l, opacity: 100 })
  })

  it.each([
    ['default', 'tiles'],
    ['compact', 'big'],
    ['list', 'big'],
  ])('one from before T10.7a (%s) opens solid, whatever its old opacity was', (look, now) => {
    const old = (opacity: number) => ({ items: { player: { x: 80, y: 600, scale: 0.9 } }, removedParts: ['streak'], opacity, look })
    for (const saves of [{ story: old(35) }, { story: old(0), post: old(60) }, { post: old(10) }]) {
      store(saves)
      const l = loadCardLayout()
      expect(l).toMatchObject({ look: now, hidden: ['streak'], opacity: 100 })
      // Saved again, it's one of today's, and faded from then on only if someone moves the slider.
      saveCardLayout(l)
      expect(loadCardLayout()).toEqual(l)
      saveCardLayout(setOpacity(l, 20))
      expect(loadCardLayout()).toEqual({ ...l, opacity: 20 })
    }
  })

  it('nothing saved, or nonsense, opens solid', () => {
    expect(loadCardLayout().opacity).toBe(100)
    for (const data of ['{not json', '42', '[]', '{}', '{"opacity":30}', '{"look":"grid","opacity":30}']) {
      store(data)
      expect(loadCardLayout(), data).toEqual(defaultLayout())
      expect(loadCardLayout().opacity, data).toBe(100)
    }
  })
})
