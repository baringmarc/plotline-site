// The player card, drawn in each font, layout and size (T10.7a, TASKS.md Milestone 10; it replaces the T8.7b and T8.7c
// drawing of the Default, Compact and List looks and the panel's opacity). Acceptance: "tests cover each font × layout ×
// size (nothing outside the card, no text over text), a 24-character name, ñ, 0–0 and 10–12, a Winner only card (no
// +/−), a session with no title …; small text at 4.5:1 or more on every background".
//
// Contract (the plan's names): `drawPlayerCard(data, { size, background, darkness, layout? })`, `layout` defaulting to
// `defaultLayout()`. Each text is drawn whole with one `fillText` (cut with "…" when it can't fit): the name; the W–L in
// the picked font; the stats' labels `share.winRateLabel`, `share.streakLabel`, `share.points`; on Tiles the W–L's label
// `share.results`; the last games as circles (`arc` or `ellipse`) in one row, labelled `share.results` on Big score and
// `share.lastGames` on Tiles, `share.lastResults(8)` when there were more games than dots, `share.noResults` with none;
// the title, the date and the link. Tiles and Strip stay inside `cardBox(layout, size)`, on panels that are solid unless
// the layout's `opacity` says otherwise (T12.1; drawCard.opacity.t121.test.ts): every layout here has the default, 100.
//
// The fake canvas follows the transform and measures text with the real fonts' metrics (widths by kind of character,
// heights by whether there are accents or tails), read from Google's files on 2026-12-23. Colours must be hex or rgb(),
// and shapes drawn on the context, not with a Path2D.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { BACKGROUNDS, type CardBackground } from './backgrounds'
import { CARD_SIZES, type CardSize, type PlayerCardData } from './cardData'
import { CARD_FONT_IDS, CARD_FONTS } from './cardFonts'
import { drawPlayerCard } from './drawCard'
import {
  CARD_PARTS,
  LOOK_PARTS,
  MAX_SCALE,
  MIN_SCALE,
  cardBox,
  defaultLayout,
  moveCard,
  resizeCard,
  setFont,
  setLook,
  showPart,
  type CardLayout,
  type CardLook,
  type CardPartId,
} from './layout'

vi.mock('../fonts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../fonts')>()), loadCardFonts: vi.fn(() => Promise.resolve()) }))

const { share } = paddleStack

/** The layouts that fill a story or a post. The Sticker (T10.7b) has a canvas of its own: drawCard.sticker.t107b.test.ts. */
const LOOKS = ['big', 'tiles', 'strip'] as const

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
interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}
interface Text extends Box {
  text: string
  font: string
  /** Font size in card pixels. */
  px: number
  colour: Rgba
  /** How many layers were painted before it. */
  under: number
}
interface Layer {
  shapes: Pt[][]
  /** What it may be: one colour, a gradient's stops, or black and white for a photo. */
  colours: Rgba[]
}
interface Drawing {
  texts: Text[]
  layers: Layer[]
  circles: { x: number; y: number; r: number }[]
  log: string[]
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
  const out: Drawing = { texts: [], layers: [], circles: [], log: [] }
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
  const alpha = () => Number(state.globalAlpha)
  const faded = ([r, g, b, a]: Rgba): Rgba => [r, g, b, a * alpha()]
  const paints = (): Rgba[] => {
    const style = state.fillStyle as string | { stops?: string[] }
    return (typeof style === 'string' ? [style] : (style.stops ?? [])).map(rgba).map(faded)
  }
  const corners = (x: number, y: number, w: number, h: number): Pt[] => [apply(m, x, y), apply(m, x + w, y), apply(m, x + w, y + h), apply(m, x, y + h)]
  const add = (...pts: Pt[]) => {
    if (path.length === 0) path.push([])
    path[path.length - 1].push(...pts)
  }
  const ellipse = (x: number, y: number, rx: number, ry: number, from: number, to: number) => {
    const [cx, cy] = apply(m, x, y)
    if (Math.abs(to - from) > 6) {
      const r = (rx + ry) / 2
      out.circles.push({ x: cx, y: cy, r: r * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) })
    }
    add(...Array.from({ length: 13 }, (_, i) => apply(m, x + rx * Math.cos(from + ((to - from) * i) / 12), y + ry * Math.sin(from + ((to - from) * i) / 12))))
  }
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
    fill: () => {
      out.layers.push({ shapes: path.map((s) => [...s]), colours: paints() })
      out.log.push(`fill ${JSON.stringify(path)} ${JSON.stringify(paints())}`)
    },
    stroke: () => out.log.push(`stroke ${JSON.stringify(path)} ${String(state.strokeStyle)} ${String(state.lineWidth)}`),
    fillRect: (x: number, y: number, w: number, h: number) => {
      out.layers.push({ shapes: [corners(x, y, w, h)], colours: paints() })
      out.log.push(`fillRect ${JSON.stringify(corners(x, y, w, h))} ${JSON.stringify(paints())}`)
    },
    drawImage: () => {
      const { width, height } = canvas
      out.layers.push({ shapes: [[[0, 0], [width, 0], [width, height], [0, height]]], colours: [[255, 255, 255, 1], [0, 0, 0, 1]] })
    },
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
      out.log.push(`text ${text} ${font} ${JSON.stringify(pts)} ${JSON.stringify(colours)}`)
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

const outside = (texts: Text[], box: Box) =>
  texts.filter((t) => t.x0 < box.x0 - 1 || t.y0 < box.y0 - 1 || t.x1 > box.x1 + 1 || t.y1 > box.y1 + 1).map((t) => `"${t.text}"`)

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

/** Small text: DM Sans, or anything under 48 card pixels. */
const isSmall = (t: Text) => t.text !== 'km' && (faceOf(t.font) === 'DM Sans' || t.px < 48)
const faint = (d: Drawing) => d.texts.filter(isSmall).filter((t) => contrastOf(d, t) < 4.5).map((t) => `"${t.text}" ${contrastOf(d, t).toFixed(2)}`)

/** The row of dots: the circles standing at one height (the logo's four don't). */
function dots(d: Drawing) {
  const rows = d.circles.map((c) => d.circles.filter((o, i, all) => Math.abs(o.y - c.y) < 1 && all.findIndex((p) => Math.abs(p.x - o.x) < 1 && Math.abs(p.y - o.y) < 1) === i))
  return rows.sort((a, b) => b.length - a.length)[0]
}

const all = (d: Drawing) => d.texts.map((t) => t.text)
const has = (d: Drawing, text: string) => d.texts.some((t) => t.text.includes(text))
function once(d: Drawing, text: string): Text {
  const found = d.texts.filter((t) => t.text === text)
  expect(found, `"${text}" drawn once in ${JSON.stringify(all(d))}`).toHaveLength(1)
  return found[0]
}
/** A name or a title, whole or cut with "…". */
function onceCut(d: Drawing, text: string): Text {
  const found = d.texts.filter((t) => t.text === text || (t.text.endsWith('…') && t.text.length > 4 && text.startsWith(t.text.slice(0, -1).trimEnd())))
  expect(found, `"${text}" drawn once in ${JSON.stringify(all(d))}`).toHaveLength(1)
  return found[0]
}

// ---------- data ----------

const playerData = (over: Partial<PlayerCardData> = {}): PlayerCardData => ({
  name: 'Andrew Santos',
  place: 2,
  of: 14,
  wins: 6,
  losses: 2,
  games: 8,
  record: '6–2',
  winRate: 75,
  streak: 5,
  diff: '+23',
  title: 'Saturday open play',
  date: 'Wed, 23 Dec 2026',
  footer: share.footer,
  results: ['W', 'L', 'W', 'W', 'W', 'W', 'W', 'L'],
  ...over,
})
const PLAIN = playerData()
/** 24 characters, wide letters and an ñ; 10–12; a 60-character title. */
const LONG = playerData({
  name: 'Maximo Wenceslao Mañalac',
  wins: 10,
  losses: 12,
  games: 22,
  record: '10–12',
  winRate: 45,
  streak: 4,
  diff: '−118',
  title: 'Sunday Open Play (ALL LEVELS) at Claudex Courts, Quezon City',
})
/** No game scored yet, and a session with no title. */
const NEW = playerData({ name: 'María Concepción Peña Ng', wins: 0, losses: 0, games: 0, record: '0–0', winRate: null, streak: 0, diff: '0', title: '', results: [] })
/** Five words, cut by the card's data, after one game. */
const CUT = playerData({ name: 'Maria Clara de los Sant…', wins: 1, losses: 0, games: 1, record: '1–0', winRate: 100, streak: 1, diff: '+2', results: ['W'] })

const SIZES: CardSize[] = ['story', 'post']
const picked = (look: CardLook) => setLook(defaultLayout(), look)

async function draw(size: CardSize, layout: CardLayout | undefined, data = PLAIN, background: CardBackground = { kind: 'builtin', id: 'clay' }, darkness = 50) {
  const d = fakeCanvas()
  await drawPlayerCard(data, layout ? { size, background, darkness, layout } : { size, background, darkness })
  vi.mocked(document.createElement).mockRestore()
  return d
}

/** Where the card's texts must stay: its box, or the whole card for Big score. */
function boundsOf(layout: CardLayout, size: CardSize): Box {
  const b = cardBox(layout, size)
  return b ? { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h } : { x0: 0, y0: 0, x1: CARD_SIZES[size].width, y1: CARD_SIZES[size].height }
}

function expectClean(d: Drawing, layout: CardLayout, size: CardSize, what: string) {
  const box = boundsOf(layout, size)
  expect(outside(d.texts, box), `${what}: outside the card`).toEqual([])
  expect(overlaps(d.texts), `${what}: text over text`).toEqual([])
  expect(all(d).join('\n'), what).not.toMatch(/NaN|null|undefined|Infinity/)
  for (const t of d.texts) expect(t.text.trim(), `${what}: empty text`).not.toBe('')
}

// ---------- every font, layout and size ----------

describe('drawPlayerCard: each font, layout and size (T10.7a)', () => {
  for (const font of CARD_FONT_IDS) {
    for (const look of LOOKS) {
      for (const size of SIZES) {
        it(`${font}, ${look}, ${size}: nothing outside the card, no text over text, the W–L in the picked font`, async () => {
          const layout = setFont(picked(look), font)
          for (const [what, data] of [
            ['plain', PLAIN],
            ['24 characters with ñ, 10–12', LONG],
            ['0–0, no title', NEW],
            ['a cut five-word name, one game', CUT],
          ] as const) {
            const d = await draw(size, layout, data)
            expectClean(d, layout, size, what)
            onceCut(d, data.name)
            const { font: drawn } = once(d, data.record)
            expect(faceOf(drawn), what).toBe(faceOf(CARD_FONTS[font].family))
            expect(/\bitalic\b/.test(drawn), `${what}: ${drawn}`).toBe(font === 'speed')
            if (font === 'wide' || font === 'speed') expect(drawn, what).toMatch(/\b800\b/)
            // A face that didn't load falls back to one that did.
            expect(drawn.split(',').length, `a fallback in ${drawn}`).toBeGreaterThan(1)
            expect(faceOf(once(d, share.footer).font), `${what}: the link stays DM Sans`).toBe('DM Sans')
          }
        })
      }
    }
  }

  it('draws Big score in Stadium when no layout is given', async () => {
    for (const size of SIZES) expect((await draw(size, undefined)).log).toEqual((await draw(size, defaultLayout())).log)
  })

  it('Big score is the biggest thing on the card: the W–L is larger there than on Tiles or Strip, and than any other text', async () => {
    for (const size of SIZES) {
      const d = await draw(size, defaultLayout())
      const big = once(d, PLAIN.record)
      for (const t of d.texts) if (t !== big) expect(t.px, t.text).toBeLessThan(big.px)
      for (const look of ['tiles', 'strip'] as const) expect(once(await draw(size, picked(look)), PLAIN.record).px, look).toBeLessThan(big.px)
    }
  })

  it('draws the three layouts and the four fonts differently', async () => {
    const logs = new Set<string>()
    for (const look of LOOKS) for (const font of CARD_FONT_IDS) logs.add((await draw('post', setFont(picked(look), font))).log.join('\n'))
    expect(logs.size).toBe(12)
  })
})

// ---------- what is on it ----------

/** What each part draws, on the layouts that have it. */
const PART_TEXTS: Record<Exclude<CardPartId, 'results'>, string[]> = {
  name: [PLAIN.name],
  winRate: [share.winRateLabel, '75%'],
  streak: [share.streakLabel],
  diff: [share.points, PLAIN.diff],
  title: [PLAIN.title],
  date: [PLAIN.date],
}
const TEXT_PARTS = Object.keys(PART_TEXTS) as (keyof typeof PART_TEXTS)[]

describe('drawPlayerCard: the parts (T10.7a)', () => {
  for (const look of LOOKS) {
    it(`${look}: draws its own parts and none of the others`, async () => {
      const d = await draw('story', picked(look))
      for (const part of TEXT_PARTS) {
        const own = (LOOK_PARTS[look] as readonly CardPartId[]).includes(part)
        for (const text of PART_TEXTS[part]) expect(has(d, text), `${part}: ${text}`).toBe(own)
      }
      if (look !== 'strip') expect(d.texts.some((t) => /^5\b/.test(t.text)), 'the streak’s number').toBe(true)
    })

    it(`${look}: a hidden part isn’t drawn, and the rest is`, async () => {
      const shown = LOOK_PARTS[look] as readonly CardPartId[]
      for (const hidden of shown) {
        const layout = showPart(picked(look), hidden, false)
        const d = await draw('post', layout)
        expectClean(d, layout, 'post', `${hidden} hidden`)
        for (const part of TEXT_PARTS.filter((p) => shown.includes(p))) {
          for (const text of PART_TEXTS[part]) expect(has(d, text), `${hidden} hidden: ${text}`).toBe(part !== hidden)
        }
        once(d, PLAIN.record)
      }
    })

    it(`${look}: with everything hidden the W–L, the logo and the link are still there`, async () => {
      for (const size of SIZES) {
        const layout = CARD_PARTS.reduce((l, p) => showPart(l, p, false), picked(look))
        const d = await draw(size, layout)
        expectClean(d, layout, size, size)
        for (const text of [PLAIN.record, share.footer, 'km']) once(d, text)
        for (const part of TEXT_PARTS) for (const text of PART_TEXTS[part]) expect(has(d, text), text).toBe(false)
        expect(dots(d).length, 'no row of dots').toBeLessThan(2)
      }
    })
  }

  it('never says the place, or "plotline" as a word (T8.7c)', async () => {
    for (const look of LOOKS) {
      const d = await draw('story', picked(look))
      expect(has(d, 'of 14'), look).toBe(false)
      expect(all(d).some((t) => /^2nd\b/.test(t)), look).toBe(false)
      expect(all(d), look).not.toContain(paddleStack.tv.brand)
    }
  })

  it('a Winner only card has no +/−, and the card closes up around it', async () => {
    // The dialog hides the part (ShareCardDialog.t93.test.tsx).
    for (const look of ['big', 'tiles'] as const) {
      for (const size of SIZES) {
        const layout = showPart(picked(look), 'diff', false)
        const d = await draw(size, layout, { ...LONG, diff: '0' })
        expectClean(d, layout, size, `${look} ${size}`)
        expect(all(d)).not.toContain(share.points)
        expect(all(d)).not.toContain('0')
      }
    }
  })

  it('a session with no title has no line for it, nor the standings’ heading', async () => {
    for (const look of LOOKS) {
      const d = await draw('story', picked(look), NEW)
      expect(has(d, share.defaultTitle), look).toBe(false)
      once(d, share.footer)
    }
  })

  it('a player with no games yet has "—" for a win rate', async () => {
    for (const look of ['big', 'tiles'] as const) {
      const d = await draw('story', picked(look), NEW)
      expect(all(d), look).toContain('—')
      expect(has(d, '%'), look).toBe(false)
    }
  })
})

// ---------- the last games ----------

describe('drawPlayerCard: the row of dots (T10.7a)', () => {
  for (const look of LOOKS) {
    it(`${look}: a dot for each of the last games, inside the card and clear of the text`, async () => {
      for (const size of SIZES) {
        for (const results of [PLAIN.results, PLAIN.results.slice(0, 3)]) {
          const d = await draw(size, picked(look), playerData({ results, games: results.length }))
          const row = dots(d)
          expect(row, `${size}, ${results.length} games`).toHaveLength(results.length)
          const box = boundsOf(picked(look), size)
          for (const { x, y, r } of row) {
            expect(x - r, 'left').toBeGreaterThanOrEqual(box.x0)
            expect(x + r, 'right').toBeLessThanOrEqual(box.x1)
            expect(y - r, 'top').toBeGreaterThanOrEqual(box.y0)
            expect(y + r, 'bottom').toBeLessThanOrEqual(box.y1)
            const under = d.texts.filter((t) => t.text.length > 1 && t.x0 < x + r && t.x1 > x - r && t.y0 < y + r && t.y1 > y - r)
            expect(under.map((t) => t.text), 'text on a dot').toEqual([])
          }
        }
      }
    })

    it(`${look}: a win and a loss don’t look the same, and the order shows`, async () => {
      const three = async (results: ('W' | 'L')[]) => (await draw('story', picked(look), playerData({ results, games: 3 }))).log.join('\n')
      const logs = [await three(['W', 'L', 'L']), await three(['L', 'L', 'W']), await three(['W', 'W', 'W'])]
      expect(new Set(logs).size).toBe(3)
    })
  }

  it('is labelled "Wins and losses" on Big score', async () => {
    once(await draw('story', defaultLayout()), share.results)
  })

  it('on Tiles that is the W–L’s label, and the dots have their own', async () => {
    const d = await draw('story', picked('tiles'))
    once(d, share.results)
    once(d, share.lastGames)
  })

  it('says "Last 8 games" when there were more', async () => {
    for (const look of ['big', 'tiles'] as const) {
      const d = await draw('post', picked(look), LONG)
      once(d, share.lastResults(8))
      expect(dots(d), look).toHaveLength(8)
      expect(all(d), look).not.toContain(share.lastGames)
      expect(all(d).filter((t) => t === share.results), look).toHaveLength(look === 'tiles' ? 1 : 0)
      // Eight games are all of them.
      expect(all(await draw('post', picked(look), PLAIN)), look).not.toContain(share.lastResults(8))
    }
  })

  it('says "No games yet" with none', async () => {
    for (const look of ['big', 'tiles'] as const) once(await draw('story', picked(look), NEW), share.noResults)
  })

  it('has no label on Strip', async () => {
    for (const data of [PLAIN, LONG, NEW]) {
      const d = await draw('story', picked('strip'), data)
      for (const label of [share.results, share.lastGames, share.lastResults(8)]) expect(all(d)).not.toContain(label)
    }
  })

  it('goes with its label when it’s hidden', async () => {
    const big = await draw('story', showPart(defaultLayout(), 'results', false))
    const tiles = await draw('story', showPart(picked('tiles'), 'results', false))
    expect(all(big)).not.toContain(share.results)
    expect(all(tiles)).not.toContain(share.lastGames)
    for (const d of [big, tiles]) expect(dots(d).length).toBeLessThan(2)
  })
})

// ---------- moved and resized ----------

describe('drawPlayerCard: Tiles and Strip where they were dragged (T10.7a)', () => {
  it.each(SIZES)('a card left on the bottom edge of a %s, then made taller, is drawn whole, and goes back when it is short again (T10.7b)', async (size) => {
    const left = moveCard(showPart(picked('tiles'), 'name', false), size, 0, 5000)
    const taller = showPart(left, 'name', true)
    const { y, h } = cardBox(taller, size)!
    expect(y + h).toBeLessThanOrEqual(CARD_SIZES[size].height + 0.5)
    expectClean(await draw(size, taller, LONG), taller, size, 'with the name')
    expect((await draw(size, showPart(taller, 'name', false), LONG)).log).toEqual((await draw(size, left, LONG)).log)
  })

  for (const look of ['tiles', 'strip'] as const) {
    for (const size of SIZES) {
      it(`${look}, ${size}: clean at its smallest and largest, in each corner and in each font`, async () => {
        for (const font of CARD_FONT_IDS) {
          for (const scale of [MIN_SCALE, MAX_SCALE[look]]) {
            for (const [dx, dy] of [
              [-5000, -5000],
              [5000, 5000],
            ]) {
              const layout = moveCard(resizeCard(setFont(picked(look), font), size, scale), size, dx, dy)
              expectClean(await draw(size, layout, LONG), layout, size, `${font} at ${scale}, ${dx}`)
            }
          }
        }
      })

      it(`${look}, ${size}: everything moves with the card and shrinks with it`, async () => {
        const start = resizeCard(picked(look), size, MIN_SCALE)
        const moved = moveCard(start, size, cardBox(start, size)!.x > 100 ? -40 : 40, cardBox(start, size)!.y > 100 ? -60 : 60)
        const [dx, dy] = [cardBox(moved, size)!.x - cardBox(start, size)!.x, cardBox(moved, size)!.y - cardBox(start, size)!.y]
        expect(Math.abs(dy)).toBeCloseTo(60, 3)
        const [a, b] = [await draw(size, start), await draw(size, moved)]
        expect(all(b)).toEqual(all(a))
        a.texts.forEach((t, i) => {
          expect(b.texts[i].x0 - t.x0, `${t.text} across`).toBeCloseTo(dx, 1)
          expect(b.texts[i].y0 - t.y0, `${t.text} down`).toBeCloseTo(dy, 1)
        })
        const full = await draw(size, picked(look))
        expect(once(a, PLAIN.record).px / once(full, PLAIN.record).px).toBeCloseTo(MIN_SCALE, 1)
      })
    }
  }
})

// ---------- contrast ----------

describe('drawPlayerCard: small text reads on every background (T10.7a: 4.5:1 or more)', () => {
  for (const { id } of BACKGROUNDS) {
    it(`${id}: on every layout and size`, async () => {
      for (const look of LOOKS) {
        for (const size of SIZES) {
          for (const data of [PLAIN, NEW]) expect(faint(await draw(size, picked(look), data, { kind: 'builtin', id })), `${look} ${size}`).toEqual([])
        }
      }
    })
  }

  it('a photo, however bright and not darkened: Tiles and Strip stand on solid panels', async () => {
    const photo: CardBackground = { kind: 'photo', image: { width: 3000, height: 2000 } as unknown as CanvasImageSource }
    for (const look of ['tiles', 'strip'] as const) {
      for (const size of SIZES) {
        const d = await draw(size, picked(look), PLAIN, photo, 0)
        expect(d.layers.some((l) => l.colours.length === 2), 'the photo is drawn').toBe(true)
        expect(faint(d), `${look} ${size}`).toEqual([])
      }
    }
  })
})
