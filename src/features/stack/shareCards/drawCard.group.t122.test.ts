// T12.2 Win % on the standings card, drawn (TASKS.md Milestone 12, the user's calls, 2026-12-30; SPEC §4 "Share cards").
// Do: "beside W–L in the rows, and with the place on the top three's paddles ("1st, 83%"). Where the rows need two
// columns (from 20 players on a story, 17 on a post) they stay as they are today: W–L and +/−, no Win %." My choices:
// "When a list takes more than one image, the rows on all of them have the same columns. In a Winner only session there is
// no +/−, so two-column rows show Win % in its place." Acceptance: "the card with 3, 16, 17, 19, 20, 40 and 70 players on
// both sizes (each drawn once, nothing over anything else, the right columns); worst cases together (L7): 24-character
// names, "10–12", "100%" and "+105" …, every card font".
//
// Contract: a row's `winRate` is drawn as `standings.percent(winRate)`, between W–L and +/−, when the page's `rates` is
// true; the podium shows it whatever `rates` says. On a paddle: W–L, and under it `share.placeAndRate(place, winRate)` in
// one text on a story; on a post, where a paddle is too narrow for that, `share.place(place)` and then the percent, each on
// its own line. With no Win %, the place alone. Which cards have `rates` is in cardData.t122.test.ts; small text's contrast
// (4.5:1) on the rows and the paddles is in drawCard.contrast.t107a.test.ts and drawCard.group.test.ts.
//
// The fake canvas is copied from drawCard.group.test.ts: it follows the transform and measures text with the real fonts'
// metrics. Colours must be hex or rgb(), and shapes drawn on the context.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import type { Game, Session } from '../types'
import { CARD_SIZES, groupCardPages, groupLayout, groupPageCapacity, type CardSize, type GroupCardData, type GroupCardRow } from './cardData'
import { CARD_FONT_IDS } from './cardFonts'
import { drawGroupCard } from './drawCard'

vi.mock('../fonts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../fonts')>()), loadCardFonts: vi.fn(() => Promise.resolve()) }))

const { share, standings: copy } = paddleStack
type CardFontId = (typeof CARD_FONT_IDS)[number]

// ---------- a canvas that remembers what was drawn where ----------

/** In ems. `top` is capitals, digits and tall letters; `tail` is g, y, commas; `mid` the em box's middle. */
interface Metrics {
  digit: number
  one: number
  upper: number
  lower: number
  narrow: number
  wide: number
  space: number
  dash: number
  top: number
  accent: number
  tail: number
  mid: number
}
const FACES: Record<string, Metrics> = {
  Anton: { digit: 0.494, one: 0.331, upper: 0.475, lower: 0.485, narrow: 0.27, wide: 0.74, space: 0.234, dash: 0.32, top: 0.92, accent: 1.07, tail: 0.13, mid: 0.42 },
  Unbounded: { digit: 0.86, one: 0.536, upper: 0.9, lower: 0.79, narrow: 0.4, wide: 1.25, space: 0.242, dash: 0.66, top: 0.84, accent: 0.99, tail: 0.18, mid: 0.38 },
  Kanit: { digit: 0.57, one: 0.383, upper: 0.66, lower: 0.6, narrow: 0.36, wide: 0.83, space: 0.205, dash: 0.54, top: 0.69, accent: 0.86, tail: 0.24, mid: 0.35 },
  'Permanent Marker': { digit: 0.58, one: 0.322, upper: 0.66, lower: 0.55, narrow: 0.45, wide: 0.88, space: 0.37, dash: 0.59, top: 0.76, accent: 0.99, tail: 0.18, mid: 0.4 },
  'DM Sans': { digit: 0.61, one: 0.35, upper: 0.66, lower: 0.59, narrow: 0.28, wide: 0.92, space: 0.25, dash: 0.69, top: 0.73, accent: 0.88, tail: 0.23, mid: 0.34 },
}
/** The first of the faces a canvas font string names. */
const faceOf = (font: string) =>
  Object.keys(FACES)
    .filter((f) => font.includes(f))
    .sort((a, b) => font.indexOf(a) - font.indexOf(b))[0] ?? 'DM Sans'
const pxOf = (font: string) => Number.parseFloat(font.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '10')

function measure(text: string, font: string, spacing: number) {
  const m = FACES[faceOf(font)]
  const px = pxOf(font)
  const width = (c: string) => {
    if (c === ' ') return m.space
    if (c === '1') return m.one
    if (/\d/.test(c)) return m.digit
    if (/[-–−—+]/.test(c)) return m.dash
    if (/[iljtfrI.,:'’|()/·]/.test(c)) return m.narrow
    if (/[mwMW%…]/.test(c)) return m.wide
    return /\p{Lu}/u.test(c) ? m.upper : m.lower
  }
  const w = Array.from(text).reduce((sum, c) => sum + width(c) * px + spacing, 0)
  return { w, up: (/[ÁÉÍÓÚÑ]/.test(text) ? m.accent : m.top) * px, down: (/[gjpqyQ,;()/]/.test(text) ? m.tail : 0.02) * px, mid: m.mid * px }
}

type M = [number, number, number, number, number, number]
type Pt = [number, number]
type Rgba = [number, number, number, number]
interface Text {
  text: string
  font: string
  px: number
  colour: Rgba
  /** How many layers were painted before it. */
  under: number
  x0: number
  y0: number
  x1: number
  y1: number
}
interface Drawing {
  texts: Text[]
  layers: { shapes: Pt[][]; colours: Rgba[] }[]
}

const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
]
const apply = (m: M, x: number, y: number): Pt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

function rgba(colour: string): Rgba {
  const s = colour.trim().toLowerCase()
  if (s === 'transparent') return [0, 0, 0, 0]
  if (s === 'white') return [255, 255, 255, 1]
  if (s === 'black') return [0, 0, 0, 1]
  const hex = s.match(/^#([0-9a-f]{3,8})$/)?.[1]
  if (hex && [3, 4, 6, 8].includes(hex.length)) {
    const full = hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex
    const n = (i: number) => Number.parseInt(full.slice(i, i + 2), 16)
    return [n(0), n(2), n(4), full.length === 8 ? n(6) / 255 : 1]
  }
  const parts = s.match(/^rgba?\((.*)\)$/)?.[1].split(/[\s,/]+/).filter(Boolean)
  if (!parts || parts.length < 3) throw new Error(`Not a hex or rgb() colour: ${colour}`)
  const [r, g, b, a = '1'] = parts
  return [Number(r), Number(g), Number(b), a.endsWith('%') ? Number.parseFloat(a) / 100 : Number(a)]
}

function fakeCanvas(): Drawing {
  const realCreate = document.createElement.bind(document)
  const canvas = realCreate('canvas') as HTMLCanvasElement
  const out: Drawing = { texts: [], layers: [] }
  const state: Record<string | symbol, unknown> = {
    canvas,
    globalAlpha: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    letterSpacing: '0px',
    lineWidth: 1,
  }
  let m: M = [1, 0, 0, 1, 0, 0]
  let path: Pt[][] = []
  const saved: { s: Record<string | symbol, unknown>; m: M }[] = []
  const paints = (): Rgba[] => {
    const style = state.fillStyle as string | { stops?: string[] }
    return (typeof style === 'string' ? [style] : (style.stops ?? [])).map(rgba).map(([r, g, b, a]) => [r, g, b, a * Number(state.globalAlpha)])
  }
  const corners = (x: number, y: number, w: number, h: number): Pt[] => [apply(m, x, y), apply(m, x + w, y), apply(m, x + w, y + h), apply(m, x, y + h)]
  const add = (...pts: Pt[]) => {
    if (path.length === 0) path.push([])
    path[path.length - 1].push(...pts)
  }
  const ellipse = (x: number, y: number, rx: number, ry: number, from: number, to: number) =>
    add(...Array.from({ length: 13 }, (_, i) => apply(m, x + rx * Math.cos(from + ((to - from) * i) / 12), y + ry * Math.sin(from + ((to - from) * i) / 12))))
  const gradient = () => {
    const stops: string[] = []
    return { stops, addColorStop: (_: number, c: string) => stops.push(c) }
  }
  const spacing = () => Number.parseFloat(String(state.letterSpacing)) || 0
  const fns: Record<string, (...a: never[]) => unknown> = {
    save: () => saved.push({ s: { ...state }, m: [...m] as M }),
    restore: () => {
      const top = saved.pop()
      if (!top) return
      Object.assign(state, top.s)
      m = top.m
    },
    translate: (x: number, y: number) => (m = mul(m, [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => (m = mul(m, [x, 0, 0, y, 0, 0])),
    rotate: (r: number) => (m = mul(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0])),
    transform: (...a: number[]) => (m = mul(m, a as M)),
    setTransform: (...a: number[]) => (m = a.length === 6 ? (a as M) : [1, 0, 0, 1, 0, 0]),
    resetTransform: () => (m = [1, 0, 0, 1, 0, 0]),
    beginPath: () => (path = []),
    moveTo: (x: number, y: number) => path.push([apply(m, x, y)]),
    lineTo: (x: number, y: number) => add(apply(m, x, y)),
    arcTo: (x: number, y: number) => add(apply(m, x, y)),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => add(apply(m, cx, cy), apply(m, x, y)),
    bezierCurveTo: (ax: number, ay: number, bx: number, by: number, x: number, y: number) => add(apply(m, ax, ay), apply(m, bx, by), apply(m, x, y)),
    arc: (x: number, y: number, r: number, from: number, to: number) => ellipse(x, y, r, r, from, to),
    ellipse: (x: number, y: number, rx: number, ry: number, _turn: number, from: number, to: number) => ellipse(x, y, rx, ry, from, to),
    rect: (x: number, y: number, w: number, h: number) => path.push(corners(x, y, w, h), []),
    roundRect: (x: number, y: number, w: number, h: number) => path.push(corners(x, y, w, h), []),
    closePath: () => undefined,
    fill: () => out.layers.push({ shapes: path.map((s) => [...s]), colours: paints() }),
    fillRect: (x: number, y: number, w: number, h: number) => out.layers.push({ shapes: [corners(x, y, w, h)], colours: paints() }),
    measureText: (text: string) => {
      const { w, up, down } = measure(text, String(state.font), spacing())
      const align = String(state.textAlign)
      const left = align === 'center' ? w / 2 : align === 'right' || align === 'end' ? w : 0
      return { width: w, actualBoundingBoxLeft: left, actualBoundingBoxRight: w - left, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down, fontBoundingBoxAscent: up * 1.2, fontBoundingBoxDescent: pxOf(String(state.font)) * 0.3 }
    },
    fillText: (text: string, x: number, y: number, maxWidth?: number) => {
      const font = String(state.font)
      const { w: natural, up, down, mid } = measure(String(text), font, spacing())
      const w = Math.min(natural, maxWidth ?? Infinity)
      const align = String(state.textAlign)
      const left = align === 'center' ? x - w / 2 : align === 'right' || align === 'end' ? x - w : x
      const at = String(state.textBaseline)
      const base = at === 'middle' ? y + mid : at === 'top' || at === 'hanging' ? y + up : at === 'bottom' || at === 'ideographic' ? y - down : y
      const pts = corners(left, base - up, w, up + down)
      const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
      const colours = paints()
      expect(colours, `"${text}" in one plain colour`).toHaveLength(1)
      out.texts.push({
        text: String(text),
        font,
        px: pxOf(font) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])),
        colour: colours[0],
        under: out.layers.length,
        x0: Math.min(...xs),
        x1: Math.max(...xs),
        y0: Math.min(...ys),
        y1: Math.max(...ys),
      })
    },
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createConicGradient: gradient,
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
  Object.defineProperty(canvas, 'getContext', { value: (kind: string) => (kind === '2d' ? ctx : null) })
  Object.defineProperty(canvas, 'toBlob', { value: (cb: BlobCallback) => cb(new Blob(['png'], { type: 'image/png' })) })
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, o?: ElementCreationOptions) =>
    tag.toLowerCase() === 'canvas' ? canvas : realCreate(tag, o)) as typeof document.createElement)
  return out
}

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------- reading a drawing ----------

/** Pairs of texts whose boxes touch (the logo's "km" is part of the logo). */
function overlaps(texts: Text[]): string[] {
  const list = texts.filter((t) => t.text !== 'km' && t.text.trim() !== '')
  return list.flatMap((a, i) =>
    list
      .slice(i + 1)
      .filter((b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1)
      .map((b) => `"${a.text}" × "${b.text}"`),
  )
}

/** Ray casting. */
const inShape = (shape: Pt[], x: number, y: number) =>
  shape.reduce((inside, [ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length]
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !inside : inside
  }, false)

/** A name, whole or cut further with "…"; each starts with a number of its own, so no two can be mixed up. */
const isName = (t: Text, name: string) =>
  t.text === name || (t.text.endsWith('…') && t.text.length > 4 && name.startsWith(t.text.slice(0, -1).trimEnd()))
function onceName(texts: Text[], name: string): Text {
  const found = texts.filter((t) => isName(t, name))
  expect(found, `"${name}" drawn once`).toHaveLength(1)
  return found[0]
}
function once(texts: Text[], text: string): Text {
  const found = texts.filter((t) => t.text === text)
  expect(found, `"${text}" drawn once in ${JSON.stringify(texts.map((t) => t.text))}`).toHaveLength(1)
  return found[0]
}

// ---------- sessions and cards ----------

const SIZES: CardSize[] = ['story', 'post']
const DATE = new Date('2026-12-23T04:00:00Z')
const TITLE = 'Sunday Open Play (ALL LEVELS) at Claudex Courts, Quezon City' // 60 characters
/** 24 characters with wide letters and an ñ, five words, a short one, a common one and one with accents. */
const NAMES = ['Maximo Wenceslao Mañalac', 'Maria Clara de los Santos', 'Ng', 'Andrew Santos', 'Ma. Concepción Peña']

/** `n` players; each beats everyone after them 11–5, so places run 1 to n and records reach 69–0. */
function ladder(n: number, scoring?: 'winner'): Session {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `${String(i + 1).padStart(2, '0')} ${NAMES[i % NAMES.length]}`, status: 'waiting' as const }))
  const games: Game[] = []
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      games.push({ id: `g${a}-${b}`, court: 1, teamA: [`p${a}`], teamB: [`p${b}`], status: 'scored', ...(scoring ? { winner: 'A' as const } : { scoreA: 11, scoreB: 5 }) })
    }
  }
  return { title: TITLE, play: 'singles', format: 'fair', courts: 1, players, line: players.map((p) => p.id), games, ...(scoring ? { scoring } : {}) }
}

async function draw(page: GroupCardData, size: CardSize, font?: CardFontId, background = 'clay') {
  const d = fakeCanvas()
  const options = { size, background: { kind: 'builtin' as const, id: background }, darkness: 50 }
  await drawGroupCard(page, font ? { ...options, font } : options)
  vi.mocked(document.createElement).mockRestore()
  return d
}

function expectClean(texts: Text[], size: CardSize, what: string) {
  const { width, height } = CARD_SIZES[size]
  expect(texts.filter((t) => t.x0 < -1 || t.y0 < -1 || t.x1 > width + 1 || t.y1 > height + 1).map((t) => t.text), `${what}: outside the card`).toEqual([])
  expect(overlaps(texts), `${what}: text over text`).toEqual([])
  const words = texts.map((t) => t.text).join('\n')
  expect(words, what).not.toMatch(/NaN|null|undefined/)
  expect(words, `${what}: no "+N more"`).not.toMatch(/\bmore\b/i)
}

/** The rows' names where they should be: `columns` columns, the left one full first, a row every `rowHeight`. */
function expectColumns(texts: Text[], page: GroupCardData) {
  const names = page.rows.map((r) => onceName(texts, r.name))
  const perColumn = page.columns === 2 ? Math.ceil(names.length / 2) : names.length
  const columns = [names.slice(0, perColumn), names.slice(perColumn)].filter((c) => c.length > 0)
  /** Where a text stands on its line, whatever letters it has. */
  const line = (t: Text) => t.y1 - (measure(t.text, t.font, 0).down * t.px) / pxOf(t.font)
  for (const column of columns) {
    column.forEach((t, i) => {
      expect(t.x0, `${t.text}: its column's edge`).toBeCloseTo(column[0].x0, 0)
      if (i > 0) expect(line(t) - line(column[i - 1]), `${t.text}: a row below the last`).toBeCloseTo(page.rowHeight, 0)
    })
  }
  if (columns.length === 2) {
    expect(columns[1][0].x0, 'the second column is to the right').toBeGreaterThan(CARD_SIZES.story.width * 0.4)
    expect(line(columns[1][0]), 'both start at the top').toBeCloseTo(line(columns[0][0]), 0)
  }
}

// ---------- the rows ----------

/** The last player count whose rows fit one column: TASKS.md T12.2 says two "from 20 players on a story, 17 on a post". */
const ONE_COLUMN: Record<CardSize, number> = { story: 19, post: 16 }
const COUNTS = [3, 16, 17, 19, 20, 40, 70]

/** Where a text stands on its line, whatever letters it has. */
const baseline = (t: Text) => t.y1 - (measure(t.text, t.font, 0).down * t.px) / pxOf(t.font)

/**
 * Each row's numbers on its name's line, in this order from the left, each drawn whole and once. In one column of rows
 * nothing in a column of numbers reaches the next one's.
 */
function expectRows(texts: Text[], page: GroupCardData, numbers: (row: GroupCardRow) => string[], what: string) {
  const perColumn = page.columns === 2 ? Math.ceil(page.rows.length / 2) : page.rows.length
  const lines = page.rows.map((row) => {
    const name = onceName(texts, row.name)
    const line = [name, ...numbers(row).map((n) => once(texts, n))]
    line.forEach((t, i) => {
      expect(Math.abs(baseline(t) - baseline(name)), `${what}: "${t.text}" on the line of ${row.name}`).toBeLessThan(page.rowHeight / 3)
      if (i > 0) expect(t.x0, `${what}: "${t.text}" after "${line[i - 1].text}"`).toBeGreaterThanOrEqual(line[i - 1].x1 - 1)
    })
    return line
  })
  for (const column of [lines.slice(0, perColumn), lines.slice(perColumn)].filter((c) => c.length > 0)) {
    for (let i = 2; i < column[0].length; i++) {
      const [before, here] = [column.map((l) => l[i - 1].x1), column.map((l) => l[i].x0)]
      expect(Math.min(...here), `${what}: column ${i + 1} clear of the one before`).toBeGreaterThanOrEqual(Math.max(...before) - 1)
    }
  }
}
const percentsOn = (texts: Text[]) => texts.map((t) => t.text).filter((t) => t.includes('%'))
/** What a podium row adds to the card's percents. */
const onPaddles = (page: GroupCardData, size: CardSize) =>
  page.podium.map((r) => (size === 'story' ? share.placeAndRate(r.place, r.winRate!) : copy.percent(r.winRate)))

describe('drawGroupCard: Win % in the rows (T12.2)', () => {
  for (const n of COUNTS) {
    for (const size of SIZES) {
      const one = n <= ONE_COLUMN[size]

      it(`${n} players on a ${size}, Points: W–L, ${one ? 'Win % and +/−' : '+/− and no Win %'}, in each font, on every image`, async () => {
        const pages = groupCardPages(ladder(n), { date: DATE, size })
        for (const font of CARD_FONT_IDS) {
          const all: Text[] = []
          for (const page of pages) {
            const what = `${font}, image ${page.page}`
            const { texts } = await draw(page, size, font)
            expectClean(texts, size, what)
            expectColumns(texts, page)
            expectRows(texts, page, (r) => (one ? [r.record, copy.percent(r.winRate), r.diff] : [r.record, r.diff]), what)
            expect(percentsOn(texts).sort(), what).toEqual([...onPaddles(page, size), ...(one ? page.rows.map((r) => copy.percent(r.winRate)) : [])].sort())
            all.push(...texts)
          }
          const everyone = pages.flatMap((p) => [...p.podium, ...p.rows])
          expect(everyone).toHaveLength(n)
          for (const row of everyone) onceName(all, row.name)
        }
      })

      it(`${n} players on a ${size}, Winner only: W–L and Win % and no +/−, in each font, on every image`, async () => {
        const pages = groupCardPages(ladder(n, 'winner'), { date: DATE, size })
        for (const font of CARD_FONT_IDS) {
          const all: Text[] = []
          for (const page of pages) {
            const what = `${font}, image ${page.page}`
            const { texts } = await draw(page, size, font)
            expectClean(texts, size, what)
            expectColumns(texts, page)
            expectRows(texts, page, (r) => [r.record, copy.percent(r.winRate)], what)
            expect(percentsOn(texts).sort(), what).toEqual([...onPaddles(page, size), ...page.rows.map((r) => copy.percent(r.winRate))].sort())
            expect(texts.map((t) => t.text).filter((t) => /^[+−]\d|^0$/.test(t)), `${what}: no +/−`).toEqual([])
            all.push(...texts)
          }
          for (const row of pages.flatMap((p) => [...p.podium, ...p.rows])) onceName(all, row.name)
        }
      })
    }
  }

  // This one held before T12.2 too, and has to go on holding: "they stay as they are today". 24 players in Stadium.
  it('two columns of rows with +/− are laid out as before: the same places and sizes', async () => {
    for (const [size, first, last] of [
      ['story', 976.7, 1597.7],
      ['post', 657.7, 1170.7],
    ] as const) {
      const [page] = groupCardPages(ladder(24), { date: DATE, size })
      const { texts } = await draw(page, size)
      const spots = (row: GroupCardRow) =>
        [String(row.place), row.name, row.record, row.diff].map((s) => {
          const t = once(texts, s)
          return [s, ...[t.px, t.x0, t.x1, baseline(t)].map((v) => Math.round(v * 10) / 10)]
        })
      expect(page.columns, size).toBe(2)
      expect(spots(page.rows[0]), size).toEqual([
        ['4', 28.8, 108, 125.6, first],
        ['04 Andrew Santos', 24, 154.4, 324.3, first],
        ['20–3', 31.2, 356.3, 434.9, first],
        ['+102', 28.8, 450.9, 516, first],
      ])
      expect(spots(page.rows.at(-1)!), size).toEqual([
        ['24', 28.8, 564, 599.1, last],
        ['24 Andrew Santos', 24, 610.4, 780.3, last],
        ['0–23', 31.2, 812.3, 890.9, last],
        ['−138', 28.8, 906.9, 972, last],
      ])
    }
  })
})

// ---------- made-up cards: the worst cases, no games, the paddles ----------

const row = (place: number, name: string, record: string, winRate: number | null, diff: string): GroupCardRow => ({ place, name, record, winRate, diff })
const card = (podium: GroupCardRow[], rows: GroupCardRow[], over: Partial<GroupCardData> = {}): GroupCardData => ({
  title: TITLE,
  date: 'Wed, 30 Dec 2026',
  podium,
  rows,
  columns: 1,
  rowHeight: 60,
  page: 1,
  pages: 1,
  points: true,
  footer: share.footer,
  ...over,
})
/** 24 characters, the widest kept whole by the card's data. */
const longName = (i: number) => `${String(i).padStart(2, '0')} Maximo Wenceslao Mañal`.slice(0, 24)
const WIDEST = [row(1, longName(1), '20–13', 100, '+105'), row(2, longName(2), '10–12', 100, '+105'), row(3, longName(3), '12–10', 100, '+105')]

describe('drawGroupCard: the widest rows (T12.2, L7)', () => {
  it('the names here are 24 characters', () => {
    expect([4, 19].map((i) => Array.from(longName(i)).length)).toEqual([24, 24])
  })

  for (const font of CARD_FONT_IDS) {
    for (const size of SIZES) {
      it(`${font}, ${size}: long names on every row of a full column, with "10–12", "100%" and "+105", no number cut`, async () => {
        const count = ONE_COLUMN[size] - 3
        const rows = Array.from({ length: count }, (_, i) => row(i + 4, longName(i + 4), '10–12', 100, '+105'))
        const { texts } = await draw(card(WIDEST, rows, { ...groupLayout(count, size, true), rates: true }), size, font)
        expectClean(texts, size, font)
        for (const r of [...WIDEST, ...rows]) onceName(texts, r.name)
        // The podium has one "10–12", and on a post its three "100%" stand on lines of their own.
        for (const [text, times] of [['10–12', count + 1], ['100%', count + (size === 'post' ? 3 : 0)], ['+105', count]] as const) {
          expect(texts.filter((t) => t.text === text), text).toHaveLength(times)
        }
      })

      it(`${font}, ${size}: Winner only, long names in two full columns, with "10–12" and "100%", no number cut`, async () => {
        const count = groupPageCapacity(size, true)
        const rows = Array.from({ length: count }, (_, i) => row(i + 4, longName(i + 4), '10–12', 100, '+105'))
        const { texts } = await draw(card(WIDEST, rows, { ...groupLayout(count, size, true), points: false, rates: true }), size, font)
        expectClean(texts, size, font)
        for (const r of [...WIDEST, ...rows]) onceName(texts, r.name)
        for (const [text, times] of [['10–12', count + 1], ['100%', count + (size === 'post' ? 3 : 0)], ['+105', 0]] as const) {
          expect(texts.filter((t) => t.text === text), text).toHaveLength(times)
        }
      })
    }
  }
})

describe('drawGroupCard: rows with no Win % to show (T12.2)', () => {
  it('a player with no scored game has "—", in the Win % column', async () => {
    for (const size of SIZES) {
      const rows = [row(4, '04 Ng', '1–2', 33, '−6'), row(5, '05 Andrew Santos', '0–0', null, '0')]
      const { texts } = await draw(card([], rows, { rates: true }), size)
      expectClean(texts, size, size)
      const [percent, none] = [once(texts, '33%'), once(texts, '—')]
      expect(Math.abs(baseline(none) - baseline(onceName(texts, '05 Andrew Santos'))), size).toBeLessThan(20)
      // The two share a column: they stand over each other, between W–L and +/−.
      expect(Math.min(percent.x1, none.x1), size).toBeGreaterThan(Math.max(percent.x0, none.x0))
      expect(none.x0, size).toBeGreaterThanOrEqual(once(texts, '0–0').x1 - 1)
      expect(once(texts, '0').x0, size).toBeGreaterThanOrEqual(none.x1 - 1)
    }
  })

  // As it was before T12.2, too.
  it('without `rates`, or with it false, the rows have none', async () => {
    const rows = [row(4, '04 Ng', '1–2', 33, '−6'), row(5, '05 Andrew Santos', '0–0', null, '0')]
    for (const size of SIZES) {
      for (const over of [{}, { rates: false }]) {
        const words = (await draw(card([], rows, over), size)).texts.map((t) => t.text)
        expect(words, size).toEqual(expect.arrayContaining(['1–2', '−6', '0–0', '0']))
        expect(words.filter((w) => w.includes('%') || w === '—'), size).toEqual([])
      }
    }
  })
})

// ---------- the paddles ----------

const PODIUM = [row(1, longName(1), '5–1', 83, '+30'), row(2, longName(2), '10–12', 45, '−6'), row(3, longName(3), '1–2', 33, '0')]
/** What stands under a paddle's W–L, from the top. The card has no rows, so nothing else is there. */
function underScore(texts: Text[], score: Text): Text[] {
  const middle = (t: Text) => (t.x0 + t.x1) / 2
  return texts.filter((t) => t !== score && t.y0 > score.y0 && Math.abs(middle(t) - middle(score)) < 3).sort((a, b) => a.y0 - b.y0)
}

describe('drawGroupCard: Win % on the paddles (T12.2)', () => {
  const cases: [string, GroupCardRow[]][] = [
    ['5–1, 10–12 and 1–2', PODIUM],
    ['everyone at 100%', WIDEST],
    ['a shared second place', [PODIUM[0], row(2, longName(2), '5–2', 71, '+9'), row(2, longName(3), '10–4', 71, '+9')]],
    ['one player', PODIUM.slice(0, 1)],
  ]
  for (const font of CARD_FONT_IDS) {
    it.each(cases)(`${font}, story: "1st, 83%" under the W–L, in one text: %s`, async (_, podium) => {
      const { texts } = await draw(card(podium, []), 'story', font)
      expectClean(texts, 'story', font)
      for (const r of podium) expect(underScore(texts, once(texts, r.record)).map((t) => t.text), r.name).toEqual([share.placeAndRate(r.place, r.winRate!)])
    })

    it.each(cases)(`${font}, post: the place under the W–L, and the Win % under that: %s`, async (_, podium) => {
      const { texts } = await draw(card(podium, []), 'post', font)
      expectClean(texts, 'post', font)
      for (const r of podium) {
        const score = once(texts, r.record)
        const lines = underScore(texts, score)
        expect(lines.map((t) => t.text), r.name).toEqual([share.place(r.place), copy.percent(r.winRate)])
        for (const [above, below] of [[score, lines[0]], lines]) expect(below.y0, `"${below.text}" under "${above.text}"`).toBeGreaterThanOrEqual(above.y1 - 1)
      }
    })

    it(`${font}: every one of them stands on its paddle’s face`, async () => {
      for (const size of SIZES) {
        for (const [what, podium] of cases) {
          const d = await draw(card(podium, []), size, font)
          for (const r of podium) {
            const score = once(d.texts, r.record)
            const [x, y] = [(score.x0 + score.x1) / 2, (score.y0 + score.y1) / 2]
            const face = d.layers.slice(0, score.under).filter((l) => l.shapes.some((s) => inShape(s, x, y))).at(-1)!
            const lines = underScore(d.texts, score)
            expect(lines.at(-1)?.text, `${size}, ${what}: the lowest line`).toContain(copy.percent(r.winRate))
            for (const t of [score, ...lines]) {
              const corners = [t.x0 + 1, t.x1 - 1].flatMap((cx) => [t.y0 + 1, t.y1 - 1].map((cy): Pt => [cx, cy]))
              expect(corners.filter(([cx, cy]) => !face.shapes.some((s) => inShape(s, cx, cy))), `${size}, ${what}: "${t.text}" past its paddle`).toEqual([])
            }
          }
        }
      }
    })
  }

  it('is there whatever `rates` says', async () => {
    for (const size of SIZES) {
      for (const over of [{ rates: true }, { rates: false }, {}, { rates: true, points: false }]) {
        const { texts } = await draw(card(PODIUM, [], over), size)
        expect(percentsOn(texts).sort(), `${size}, ${JSON.stringify(over)}`).toEqual(onPaddles(card(PODIUM, []), size).sort())
      }
    }
  })

  // As it was before T12.2, too.
  it('with no Win % the place stands alone', async () => {
    for (const size of SIZES) {
      const { texts } = await draw(card([row(1, longName(1), '0–0', null, '0')], []), size)
      expectClean(texts, size, size)
      expect(underScore(texts, once(texts, '0–0')).map((t) => t.text), size).toEqual([share.place(1)])
    }
  })
})
