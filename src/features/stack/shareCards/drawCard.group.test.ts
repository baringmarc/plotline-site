// T9.1 Every player on the share standings card: drawing the group card (TASKS.md Milestone 9; SPEC §6 2026-12-07).
// Do (the user's calls): "the group card always shows every player; "+N more" goes. Rows shrink as the list grows;
// past what one column holds (today 18 on a story, 11 on a post) the list splits into two columns, left column first,
// places in order … Only when two columns at the smallest size can't hold everyone does the list continue on a second
// image (third, …), each with the header and footer". Acceptance: "every player drawn exactly once, in place order, one
// or two columns as above, no "+N more" anywhere, … long names still cut with "…"".
//
// Contract (the plan's names): `drawGroupCard(data: GroupCardData, { size, background, darkness })` draws `data.rows`
// in `data.columns` columns (the left one filled first: ceil(rows / 2) rows in it), one row every `data.rowHeight`
// card pixels, both columns starting at the same height; with `pages > 1` it draws `share.pageOf(page, pages)` near
// the date; it never draws a "+N more" line. Rows sit between the date and the link. Names that don't fit their
// column end in "…" (no text runs into another).
//
// This fake canvas follows the context's transform (as in drawCard.layout.test.ts), so a column may be placed by its
// coordinates or by a translate; text is read in card pixels. Text boxes are estimated like the other drawing tests:
// half the font size per character wide, one font size tall (0.8 above the baseline, 0.2 below).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { BACKGROUNDS, type CardBackground } from './backgrounds'
import { CARD_SIZES, groupLayout, groupPageCapacity, MAX_CARD_NAME, type CardSize, type GroupCardData, type GroupCardRow } from './cardData'
import { drawGroupCard } from './drawCard'

const { share } = paddleStack

// ---------- a recording canvas that follows the transform ----------

type M = [number, number, number, number, number, number]
const ID: M = [1, 0, 0, 1, 0, 0]
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
]
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

interface Text {
  text: string
  /** The anchor point in card pixels. */
  x: number
  y: number
  /** Font size in card pixels. */
  px: number
  align: string
}

function fakeCanvas(): { texts: Text[] } {
  const realCreate = document.createElement.bind(document)
  const canvas = realCreate('canvas') as HTMLCanvasElement
  const texts: Text[] = []
  const state: Record<string | symbol, unknown> = {
    canvas,
    globalAlpha: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    lineWidth: 1,
  }
  let m: M = [...ID]
  const saved: { s: Record<string | symbol, unknown>; m: M }[] = []
  const KEEP = ['globalAlpha', 'fillStyle', 'strokeStyle', 'font', 'globalCompositeOperation', 'textAlign', 'textBaseline', 'lineWidth']
  const fontPx = () => Number.parseFloat(String(state.font).match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '40')
  const fns: Record<string, (...a: never[]) => unknown> = {
    save: () => saved.push({ s: Object.fromEntries(KEEP.map((k) => [k, state[k]])), m: [...m] as M }),
    restore: () => {
      const top = saved.pop()
      if (top) {
        Object.assign(state, top.s)
        m = top.m
      }
    },
    translate: (x: number, y: number) => (m = mul(m, [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => (m = mul(m, [x, 0, 0, y, 0, 0])),
    rotate: (r: number) => (m = mul(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0])),
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => (m = mul(m, [a, b, c, d, e, f])),
    setTransform: (...a: never[]) => {
      const args = a as unknown[]
      if (args.length === 0) m = [...ID]
      else if (typeof args[0] === 'object' && args[0] !== null) {
        const t = args[0] as { a?: number; b?: number; c?: number; d?: number; e?: number; f?: number }
        m = [t.a ?? 1, t.b ?? 0, t.c ?? 0, t.d ?? 1, t.e ?? 0, t.f ?? 0]
      } else m = (args as number[]).slice(0, 6) as M
    },
    resetTransform: () => (m = [...ID]),
    getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
    fillText: (t: string, x: number, y: number) => {
      const [dx, dy] = apply(m, x, y)
      const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
      texts.push({ text: String(t), x: dx, y: dy, px: fontPx() * k, align: String(state.textAlign) })
    },
    // Like a real canvas, the width grows with the font size (half the size per character).
    measureText: (t: string) => ({ width: String(t).length * fontPx() * 0.5, actualBoundingBoxAscent: 20, actualBoundingBoxDescent: 5 }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
    createConicGradient: () => ({ addColorStop: () => undefined }),
    createPattern: () => ({}),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    createImageData: () => ({ data: new Uint8ClampedArray(4) }),
    isPointInPath: () => false,
    isPointInStroke: () => false,
  }
  const ctx = new Proxy(state, {
    get(target, prop) {
      if (typeof prop === 'string' && prop in fns) return fns[prop]
      if (prop in target) return target[prop]
      if (typeof prop === 'symbol' || prop === 'then') return undefined
      return () => undefined
    },
    set(target, prop, value) {
      target[prop] = value
      return true
    },
  })
  Object.defineProperty(canvas, 'getContext', { value: vi.fn((kind: string) => (kind === '2d' ? ctx : null)) })
  Object.defineProperty(canvas, 'toBlob', { value: vi.fn((cb: BlobCallback) => setTimeout(() => cb(new Blob(['png'], { type: 'image/png' })), 0)) })
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, o?: ElementCreationOptions) =>
    tag.toLowerCase() === 'canvas' ? canvas : realCreate(tag, o)) as typeof document.createElement)
  return { texts }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// ---------- helpers ----------

const SIZES: CardSize[] = ['story', 'post']
const bg = (): CardBackground => ({ kind: 'builtin', id: BACKGROUNDS[0].id })

/** `n` rows, places 1..n; names "Player 1".. unless `name` says otherwise. */
function rows(n: number, name = (i: number) => `Player ${i}`): GroupCardRow[] {
  return Array.from({ length: n }, (_, k) => {
    const i = k + 1
    return { place: i, name: name(i), record: `${Math.max(0, 12 - i)}–${i % 13}`, diff: i < 6 ? `+${30 - i}` : `−${i}` }
  })
}

function page(r: GroupCardRow[], size: CardSize, over: Partial<GroupCardData> = {}): GroupCardData {
  return {
    title: 'Sunday Open Play',
    date: 'Sun, 6 Dec 2026',
    rows: r,
    ...groupLayout(r.length, size),
    page: 1,
    pages: 1,
    footer: share.footer,
    ...over,
  }
}

async function draw(data: GroupCardData, size: CardSize) {
  const fake = fakeCanvas()
  await drawGroupCard(data, { size, background: bg(), darkness: 50 })
  vi.mocked(document.createElement).mockRestore()
  return fake.texts
}

const textOf = (texts: Text[], t: string) => {
  const found = texts.filter((x) => x.text === t)
  expect(found, `"${t}" drawn once`).toHaveLength(1)
  return found[0]
}

/** The text's box in card pixels (see the header). */
function box(t: Text) {
  const w = t.text.length * t.px * 0.5
  const x0 = t.align === 'right' || t.align === 'end' ? t.x - w : t.align === 'center' ? t.x - w / 2 : t.x
  return { x0, x1: x0 + w, y0: t.y - t.px * 0.8, y1: t.y + t.px * 0.2 }
}

/** Pairs of drawn texts whose boxes overlap (the logo's "km" sits inside the logo tile and is left out). */
function overlaps(texts: Text[]): string[] {
  const list = texts.filter((t) => t.text !== 'km' && t.text.trim() !== '')
  const bad: string[] = []
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = box(list[i])
      const b = box(list[j])
      const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)
      const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
      if (ox > 0.5 && oy > 0.5) bad.push(`"${list[i].text}" × "${list[j].text}"`)
    }
  }
  return bad
}

/** The drawn name for each row, by matching the row's own text, or a cut of it ending in "…". */
function drawnNames(texts: Text[], r: GroupCardRow[]): Text[] {
  return r.map((row) => {
    const found = texts.filter((t) => t.text === row.name || (t.text.endsWith('…') && t.text.length > 1 && row.name.startsWith(t.text.slice(0, -1).trimEnd()) && t.text.slice(0, -1).trimEnd().length >= 4))
    expect(found, `${row.name} drawn exactly once`).toHaveLength(1)
    return found[0]
  })
}

/** Splits the drawn names into columns by their x (within 1 px). */
function columnsOf(names: Text[]): Text[][] {
  const xs: number[] = []
  for (const n of names) if (!xs.some((x) => Math.abs(x - n.x) < 1)) xs.push(n.x)
  xs.sort((a, b) => a - b)
  return xs.map((x) => names.filter((n) => Math.abs(n.x - x) < 1))
}

function expectSteps(col: Text[], step: number, label: string) {
  for (let i = 1; i < col.length; i++) expect(col[i].y - col[i - 1].y, `${label}: row ${i + 1}`).toBeCloseTo(step, 0)
}

// ---------- the layout ----------

describe('drawGroupCard (T9.1): every player drawn exactly once, in place order, in one or two columns', () => {
  const counts: Record<CardSize, number[]> = {
    story: [1, 11, 12, 18, 19, 24, 40, 64],
    post: [1, 11, 12, 18, 19, 24, 36],
  }

  for (const size of SIZES) {
    for (const n of counts[size]) {
      const { columns, rowHeight } = groupLayout(n, size)
      it(`${n} player${n === 1 ? '' : 's'} on a ${size}: ${columns} column${columns === 1 ? '' : 's'}, a row every ${Math.round(rowHeight)} px, places in order`, async () => {
        const r = rows(n)
        const data = page(r, size)
        const texts = await draw(data, size)
        const names = drawnNames(texts, r)
        for (const row of r) expect(texts.some((t) => t.text === String(row.place)), `place ${row.place}`).toBe(true)

        const cols = columnsOf(names)
        expect(cols, 'columns drawn').toHaveLength(columns)
        if (columns === 2) {
          const left = Math.ceil(n / 2)
          // Left column first: places 1..ceil(n/2) on the left, the rest on the right, each top to bottom.
          expect(cols[0].map((t) => t.text), 'left column').toEqual(r.slice(0, left).map((x) => x.name))
          expect(cols[1].map((t) => t.text), 'right column').toEqual(r.slice(left).map((x) => x.name))
          expect(cols[1][0].y, 'both columns start at the top').toBeCloseTo(cols[0][0].y, 0)
          expect(cols[0][0].x, 'left column on the left half').toBeLessThan(CARD_SIZES[size].width * 0.3)
          expect(cols[1][0].x, 'right column on the right half').toBeGreaterThan(CARD_SIZES[size].width * 0.4)
        } else {
          expect(cols[0].map((t) => t.text), 'one column, in place order').toEqual(r.map((x) => x.name))
        }
        cols.forEach((col, i) => expectSteps(col, data.rowHeight, `column ${i + 1}`))
      })
    }
  }

  it('follows the data’s columns and row height, not its own count: 10 rows in two columns at 50 px', async () => {
    const r = rows(10)
    const data = page(r, 'story', { columns: 2, rowHeight: 50 })
    const texts = await draw(data, 'story')
    const cols = columnsOf(drawnNames(texts, r))
    expect(cols).toHaveLength(2)
    expect(cols[0]).toHaveLength(5)
    expect(cols[1]).toHaveLength(5)
    cols.forEach((col, i) => expectSteps(col, 50, `column ${i + 1}`))
  })

  it('puts the extra row of an odd count in the left column (19 → 10 and 9)', async () => {
    const r = rows(19)
    const texts = await draw(page(r, 'post'), 'post')
    const cols = columnsOf(drawnNames(texts, r))
    expect(cols.map((c) => c.length)).toEqual([10, 9])
    expect(cols[0][9].text).toBe('Player 10')
    expect(cols[1][0].text).toBe('Player 11')
  })
})

describe('drawGroupCard (T9.1): rows stay on the card and nothing overlaps', () => {
  for (const size of SIZES) {
    const H = CARD_SIZES[size].height
    const W = CARD_SIZES[size].width
    // One image's worth at most (40 is past a post's capacity, so a post's 40 is two images: cardData.test.ts).
    for (const n of [18, 24, 40, groupPageCapacity(size)].filter((c) => c <= groupPageCapacity(size))) {
      it(`${n} players on a ${size}: every row between the date and the link, no text over another, all inside the card`, async () => {
        const r = rows(n)
        const data = page(r, size)
        const texts = await draw(data, size)
        const names = drawnNames(texts, r)
        const date = textOf(texts, data.date)
        const link = textOf(texts, share.footer)
        for (const t of names) {
          expect(t.y, `${t.text} below the date`).toBeGreaterThan(date.y)
          expect(box(t).y1, `${t.text} above the link`).toBeLessThan(box(link).y0)
        }
        expect(overlaps(texts), 'overlapping texts').toEqual([])
        for (const t of texts) {
          const b = box(t)
          expect(b.x0, `${t.text} inside the left edge`).toBeGreaterThanOrEqual(0)
          expect(b.x1, `${t.text} inside the right edge`).toBeLessThanOrEqual(W)
          expect(b.y1, `${t.text} inside the bottom edge`).toBeLessThanOrEqual(H)
        }
      })
    }
  }
})

describe('drawGroupCard (T9.1): long names still cut with "…"', () => {
  // Names already cut to MAX_CARD_NAME by the card data, each with its own start so the drawn text can be matched.
  const longName = (i: number) => {
    const full = `${String(i).padStart(2, '0')} Maria Clara de los Santos Villanueva`
    return `${Array.from(full).slice(0, MAX_CARD_NAME - 1).join('').trimEnd()}…`
  }

  for (const size of SIZES) {
    for (const n of [1, 24, groupPageCapacity(size)]) {
      it(`${n} long name${n === 1 ? '' : 's'} on a ${size}: each drawn once, whole or cut with "…", inside its column`, async () => {
        const r = rows(n, longName)
        const texts = await draw(page(r, size), size)
        const names = drawnNames(texts, r)
        for (const t of names) {
          expect(t.text.endsWith('…'), t.text).toBe(true)
          expect(Array.from(t.text).length, t.text).toBeLessThanOrEqual(MAX_CARD_NAME)
        }
        expect(overlaps(texts), 'overlapping texts').toEqual([])
        for (const t of texts) expect(box(t).x1, `${t.text} inside the card`).toBeLessThanOrEqual(CARD_SIZES[size].width)
      })
    }
  }
})

describe('drawGroupCard (T9.1): several images', () => {
  for (const size of SIZES) {
    it(`${size}: draws "page of pages" in the header with the date, above the rows, clear of the title and date`, async () => {
      const r = rows(4)
      const data = page(r, size, { page: 2, pages: 2 })
      const texts = await draw(data, size)
      const label = textOf(texts, share.pageOf(2, 2))
      const date = textOf(texts, data.date)
      const names = drawnNames(texts, r)
      expect(label.y, 'above the first row').toBeLessThan(names[0].y)
      expect(date.y, 'the date is above the rows too').toBeLessThan(names[0].y)
      expect(overlaps(texts), 'overlapping texts').toEqual([])
    })

    it(`${size}: a full first image and its next image both carry the header and the footer, and no "+N more"`, async () => {
      const cap = groupPageCapacity(size)
      const all = rows(cap + 3)
      const first = await draw(page(all.slice(0, cap), size, { page: 1, pages: 2 }), size)
      const second = await draw(page(all.slice(cap), size, { page: 2, pages: 2 }), size)
      for (const [texts, n] of [
        [first, 1],
        [second, 2],
      ] as const) {
        const words = texts.map((t) => t.text)
        expect(words, `image ${n}`).toContain('Sunday Open Play')
        expect(words, `image ${n}`).toContain('Sun, 6 Dec 2026')
        expect(words, `image ${n}`).toContain(share.footer)
        expect(words, `image ${n}`).toContain(share.pageOf(n, 2))
        expect(words.join('\n'), `image ${n}`).not.toMatch(/\+\s?\d+\s+more/i)
      }
      drawnNames(first, all.slice(0, cap))
      drawnNames(second, all.slice(cap))
      expect(first.some((t) => t.text === `Player ${cap + 1}`), 'the next image’s players are not on the first').toBe(false)
    })
  }
})
