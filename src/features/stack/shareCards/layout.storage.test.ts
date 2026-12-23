// The player card's layout, saved on the device (T8.7b; one layout for both sizes since T10.7a, TASKS.md Milestone 10).
// Acceptance: "old saved layouts". Do: "A saved layout with an old look opens as Big score." Plan: "`default` was
// today's Tiles, so it opens as Tiles where it stood; `compact` and `list` open as Big score; its removed parts stay
// hidden (a removed W–L comes back); nonsense gives the default."
//
// Contract (`./layout`): `CARD_LAYOUT_KEY` (unchanged); `loadCardLayout()` never throws; `saveCardLayout(layout)`
// returns false when storage fails. The old saves below are written out as the T8.7b and T8.7c code wrote them:
// `{ story?, post? }`, each { items: { player: { x, y, scale } }, removedParts, opacity, look }.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CARD_SIZES, type CardSize } from './cardData'
import { CARD_LAYOUT_KEY, cardBox, defaultLayout, loadCardLayout, moveCard, resizeCard, saveCardLayout, setFont, setLook, showPart } from './layout'

// Node 25's own (file-less) `localStorage` global shadows jsdom's in this test environment and has no methods,
// so each test gets a fresh in-memory Storage on both `globalThis` and `window`. Spies go on the instance.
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
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const SIZES: CardSize[] = ['story', 'post']
const store = (data: unknown) => localStorage.setItem(CARD_LAYOUT_KEY, typeof data === 'string' ? data : JSON.stringify(data))

/** A layout unlike the default in every way. */
const arranged = () => {
  let l = showPart(showPart(setFont(setLook(defaultLayout(), 'tiles'), 'speed'), 'date', false), 'streak', false)
  l = moveCard(resizeCard(l, 'story', 0.8), 'story', 20, 40)
  return moveCard(resizeCard(l, 'post', 0.6), 'post', 10, 30)
}

/** A layout as saved before T10.7a. */
const old = (look: string, over: { x?: number; y?: number; scale?: number; removedParts?: string[]; items?: object } = {}) => ({
  items: { player: { x: over.x ?? 80, y: over.y ?? 528, scale: over.scale ?? 1 }, ...over.items },
  removedParts: over.removedParts ?? [],
  opacity: 60,
  look,
})

describe('saving the card’s layout (T10.7a: one for both sizes)', () => {
  it('keeps the key older layouts were saved under', () => {
    expect(CARD_LAYOUT_KEY).toBe('plotline.paddle-stack.card-layout')
  })

  it('gives the default when nothing is saved', () => {
    expect(loadCardLayout()).toEqual(defaultLayout())
  })

  it('brings back the layout, the font, the hidden parts and where the card stands on each size', () => {
    const l = arranged()
    expect(saveCardLayout(l)).toBe(true)
    const back = loadCardLayout()
    expect(back).toEqual(l)
    expect(back).toMatchObject({ look: 'tiles', font: 'speed', hidden: ['date', 'streak'] })
    for (const size of SIZES) expect(cardBox(back, size), size).toEqual(cardBox(l, size))
  })

  it('works for the visit when storage fails: loading gives the default, saving says so, neither throws', () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(localStorage, method).mockImplementation(() => {
        throw new DOMException('denied', 'SecurityError')
      })
    }
    expect(loadCardLayout()).toEqual(defaultLayout())
    expect(saveCardLayout(arranged())).toBe(false)
  })
})

describe('a saved place is kept as it was left (T10.7b)', () => {
  it('a Sticker comes back as a Sticker, and Tiles still stands where it stood', () => {
    const l = setLook(arranged(), 'sticker')
    expect(saveCardLayout(l)).toBe(true)
    expect(loadCardLayout()).toEqual(l)
    for (const size of SIZES) expect(cardBox(setLook(loadCardLayout(), 'tiles'), size), size).toEqual(cardBox(arranged(), size))
  })

  // The dialog hides a Winner only card's +/− without saving it, so the saved layout is a taller card than the one left
  // at the bottom. T10.7a: "reopens a little higher, as the saved place has to fit the card with its +/− too".
  it.each(SIZES)('a Winner only card left at the bottom edge of a %s reopens there', (size) => {
    const height = CARD_SIZES[size].height
    const hidden = showPart(setLook(defaultLayout(), 'tiles'), 'winRate', false)
    const left = moveCard(showPart(hidden, 'diff', false), size, 0, 5000)
    saveCardLayout({ ...left, hidden: hidden.hidden })
    const points = cardBox(loadCardLayout(), size)!
    expect(points.y + points.h, 'with the +/−: on the card').toBeLessThanOrEqual(height + 0.5)
    const winner = cardBox(showPart(loadCardLayout(), 'diff', false), size)!
    expect(points.h, 'taller with the +/−').toBeGreaterThan(winner.h + 100)
    expect(winner.y + winner.h, 'without it: on the edge').toBeCloseTo(height, 3)
    expect(winner).toEqual(cardBox(left, size))
  })
})

describe('a layout saved before T10.7a', () => {
  it('Default was today’s Tiles: it opens as Tiles where it stood, on each size, at its size', () => {
    store({ story: old('default', { x: 80, y: 600, scale: 0.9 }), post: old('default', { x: 120, y: 300, scale: 0.7 }) })
    const l = loadCardLayout()
    expect(l).toMatchObject({ look: 'tiles', font: 'stadium', hidden: [] })
    const start = setLook(defaultLayout(), 'tiles')
    for (const [size, x, y, scale] of [
      ['story', 80, 600, 0.9],
      ['post', 120, 300, 0.7],
    ] as const) {
      const box = cardBox(l, size)!
      expect(box.x, size).toBeCloseTo(x, 0)
      expect(box.y, size).toBeCloseTo(y, 0)
      expect(box.w / cardBox(start, size)!.w, size).toBeCloseTo(scale, 2)
    }
  })

  it('a Default saved for a post only opens as Tiles too, and the story’s card starts where it starts', () => {
    store({ post: old('default', { x: 120, y: 300, scale: 0.7 }) })
    const l = loadCardLayout()
    expect(l.look).toBe('tiles')
    expect(cardBox(l, 'post')!.y).toBeCloseTo(300, 0)
    expect(cardBox(l, 'story')).toEqual(cardBox(setLook(defaultLayout(), 'tiles'), 'story'))
  })

  it.each(['compact', 'list'])('%s, which is gone, opens as Big score', (look) => {
    store({ story: old(look, { removedParts: ['winRate'] }) })
    expect(loadCardLayout()).toMatchObject({ look: 'big', font: 'stadium', hidden: ['winRate'] })
  })

  it('its removed parts stay hidden, but the W–L comes back (it always shows)', () => {
    store({ story: old('default', { removedParts: ['record', 'streak', 'title'] }) })
    expect([...loadCardLayout().hidden].sort()).toEqual(['streak', 'title'])
  })

  it('one from before T8.7c too: the place is dropped, a removed title or date is a hidden part', () => {
    store({
      story: old('default', {
        y: 600,
        removedParts: ['place', 'diff'],
        items: { title: { x: 80, y: 230, scale: 1, removed: true }, date: { x: 80, y: 300, scale: 1, removed: false } },
      }),
    })
    const l = loadCardLayout()
    expect(l.look).toBe('tiles')
    expect([...l.hidden].sort()).toEqual(['diff', 'title'])
  })

  it('once saved again it loads as it was', () => {
    store({ story: old('default', { y: 600, scale: 0.9, removedParts: ['streak'] }) })
    const l = loadCardLayout()
    expect(saveCardLayout(l)).toBe(true)
    expect(loadCardLayout()).toEqual(l)
  })
})

describe('nonsense gives the default (T10.7a)', () => {
  const fresh = defaultLayout()
  const bad: [string, unknown][] = [
    ['unparsable JSON', '{not json'],
    ['an empty string', '""'],
    ['a number', 42],
    ['null', 'null'],
    ['an array', []],
    ['an empty object', {}],
    ['an unknown layout', { ...fresh, look: 'grid' }],
    ['an unknown font', { ...fresh, font: 'comic' }],
    ['hidden parts that aren’t a list', { ...fresh, hidden: 'name' }],
    ['a hidden part it doesn’t know', { ...fresh, hidden: ['shoes'] }],
    ['no places', { ...fresh, spots: null }],
    ['an old size that is a string', { story: 'layout' }],
    ['an old layout without its card', { story: { ...old('default'), items: {} } }],
    ['an old look nobody made', { story: old('grid') }],
    ['an old card whose x is a word', { story: { ...old('default'), items: { player: { x: 'left', y: 300, scale: 1 } } } }],
  ]
  it.each(bad)('%s', (_, data) => {
    store(data)
    expect(loadCardLayout()).toEqual(defaultLayout())
  })

  it('a card saved off the card or at a mad size comes back onto it', () => {
    // Every number in the saved places replaced, whatever `spots` looks like.
    const spoil = (v: unknown, n: number): unknown =>
      typeof v === 'number' ? n : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, n)])) : v
    for (const n of [99999, -99999, 0]) {
      const l = arranged()
      store({ ...l, spots: spoil(l.spots, n) })
      const back = loadCardLayout()
      for (const size of SIZES) {
        const box = cardBox(setLook(back, 'tiles'), size)!
        expect(box.w, `${n} ${size}`).toBeGreaterThan(0)
        expect(box.x, `${n} ${size}`).toBeGreaterThanOrEqual(-0.5)
        expect(box.y, `${n} ${size}`).toBeGreaterThanOrEqual(-0.5)
        expect(box.x + box.w, `${n} ${size}`).toBeLessThanOrEqual(CARD_SIZES[size].width + 0.5)
        expect(box.y + box.h, `${n} ${size}`).toBeLessThanOrEqual(CARD_SIZES[size].height + 0.5)
      }
    }
  })
})
