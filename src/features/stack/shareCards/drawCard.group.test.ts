// The standings card, drawn (T9.1; the podium and the card fonts are T10.7a, TASKS.md Milestone 10, the user's calls,
// 2026-12-23): "the top three as a podium of paddles, everyone else in rows under it, in the picked font, with every
// player still on the card and the T9.1 rules for long lists (the podium on the first image only …)". Acceptance:
// "3, 11, 24, 40 and 70 players on the standings card (each drawn once)"; nothing outside the card, no text over text;
// "small text at 4.5:1 or more on every background". T9.1: rows in one or two columns, the left one first, one every
// `rowHeight`; several images each with the header, "1 of 2" and the link; no "+N more"; long names cut with "…".
//
// Contract: `drawGroupCard(page, { size, background, darkness, font? })` for a page of `groupCardPages`; each text is
// drawn whole with one `fillText`. A podium paddle has the W–L and `share.place(n)` on it, the name by it.
// T12.2 (the user's call, 2026-12-30): the place comes with the Win %, as `share.placeAndRate(place, winRate)` in one text
// on a story and with the Win % on a line of its own on a post. More on it, and on the rows' Win %, in
// drawCard.group.t122.test.ts.
//
// The fake canvas is drawCard.layout.test.ts's: it follows the transform and measures text with the real fonts'
// metrics (from Google's files, 2026-12-23). Colours must be hex or rgb(), and shapes drawn on the context.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import type { Game, Session } from '../types'
import { BACKGROUNDS } from './backgrounds'
import { CARD_SIZES, groupCardPages, type CardSize, type GroupCardData, type GroupCardRow } from './cardData'
import { CARD_FONT_IDS, CARD_FONTS } from './cardFonts'
import { drawGroupCard } from './drawCard'

vi.mock('../fonts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../fonts')>()), loadCardFonts: vi.fn(() => Promise.resolve()) }))

const { share } = paddleStack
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

const over = (top: Rgba, base: number[]) => base.map((v, i) => top[i] * top[3] + v * (1 - top[3]))
const light = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The worst contrast of a text with what is painted under it, at its left, middle and right. */
function contrastOf(d: Drawing, t: Text): number {
  let worst = Infinity
  for (const at of [0.08, 0.5, 0.92]) {
    const [x, y] = [t.x0 + (t.x1 - t.x0) * at, (t.y0 + t.y1) / 2]
    let bases: number[][] = [[255, 255, 255]]
    for (const layer of d.layers.slice(0, t.under)) {
      if (layer.colours.length === 0 || !layer.shapes.some((s) => inShape(s, x, y))) continue
      const next = bases.flatMap((base) => layer.colours.map((c) => over(c, base)))
      bases = [...new Map(next.map((c) => [c.map(Math.round).join(), c])).values()]
    }
    for (const base of bases) {
      const [a, b] = [light(over(t.colour, base)), light(base)]
      worst = Math.min(worst, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))
    }
  }
  return worst
}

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

// ---------- every player ----------

describe('drawGroupCard: every player, each drawn once (T9.1, T10.7a)', () => {
  for (const n of [3, 11, 24, 40, 70]) {
    for (const size of SIZES) {
      it(`${n} players on a ${size}, in each font: nothing outside the card, no text over text`, async () => {
        const session = ladder(n)
        const pages = groupCardPages(session, { date: DATE, size })
        for (const font of CARD_FONT_IDS) {
          const drawn: { page: GroupCardData; texts: Text[] }[] = []
          for (const page of pages) drawn.push({ page, texts: (await draw(page, size, font)).texts })

          const everyone = pages.flatMap((p) => [...p.podium, ...p.rows])
          expect(everyone).toHaveLength(n)
          const texts = drawn.flatMap((d) => d.texts)
          for (const row of everyone) onceName(texts, row.name)

          for (const { page, texts } of drawn) {
            const what = `${font}, image ${page.page}`
            expectClean(texts, size, what)
            expectColumns(texts, page)
            const words = texts.map((t) => t.text)
            for (const row of [...page.podium, ...page.rows]) expect(words, `${what}: ${row.name}`).toContain(row.record)
            for (const row of page.rows) {
              expect(words, `${what}: ${row.name}`).toContain(String(row.place))
              expect(words, `${what}: ${row.name}`).toContain(row.diff)
            }
            once(texts, page.date)
            once(texts, share.footer)
            onceName(texts, page.title)
            if (pages.length > 1) once(texts, share.pageOf(page.page, pages.length))
            else expect(words).not.toContain(share.pageOf(1, 1))
          }
        }
      })
    }
  }

  it('without a font it draws in Stadium', async () => {
    const [page] = groupCardPages(ladder(11), { date: DATE, size: 'post' })
    expect((await draw(page, 'post')).texts).toEqual((await draw(page, 'post', 'stadium')).texts)
  })
})

// ---------- the podium ----------

/** Its Win % is worked out from the W–L. */
function row(place: number, name: string, record: string, diff = '+6'): GroupCardRow {
  const [won, lost] = record.split('–').map(Number)
  return { place, name, record, winRate: won + lost > 0 ? Math.round((won / (won + lost)) * 100) : null, diff }
}
const card = (podium: GroupCardRow[], rows: GroupCardRow[] = [], over: Partial<GroupCardData> = {}): GroupCardData => ({
  title: 'Sunday Open Play',
  date: 'Wed, 23 Dec 2026',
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
const TOP = [row(1, '01 Maximo Wenceslao Mañalac', '12–0'), row(2, '02 Maria Clara de los Sant…', '10–12'), row(3, '03 Ma. Concepción Peña', '9–3')]

/** What stands under a paddle's W–L: "1st, 100%" on a story, "1st" on a post, whose Win % is under that (T12.2). */
const under = (size: CardSize, r: GroupCardRow) => (size === 'story' ? share.placeAndRate(r.place, r.winRate!) : share.place(r.place))

describe('drawGroupCard: the podium (T10.7a)', () => {
  for (const font of CARD_FONT_IDS) {
    it(`${font}: the paddles’ W–L and the names in it, "1st", "2nd" and "3rd" under each W–L, over the rows`, async () => {
      for (const size of SIZES) {
        const { texts } = await draw(card(TOP, [row(4, '04 Ng', '8–4'), row(5, '05 Andrew Santos', '7–5')]), size, font)
        expectClean(texts, size, size)
        const firstRow = onceName(texts, '04 Ng')
        for (const r of TOP) {
          const { name, record } = r
          const [score, label, who] = [once(texts, record), once(texts, under(size, r)), onceName(texts, name)]
          expect(label.y0, `${label.text} under ${record}`).toBeGreaterThanOrEqual(score.y1 - 1)
          expect(Math.abs((label.x0 + label.x1) / 2 - (score.x0 + score.x1) / 2), `${label.text} centred under ${record}`).toBeLessThan(2)
          expect(Math.abs((who.x0 + who.x1) / 2 - (score.x0 + score.x1) / 2), `${name} with their paddle`).toBeLessThan(40)
          for (const t of [score, label, who]) expect(t.y1, `${t.text} over the rows`).toBeLessThanOrEqual(firstRow.y0 + 1)
          for (const t of [score, who]) expect(faceOf(t.font), t.text).toBe(faceOf(CARD_FONTS[font].family))
        }
        expect(faceOf(firstRow.font), 'the rows too').toBe(faceOf(CARD_FONTS[font].family))
        expect(faceOf(once(texts, share.footer).font), 'the link stays DM Sans').toBe('DM Sans')
      }
    })
  }

  it('one or two players on it, after the first game: each drawn once, clean', async () => {
    for (const size of SIZES) {
      for (const n of [1, 2]) {
        const waiting = [row(4, '04 Ng', '0–0', '0'), row(4, '05 Andrew Santos', '0–0', '0')]
        const { texts } = await draw(card(TOP.slice(0, n), waiting), size, 'wide')
        expectClean(texts, size, `${n} on a ${size}`)
        for (const r of [...TOP.slice(0, n), ...waiting]) onceName(texts, r.name)
        expect(texts.filter((t) => t.text.startsWith(share.place(3))).map((t) => t.text)).toEqual([])
      }
    }
  })

  it('players sharing a place have the same one under their W–L', async () => {
    const tied = TOP.map((r) => ({ ...r, place: 1 }))
    for (const size of SIZES) {
      const { texts } = await draw(card(tied), size)
      expect(texts.filter((t) => t.text.startsWith(share.place(1))), size).toHaveLength(3)
      for (const r of tied) once(texts, size === 'story' ? under(size, r) : r.record)
      expectClean(texts, size, `tied, ${size}`)
    }
  })

  it('is only on the first image: the next has rows, and no paddles', async () => {
    const pages = groupCardPages(ladder(70), { date: DATE, size: 'post' })
    expect(pages.length).toBeGreaterThan(1)
    const next = (await draw(pages[1], 'post')).texts.map((t) => t.text)
    for (const place of [1, 2, 3]) expect(next).not.toContain(share.place(place))
  })

  it('leaves the rows to a card with nobody on the podium', async () => {
    for (const size of SIZES) {
      const { texts } = await draw(card([], [row(1, '01 Ng', '0–0', '0'), row(1, '02 Andrew Santos', '0–0', '0')]), size)
      expectClean(texts, size, size)
      expect(texts.map((t) => t.text)).not.toContain(share.place(1))
      onceName(texts, '01 Ng')
    }
  })
})

// ---------- Winner only and contrast ----------

describe('drawGroupCard: a Winner only session (T9.3) and small text (T10.7a)', () => {
  it('has no +/− anywhere, and stays clean', async () => {
    for (const size of SIZES) {
      const [page] = groupCardPages(ladder(24, 'winner'), { date: DATE, size })
      expect(page.points).toBe(false)
      // A difference nothing else on the card spells.
      const marked = { ...page, podium: page.podium.map((r) => ({ ...r, diff: '+777' })), rows: page.rows.map((r) => ({ ...r, diff: '−888' })) }
      const { texts } = await draw(marked, size)
      expectClean(texts, size, size)
      for (const t of texts) expect(t.text).not.toMatch(/777|888|\+\/−/)
    }
  })

  for (const { id } of BACKGROUNDS) {
    it(`${id}: small text at 4.5:1 or more, on the paddles too`, async () => {
      for (const size of SIZES) {
        const [page] = groupCardPages(ladder(24), { date: DATE, size })
        const d = await draw(page, size, 'stadium', id)
        const small = d.texts.filter((t) => t.text !== 'km' && (faceOf(t.font) === 'DM Sans' || t.px < 48))
        expect(small.length).toBeGreaterThan(24)
        expect(small.filter((t) => contrastOf(d, t) < 4.5).map((t) => `"${t.text}" ${contrastOf(d, t).toFixed(2)}`), size).toEqual([])
      }
    })
  }
})
