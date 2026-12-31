// The player card's layout (T8.7b, T8.7c; replaced by T10.7a, TASKS.md Milestone 10, the user's calls, 2026-12-23):
// "Three layouts for the player card: Big score (W–L across the card, the default, fixed in place), Tiles (today's
// Default) and Strip (a band for photos). Tiles and Strip can be dragged and resized." The Compact and List looks are
// gone, so their tests went with them. The card background's opacity went too and came back with T12.1 (the user's call,
// 2026-12-30): its tests are in layout.t121.test.ts.
//
// Contract (the plan's names, `./layout`): one layout for both sizes, `CardLayout { look, font, hidden, spots, opacity }`;
// `cardBox(layout, size)` = { x, y, w, h } in card pixels, null for Big score; `moveCard(layout, size, dx, dy)`,
// `resizeCard(layout, size, scale)`, `resetCard(layout, size)`, `setLook`, `setFont`, `showPart(layout, part, show)`
// return a new layout and never mutate; one with no effect gives back the same layout. The W–L, the logo and the link
// aren't parts: they always show. What `spots` holds is up to the code; the tests read positions with `cardBox`.
//
// T10.7b (the card studio) adds a fourth layout, `sticker` (parts name, results, winRate; it can't be moved), and keeps
// the box where the person left it: "It is fitted onto the card only when it's shown (`cardBox`), moved, resized or
// drawn, for the parts showing then."
import { describe, expect, it } from 'vitest'
import { CARD_SIZES, type CardSize } from './cardData'
import { CARD_FONT_IDS } from './cardFonts'
import {
  CARD_LOOKS,
  CARD_PARTS,
  LOOK_PARTS,
  MAX_SCALE,
  MIN_SCALE,
  cardBox,
  defaultLayout,
  moveCard,
  partShown,
  resetCard,
  resizeCard,
  setFont,
  setLook,
  showPart,
  type CardLayout,
  type CardLook,
  type CardPartId,
} from './layout'

const SIZES: CardSize[] = ['story', 'post']
const MOVABLE = ['tiles', 'strip'] as const
const CASES = MOVABLE.flatMap((look) => SIZES.map((size) => [look, size] as const))
const WITH_TITLE = { hasTitle: true }

const picked = (look: CardLook) => setLook(defaultLayout(), look)
const box = (l: CardLayout, size: CardSize) => {
  const b = cardBox(l, size)
  expect(b, `${l.look} has a box`).not.toBeNull()
  return b!
}
function expectOnCard(l: CardLayout, size: CardSize, what: string) {
  const b = box(l, size)
  const { width, height } = CARD_SIZES[size]
  expect(b.x, `${what}: left`).toBeGreaterThanOrEqual(-0.5)
  expect(b.y, `${what}: top`).toBeGreaterThanOrEqual(-0.5)
  expect(b.x + b.w, `${what}: right`).toBeLessThanOrEqual(width + 0.5)
  expect(b.y + b.h, `${what}: bottom`).toBeLessThanOrEqual(height + 0.5)
}
const copyOf = (l: CardLayout) => JSON.parse(JSON.stringify(l)) as CardLayout

describe('the card’s layouts and parts (T10.7a)', () => {
  it('has Big score, Tiles, Strip and Sticker (T10.7b); Compact and List are gone', () => {
    expect([...CARD_LOOKS]).toEqual(['big', 'tiles', 'strip', 'sticker'])
  })

  it('starts as Big score in Stadium with everything shown', () => {
    expect(defaultLayout()).toMatchObject({ look: 'big', font: 'stadium', hidden: [] })
  })

  it('gives a fresh default each time', () => {
    const a = defaultLayout()
    a.hidden.push('name')
    expect(defaultLayout().hidden).toEqual([])
  })

  it('has seven parts; the W–L, the logo, the link and the place aren’t among them', () => {
    expect([...CARD_PARTS]).toEqual(['name', 'results', 'winRate', 'streak', 'diff', 'title', 'date'])
  })

  it('Big score and Tiles have every part, Strip the name, the last games and the title', () => {
    expect([...LOOK_PARTS.big].sort()).toEqual([...CARD_PARTS].sort())
    expect([...LOOK_PARTS.tiles].sort()).toEqual([...CARD_PARTS].sort())
    expect([...LOOK_PARTS.strip].sort()).toEqual(['name', 'results', 'title'])
  })

  it('Sticker has the name, the last games and the win rate (T10.7b)', () => {
    expect([...LOOK_PARTS.sticker].sort()).toEqual(['name', 'results', 'winRate'])
  })

  it('has the card background’s opacity again, solid to start with (T12.1)', async () => {
    expect(defaultLayout()).toHaveProperty('opacity', 100)
    expect(await import('./layout')).toHaveProperty('setOpacity')
  })
})

describe('partShown and showPart (T10.7a)', () => {
  it('shows a layout’s own parts, and never one that isn’t on that layout', () => {
    for (const look of CARD_LOOKS) {
      for (const part of CARD_PARTS) {
        const own = (LOOK_PARTS[look] as readonly CardPartId[]).includes(part)
        expect(partShown(picked(look), part, WITH_TITLE), `${look} ${part}`).toBe(own)
      }
    }
  })

  it('has no title for a session without one', () => {
    for (const look of CARD_LOOKS) expect(partShown(picked(look), 'title', { hasTitle: false }), look).toBe(false)
  })

  it('hides each part on its own and brings it back', () => {
    for (const part of CARD_PARTS) {
      const hidden = showPart(defaultLayout(), part, false)
      expect(hidden.hidden).toEqual([part])
      for (const other of CARD_PARTS) expect(partShown(hidden, other, WITH_TITLE), `${part} hidden: ${other}`).toBe(other !== part)
      expect(showPart(hidden, part, true).hidden).toEqual([])
    }
  })

  it('a part hidden on one layout stays hidden on the next', () => {
    expect(partShown(setLook(showPart(defaultLayout(), 'name', false), 'strip'), 'name', WITH_TITLE)).toBe(false)
  })
})

describe('setLook and setFont (T10.7a)', () => {
  it('changes only the layout or only the font', () => {
    const start = showPart(defaultLayout(), 'date', false)
    expect(setLook(start, 'strip')).toEqual({ ...start, look: 'strip' })
    for (const font of CARD_FONT_IDS) expect(setFont(start, font)).toEqual({ ...start, font })
  })

  it('a card comes back where it stood after trying another layout', () => {
    const moved = moveCard(resizeCard(picked('tiles'), 'story', 0.7), 'story', 30, 50)
    const back = setLook(setLook(setLook(moved, 'big'), 'strip'), 'tiles')
    expect(cardBox(back, 'story')).toEqual(cardBox(moved, 'story'))
  })
})

describe('cardBox: where the card stands (T10.7a)', () => {
  it('is null for Big score, which is fixed in place', () => {
    for (const size of SIZES) expect(cardBox(defaultLayout(), size)).toBeNull()
  })

  it('is null for a Sticker, which is moved in Instagram, not here (T10.7b)', () => {
    const sticker = picked('sticker')
    expect(sticker.look).toBe('sticker')
    for (const size of SIZES) {
      expect(cardBox(sticker, size)).toBeNull()
      expect(moveCard(sticker, size, 40, 40)).toBe(sticker)
      expect(resizeCard(sticker, size, 0.6)).toBe(sticker)
      expect(resetCard(sticker, size)).toBe(sticker)
    }
  })

  it.each(CASES)('%s starts on the %s card, whole', (look, size) => {
    expectOnCard(picked(look), size, `${look} ${size}`)
    expect(box(picked(look), size).w).toBeGreaterThan(0)
    expect(box(picked(look), size).h).toBeGreaterThan(0)
  })
})

describe('moveCard (T10.7a)', () => {
  it.each(CASES)('moves %s on a %s by dx, dy', (look, size) => {
    const small = resizeCard(picked(look), size, MIN_SCALE)
    const from = box(small, size)
    // Towards the middle, where there is room.
    const dx = from.x > 100 ? -40 : 40
    const dy = from.y > 100 ? -60 : 60
    const to = box(moveCard(small, size, dx, dy), size)
    expect(to.x).toBeCloseTo(from.x + dx, 3)
    expect(to.y).toBeCloseTo(from.y + dy, 3)
    expect([to.w, to.h]).toEqual([from.w, from.h])
  })

  it.each(CASES)('keeps %s on the %s card however far it is dragged', (look, size) => {
    for (const scale of [MIN_SCALE, 1]) {
      const l = resizeCard(picked(look), size, scale)
      for (const [dx, dy] of [
        [-5000, -5000],
        [5000, -5000],
        [-5000, 5000],
        [5000, 5000],
      ]) {
        expectOnCard(moveCard(l, size, dx, dy), size, `${look} at ${scale} by ${dx},${dy}`)
      }
    }
  })

  it('keeps a place for each size and each layout', () => {
    const start = resizeCard(resizeCard(picked('tiles'), 'story', MIN_SCALE), 'post', MIN_SCALE)
    const moved = moveCard(start, 'story', 0, 5000)
    expect(cardBox(moved, 'story')).not.toEqual(cardBox(start, 'story'))
    expect(cardBox(moved, 'post')).toEqual(cardBox(start, 'post'))
    expect(cardBox(setLook(moved, 'strip'), 'story')).toEqual(cardBox(picked('strip'), 'story'))
  })
})

describe('resizeCard (T10.7a)', () => {
  it('goes from half size to 1.15 on Tiles and to full size on Strip', () => {
    expect(MIN_SCALE).toBe(0.5)
    expect(MAX_SCALE).toMatchObject({ tiles: 1.15, strip: 1 })
  })

  it.each(CASES)('sets the size of %s on a %s, both ways the same', (look, size) => {
    const full = box(picked(look), size)
    const small = box(resizeCard(picked(look), size, 0.8), size)
    expect(small.w / full.w).toBeCloseTo(0.8, 2)
    expect(small.h / full.h).toBeCloseTo(0.8, 2)
  })

  it.each(CASES)('stops %s on a %s at its smallest and its largest', (look, size) => {
    const full = box(picked(look), size)
    expect(box(resizeCard(picked(look), size, 0.1), size).w / full.w).toBeCloseTo(MIN_SCALE, 2)
    const large = resizeCard(picked(look), size, 9)
    expect(box(large, size).w / full.w).toBeLessThanOrEqual(MAX_SCALE[look] + 0.001)
    expect(box(large, size).w).toBeGreaterThanOrEqual(full.w)
    expectOnCard(large, size, 'the largest')
  })

  it.each(CASES)('pulls %s back onto the %s card when it grows in a corner', (look, size) => {
    const corner = moveCard(resizeCard(picked(look), size, MIN_SCALE), size, 5000, 5000)
    expectOnCard(resizeCard(corner, size, MAX_SCALE[look]), size, 'grown in the corner')
  })

  it('ignores a size that isn’t a number', () => {
    const l = picked('tiles')
    expect(cardBox(resizeCard(l, 'story', Number.NaN), 'story')).toEqual(cardBox(l, 'story'))
  })
})

describe('resetCard (T10.7a)', () => {
  it.each(CASES)('puts %s back where it starts on a %s, and nothing else', (look, size) => {
    const other: CardSize = size === 'story' ? 'post' : 'story'
    let l = showPart(setFont(picked(look), 'marker'), 'title', false)
    for (const s of SIZES) l = moveCard(resizeCard(l, s, 0.6), s, 30, 40)
    const back = resetCard(l, size)
    expect(cardBox(back, size)).toEqual(cardBox(picked(look), size))
    expect(cardBox(back, other), 'the other size stays').toEqual(cardBox(l, other))
    expect(back).toMatchObject({ look, font: 'marker', hidden: ['title'] })
  })
})

// T10.7a's review, settled in T10.7b's Plan: "leaving a part out and bringing it back doesn't move the box".
describe.each(SIZES)('the box stays where it was left, whatever shows (T10.7b), %s', (size) => {
  const { height } = CARD_SIZES[size]
  const expectBox = (l: CardLayout, at: { x: number; y: number; w: number; h: number }, what: string) => {
    const b = box(l, size)
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(b[k], `${what}: ${k}`).toBeCloseTo(at[k], 3)
  }
  /** Without the name the panel is shorter; left on the bottom edge like that. */
  const atEdge = moveCard(showPart(picked('tiles'), 'name', false), size, 0, 5000)
  const taller = showPart(atEdge, 'name', true)

  it('a part brought back shows the box whole, and leaving it out again puts it back on the edge', () => {
    const left = box(atEdge, size)
    expect(left.y + left.h).toBeCloseTo(height, 3)
    expectOnCard(taller, size, 'with the name')
    expect(box(taller, size).h).toBeGreaterThan(left.h + 100)
    expectBox(showPart(taller, 'name', false), left, 'without it again')
  })

  it('a part left out and brought back leaves the box where it was, in any order', () => {
    const start = moveCard(resizeCard(picked('tiles'), size, 0.7), size, 30, 5000)
    let l = start
    for (const p of ['streak', 'name', 'winRate', 'results'] as const) l = showPart(l, p, false)
    for (const p of ['winRate', 'results', 'streak', 'name'] as const) l = showPart(l, p, true)
    expectBox(l, box(start, size), 'all back')
  })

  it('moves and resizes from where it is shown', () => {
    const shown = box(taller, size)
    expectBox(moveCard(taller, size, 0, -10), { ...shown, y: shown.y - 10 }, 'one step up')
    expectBox(moveCard(taller, size, 0, 10), shown, 'no further down')
    expectBox(resizeCard(taller, size, 0.5), { ...shown, w: shown.w / 2, h: shown.h / 2 }, 'half size')
  })

  it('moving it on one size leaves the other size’s place alone', () => {
    const other: CardSize = size === 'story' ? 'post' : 'story'
    const both = moveCard(atEdge, other, 0, 5000)
    const moved = moveCard(showPart(both, 'name', true), size, 0, -30)
    const back = box(showPart(moved, 'name', false), other)
    expect(back.y + back.h).toBeCloseTo(CARD_SIZES[other].height, 3)
  })
})

describe('a layout is never changed in place (T10.7a)', () => {
  it('every change leaves the one it was given as it was', () => {
    const start = showPart(resizeCard(picked('tiles'), 'story', 0.7), 'date', false)
    const before = copyOf(start)
    moveCard(start, 'story', 10, 10)
    resizeCard(start, 'story', 0.9)
    resetCard(start, 'story')
    setLook(start, 'strip')
    setFont(start, 'wide')
    showPart(start, 'name', false)
    showPart(start, 'date', true)
    expect(start).toEqual(before)
  })

  it('a change with no effect gives back the same layout', () => {
    const big = defaultLayout()
    expect(moveCard(big, 'story', 50, 50)).toBe(big)
    expect(resizeCard(big, 'post', 0.6)).toBe(big)
    expect(resetCard(big, 'story')).toBe(big)
    expect(setLook(big, 'grid' as CardLook)).toBe(big)
    expect(setLook(big, 'compact' as CardLook)).toBe(big)
    expect(setFont(big, 'comic' as 'wide')).toBe(big)
    expect(showPart(big, 'record' as CardPartId, false)).toBe(big)
    expect(showPart(big, 'name', true)).toBe(big)
  })
})
