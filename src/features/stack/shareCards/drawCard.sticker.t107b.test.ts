// T10.7b Share cards, the Sticker (TASKS.md Milestone 10, the user's call, 2026-12-23): "the card as a PNG with a clear
// background to put over a photo in Instagram". Acceptance: "the sticker's clear corners". Plan: "drawn on a clear canvas
// of `STICKER_SIZE` 1000 × 820, not the story's size …: the card alone, tilted 4°, in the picked court's colours and
// font, with the name, the W–L, the dots, `winsPercent(n)` "83% wins", the logo and the link. Its corners are clear; the
// photo isn't on it."
//
// Contract: `drawPlayerCard(data, { size, background, darkness, layout })` with `layout.look` `'sticker'`; `size` doesn't
// matter. As on the other layouts (T10.7a), each text is drawn whole with one `fillText`, cut with "…" when it can't fit;
// the dots are circles in one row; colours are hex or rgb(); shapes are drawn on the canvas's own context (no Path2D, no
// second canvas). The checkerboard is the preview's, in CSS: nothing of it may be in the PNG.
//
// The fake canvas follows the transform and measures text with the real fonts' metrics, as in drawCard.layout.test.ts.
// The card is tilted, so boxes are compared in the card's own frame: every point turned back by the texts' angle.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { BACKGROUNDS, CARD_THEMES, type BackgroundId, type CardBackground } from './backgrounds'
import type { CardSize, PlayerCardData } from './cardData'
import { CARD_FONT_IDS, CARD_FONTS } from './cardFonts'
import { STICKER_SIZE, drawPlayerCard } from './drawCard'
import { LOOK_PARTS, defaultLayout, setFont, setLook, showPart, type CardLayout, type CardPartId } from './layout'

vi.mock('../fonts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../fonts')>()), loadCardFonts: vi.fn(() => Promise.resolve()) }))

const { share } = paddleStack
const [W, H] = [1000, 820]

// ---------- a canvas that remembers what was drawn where ----------

/** In ems. `top` is capitals, digits and tall letters; `tail` is g, y, commas. */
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
}
const FACES: Record<string, Metrics> = {
  Anton: { digit: 0.494, one: 0.331, upper: 0.475, lower: 0.485, narrow: 0.27, wide: 0.74, space: 0.234, dash: 0.32, top: 0.92, accent: 1.07, tail: 0.13 },
  Unbounded: { digit: 0.86, one: 0.536, upper: 0.9, lower: 0.79, narrow: 0.4, wide: 1.25, space: 0.242, dash: 0.66, top: 0.84, accent: 0.99, tail: 0.18 },
  Kanit: { digit: 0.57, one: 0.383, upper: 0.66, lower: 0.6, narrow: 0.36, wide: 0.83, space: 0.205, dash: 0.54, top: 0.69, accent: 0.86, tail: 0.24 },
  'Permanent Marker': { digit: 0.58, one: 0.322, upper: 0.66, lower: 0.55, narrow: 0.45, wide: 0.88, space: 0.37, dash: 0.59, top: 0.76, accent: 0.99, tail: 0.18 },
  'DM Sans': { digit: 0.61, one: 0.35, upper: 0.66, lower: 0.59, narrow: 0.28, wide: 0.92, space: 0.25, dash: 0.69, top: 0.73, accent: 0.88, tail: 0.23 },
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
  return { w, up: (/[ÁÉÍÓÚÑ]/.test(text) ? m.accent : m.top) * px, down: (/[gjpqyQ,;()/]/.test(text) ? m.tail : 0.02) * px }
}

type M = [number, number, number, number, number, number]
type Pt = [number, number]
type Rgba = [number, number, number, number]
interface Text {
  text: string
  font: string
  px: number
  colour: Rgba
  /** Its four corners on the canvas. */
  pts: Pt[]
  /** Its angle, in degrees. */
  angle: number
  /** How many layers were painted before it. */
  under: number
}
interface Layer {
  shapes: Pt[][]
  colours: Rgba[]
}
interface Drawing {
  canvas: HTMLCanvasElement
  texts: Text[]
  layers: Layer[]
  /** Points a line was drawn through. */
  lines: Pt[]
  circles: { x: number; y: number; r: number }[]
  images: number
  types: string[]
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
  const out: Drawing = { canvas, texts: [], layers: [], lines: [], circles: [], images: 0, types: [], log: [] }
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
    return (typeof style === 'string' ? [style] : (style.stops ?? [])).map(rgba).map(([r, g, b, a]): Rgba => [r, g, b, a * Number(state.globalAlpha)])
  }
  const corners = (x: number, y: number, w: number, h: number): Pt[] => [apply(m, x, y), apply(m, x + w, y), apply(m, x + w, y + h), apply(m, x, y + h)]
  const add = (...pts: Pt[]) => {
    if (path.length === 0) path.push([])
    path[path.length - 1].push(...pts)
  }
  const layer = (shapes: Pt[][]) => {
    out.layers.push({ shapes, colours: paints() })
    out.log.push(`fill ${JSON.stringify(shapes)} ${JSON.stringify(paints())}`)
  }
  const ellipse = (x: number, y: number, rx: number, ry: number, from: number, to: number) => {
    if (Math.abs(to - from) > 6) {
      const [cx, cy] = apply(m, x, y)
      out.circles.push({ x: cx, y: cy, r: ((rx + ry) / 2) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) })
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
    fill: () => layer(path.map((s) => [...s])),
    stroke: () => {
      out.lines.push(...path.flat())
      out.log.push(`stroke ${JSON.stringify(path)} ${String(state.strokeStyle)} ${String(state.lineWidth)}`)
    },
    fillRect: (x: number, y: number, w: number, h: number) => layer([corners(x, y, w, h)]),
    strokeRect: (x: number, y: number, w: number, h: number) => out.lines.push(...corners(x, y, w, h)),
    drawImage: () => (out.images += 1),
    measureText: (text: string) => {
      const { w, up, down } = measure(text, String(state.font), spacing())
      const align = String(state.textAlign)
      const left = align === 'center' ? w / 2 : align === 'right' || align === 'end' ? w : 0
      return { width: w, actualBoundingBoxLeft: left, actualBoundingBoxRight: w - left, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down }
    },
    fillText: (text: string, x: number, y: number) => {
      if (state.textBaseline !== 'alphabetic') throw new Error(`"${text}": this canvas reads text on its baseline`)
      const font = String(state.font)
      const { w, up, down } = measure(String(text), font, spacing())
      const align = String(state.textAlign)
      const left = align === 'center' ? x - w / 2 : align === 'right' || align === 'end' ? x - w : x
      const colours = paints()
      expect(colours, `"${text}" in one plain colour`).toHaveLength(1)
      out.texts.push({
        text: String(text),
        font,
        px: pxOf(font) * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])),
        colour: colours[0],
        pts: corners(left, y - up, w, up + down),
        angle: (Math.atan2(m[1], m[0]) * 180) / Math.PI,
        under: out.layers.length,
      })
      out.log.push(`text ${text} ${font} ${JSON.stringify(corners(left, y - up, w, up + down))} ${JSON.stringify(colours)}`)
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
  Object.defineProperty(canvas, 'toBlob', {
    value: (cb: BlobCallback, type = '') => {
      out.types.push(type)
      cb(new Blob(['png'], { type: 'image/png' }))
    },
  })
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, o?: ElementCreationOptions) =>
    tag.toLowerCase() === 'canvas' ? canvas : realCreate(tag, o)) as typeof document.createElement)
  return out
}

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------- reading a drawing ----------

/** Ray casting. */
const inShape = (shape: Pt[], x: number, y: number) =>
  shape.reduce((inside, [ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length]
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !inside : inside
  }, false)
const covers = (l: Layer, x: number, y: number) => l.colours.some((c) => c[3] > 0) && l.shapes.some((s) => inShape(s, x, y))

const areaOf = (s: Pt[]) => Math.abs(s.reduce((sum, [ax, ay], i) => sum + ax * s[(i + 1) % s.length][1] - s[(i + 1) % s.length][0] * ay, 0)) / 2
/** The card: the largest shape on the canvas. */
const panelOf = (d: Drawing) => d.layers.flatMap((l) => l.shapes).sort((a, b) => areaOf(b) - areaOf(a))[0]

/** A point in the card's own frame, for a card at this angle. */
const upright = ([x, y]: Pt, angle: number): Pt => {
  const r = (-angle * Math.PI) / 180
  return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]
}
const boxOf = (t: Text) => {
  const pts = t.pts.map((p) => upright(p, t.angle))
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }
}

/** Pairs of texts that touch (the logo's "km" is part of the logo). */
function overlaps(texts: Text[]): string[] {
  const list = texts.filter((t) => t.text !== 'km').map((t) => ({ text: t.text, ...boxOf(t) }))
  return list.flatMap((a, i) =>
    list
      .slice(i + 1)
      .filter((b) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1)
      .map((b) => `"${a.text}" × "${b.text}"`),
  )
}

const over = (top: Rgba, base: number[]) => base.map((v, i) => top[i] * top[3] + v * (1 - top[3]))
const light = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** The lowest contrast of a text with the card under it, on a white photo and on a black one, over its whole box. */
function contrastOf(d: Drawing, t: Text): number {
  let worst = Infinity
  const [a, b, , e] = t.pts
  for (const u of [0.04, 0.5, 0.96]) {
    for (const v of [0.08, 0.5, 0.92]) {
      const [x, y] = [a[0] + (b[0] - a[0]) * u + (e[0] - a[0]) * v, a[1] + (b[1] - a[1]) * u + (e[1] - a[1]) * v]
      for (const photo of [255, 0]) {
        let bases: number[][] = [[photo, photo, photo]]
        for (const l of d.layers.slice(0, t.under)) if (covers(l, x, y)) bases = bases.flatMap((base) => l.colours.map((c) => over(c, base)))
        for (const base of bases) {
          const [p, q] = [light(over(t.colour, base)), light(base)]
          worst = Math.min(worst, (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05))
        }
      }
    }
  }
  return worst
}
/** Small text: DM Sans, or anything under 48 pixels. */
const faint = (d: Drawing) =>
  d.texts
    .filter((t) => t.text !== 'km' && (faceOf(t.font) === 'DM Sans' || t.px < 48))
    .filter((t) => contrastOf(d, t) < 4.5)
    .map((t) => `"${t.text}" ${contrastOf(d, t).toFixed(2)}`)

/** The row of dots, in the card's own frame: the circles at one height (the logo's four aren't). */
function dots(d: Drawing) {
  const angle = d.texts[0].angle
  const all = d.circles.map(({ x, y, r }) => ({ x: upright([x, y], angle)[0], y: upright([x, y], angle)[1], r }))
  const rows = all.map((c) => all.filter((o, i) => Math.abs(o.y - c.y) < 1 && all.findIndex((p) => Math.abs(p.x - o.x) < 1 && Math.abs(p.y - o.y) < 1) === i))
  return rows.sort((a, b) => b.length - a.length)[0] ?? []
}

const all = (d: Drawing) => d.texts.map((t) => t.text)
function once(d: Drawing, text: string): Text {
  const found = d.texts.filter((t) => t.text === text)
  expect(found, `"${text}" drawn once in ${JSON.stringify(all(d))}`).toHaveLength(1)
  return found[0]
}
/** A name, whole or cut with "…". */
function onceCut(d: Drawing, text: string): Text {
  const found = d.texts.filter((t) => t.text === text || (t.text.endsWith('…') && t.text.length > 4 && text.startsWith(t.text.slice(0, -1).trimEnd())))
  expect(found, `"${text}" drawn once in ${JSON.stringify(all(d))}`).toHaveLength(1)
  return found[0]
}

function expectClean(d: Drawing, what: string) {
  const panel = panelOf(d)
  const outside = d.texts.filter((t) => !t.pts.every(([x, y]) => inShape(panel, x, y))).map((t) => `"${t.text}"`)
  expect(outside, `${what}: text outside the card`).toEqual([])
  expect(overlaps(d.texts), `${what}: text over text`).toEqual([])
  expect(all(d).join('\n'), what).not.toMatch(/NaN|null|undefined|Infinity/)
  for (const t of d.texts) expect(t.text.trim(), `${what}: empty text`).not.toBe('')
}

/** Nothing is painted in the canvas's corners, and the card isn't cut off by its edges. */
function expectClear(d: Drawing, what: string) {
  for (const [x, y] of [
    [2, 2],
    [W - 2, 2],
    [2, H - 2],
    [W - 2, H - 2],
  ]) {
    expect(d.layers.filter((l) => covers(l, x, y)), `${what}: painted at ${x}, ${y}`).toEqual([])
  }
  const off = [...d.layers.filter((l) => l.colours.some((c) => c[3] > 0)).flatMap((l) => l.shapes.flat()), ...d.lines].filter(([x, y]) => x < 0 || y < 0 || x > W || y > H)
  expect(off, `${what}: off the canvas`).toEqual([])
}

// ---------- data ----------

const playerData = (over: Partial<PlayerCardData> = {}): PlayerCardData => ({
  name: 'Andrew Santos',
  place: 2,
  of: 14,
  wins: 5,
  losses: 1,
  games: 6,
  record: '5–1',
  winRate: 83,
  streak: 4,
  diff: '+23',
  title: 'Saturday open play',
  date: 'Wed, 23 Dec 2026',
  footer: share.footer,
  results: ['W', 'L', 'W', 'W', 'W', 'W'],
  ...over,
})
const PLAIN = playerData()
/** 24 characters, wide letters and an ñ; 10–12; eight dots. */
const LONG = playerData({ name: 'Maximo Wenceslao Mañalac', wins: 10, losses: 12, games: 22, record: '10–12', winRate: 45, results: ['W', 'L', 'W', 'W', 'L', 'W', 'L', 'L'] })
/** No game scored yet. */
const NEW = playerData({ name: 'María Concepción Peña Ng', wins: 0, losses: 0, games: 0, record: '0–0', winRate: null, streak: 0, diff: '0', title: '', results: [] })
/** Five words, cut by the card's data, after one game. */
const CUT = playerData({ name: 'Maria Clara de los Sant…', wins: 1, losses: 0, games: 1, record: '1–0', winRate: 100, streak: 1, diff: '+2', results: ['W'] })

const CLAY: CardBackground = { kind: 'builtin', id: 'clay' }
const PHOTO: CardBackground = { kind: 'photo', image: { width: 3000, height: 2000 } as unknown as CanvasImageSource }
const sticker = () => setLook(defaultLayout(), 'sticker')

async function draw(data = PLAIN, layout: CardLayout = sticker(), background = CLAY, size: CardSize = 'story') {
  const d = fakeCanvas()
  await drawPlayerCard(data, { size, background, darkness: 50, layout })
  vi.mocked(document.createElement).mockRestore()
  // Every test here is about the Sticker, so none may pass on another layout drawn in its place.
  expect([d.canvas.width, d.canvas.height], 'the Sticker’s own canvas').toEqual([W, H])
  return d
}

// ---------- the tests ----------

describe('drawPlayerCard: the Sticker’s canvas (T10.7b)', () => {
  it('is 1000 × 820, whether Story or Post was picked, and saved as a PNG, which keeps it clear', async () => {
    expect(STICKER_SIZE).toEqual({ width: W, height: H })
    const [story, post] = [await draw(), await draw(PLAIN, sticker(), CLAY, 'post')]
    for (const d of [story, post]) expect(d.types).toEqual(['image/png'])
    expect(post.log).toEqual(story.log)
  })

  it('is clear around the card: nothing in the corners, and no edge cuts the card off', async () => {
    for (const { id } of BACKGROUNDS) expectClear(await draw(LONG, sticker(), { kind: 'builtin', id }), id)
  })

  it('never has the photo on it', async () => {
    const d = await draw(PLAIN, sticker(), PHOTO)
    expect(d.images).toBe(0)
    expectClear(d, 'a photo picked')
    expectClean(d, 'a photo picked')
    once(d, PLAIN.record)
  })

  it('is tilted by 4°, everything on it the same way', async () => {
    const d = await draw()
    expect(d.texts.length).toBeGreaterThan(3)
    for (const t of d.texts) expect(Math.abs(t.angle), t.text).toBeCloseTo(4, 3)
    expect(new Set(d.texts.map((t) => t.angle.toFixed(3))).size).toBe(1)
  })
})

describe('drawPlayerCard: what is on the Sticker (T10.7b)', () => {
  for (const font of CARD_FONT_IDS) {
    it(`${font}: whole and with no text over text, for short and hard names, with the W–L in that font`, async () => {
      for (const [what, data] of [
        ['plain', PLAIN],
        ['24 characters with ñ, 10–12', LONG],
        ['0–0', NEW],
        ['a cut five-word name, one game', CUT],
      ] as const) {
        const d = await draw(data, setFont(sticker(), font))
        expectClear(d, what)
        expectClean(d, what)
        onceCut(d, data.name)
        const { font: drawn } = once(d, data.record)
        expect(faceOf(drawn), what).toBe(faceOf(CARD_FONTS[font].family))
        expect(/\bitalic\b/.test(drawn), `${what}: ${drawn}`).toBe(font === 'speed')
        expect(faceOf(once(d, share.footer).font), `${what}: the link stays DM Sans`).toBe('DM Sans')
      }
    })
  }

  it('has the name, the W–L, "83% wins", the logo and the link, and nothing else of the card', async () => {
    const d = await draw()
    for (const text of [PLAIN.name, PLAIN.record, share.winsPercent(83), 'km', share.footer]) once(d, text)
    for (const text of [PLAIN.title, PLAIN.date, PLAIN.diff, share.points, share.streakLabel]) expect(all(d), text).not.toContain(text)
  })

  it('says no win rate before the first game', async () => {
    expect(all(await draw(NEW)).join('\n')).not.toMatch(/%/)
  })

  it('has a dot for each of the last games, on the card and clear of the text', async () => {
    for (const [data, n] of [
      [PLAIN, 6],
      [LONG, 8],
    ] as const) {
      const d = await draw(data)
      const row = dots(d)
      expect(row).toHaveLength(n)
      const angle = d.texts[0].angle
      const panel = panelOf(d).map((p) => upright(p, angle))
      for (const { x, y, r } of row) {
        for (const [px, py] of [[x - r, y], [x + r, y], [x, y - r], [x, y + r]]) expect(inShape(panel, px, py), 'on the card').toBe(true)
        const hit = d.texts.filter((t) => t.text !== 'km').filter((t) => {
          const b = boxOf(t)
          return b.x0 < x + r && b.x1 > x - r && b.y0 < y + r && b.y1 > y - r
        })
        expect(hit.map((t) => t.text), 'text on a dot').toEqual([])
      }
    }
  })

  it('shows a win and a loss apart, and their order', async () => {
    const three = async (results: ('W' | 'L')[]) => (await draw(playerData({ results, games: 3 }))).log.join('\n')
    expect(new Set([await three(['W', 'L', 'L']), await three(['L', 'L', 'W']), await three(['W', 'W', 'W'])]).size).toBe(3)
  })

  it('a hidden part isn’t drawn, and the rest is', async () => {
    const texts: Partial<Record<CardPartId, string>> = { name: PLAIN.name, winRate: share.winsPercent(83) }
    for (const hidden of LOOK_PARTS.sticker) {
      const d = await draw(PLAIN, showPart(sticker(), hidden, false))
      expectClear(d, `${hidden} hidden`)
      expectClean(d, `${hidden} hidden`)
      for (const [part, text] of Object.entries(texts)) expect(all(d).includes(text), `${hidden} hidden: ${text}`).toBe(part !== hidden)
      if (hidden === 'results') expect(dots(d).length).toBeLessThan(2)
      else expect(dots(d)).toHaveLength(6)
      once(d, PLAIN.record)
    }
  })

  it('with everything hidden the W–L, the logo and the link are still there', async () => {
    const d = await draw(PLAIN, LOOK_PARTS.sticker.reduce((l, p) => showPart(l, p, false), sticker()))
    expectClean(d, 'all hidden')
    for (const text of [PLAIN.record, 'km', share.footer]) once(d, text)
    expect(all(d)).toHaveLength(3)
  })
})

describe('drawPlayerCard: the Sticker’s colours (T10.7b)', () => {
  it('stands on the picked court’s colours, each court its own', async () => {
    const logs = new Set<string>()
    for (const { id } of BACKGROUNDS) {
      const d = await draw(PLAIN, sticker(), { kind: 'builtin', id })
      const name = once(d, PLAIN.name)
      const [x, y] = [(name.pts[0][0] + name.pts[2][0]) / 2, (name.pts[0][1] + name.pts[2][1]) / 2]
      const under = d.layers.slice(0, name.under).filter((l) => covers(l, x, y)).at(-1)
      const { bg, court } = CARD_THEMES[id as BackgroundId]
      expect([rgba(bg), rgba(court)], `${id}: under the name`).toContainEqual(under?.colours[0])
      logs.add(d.log.join('\n'))
    }
    expect(logs.size).toBe(BACKGROUNDS.length)
  })

  it('small text reads at 4.5:1 or more on every court, whatever photo it is put on', async () => {
    for (const { id } of BACKGROUNDS) {
      for (const data of [PLAIN, LONG, NEW]) expect(faint(await draw(data, sticker(), { kind: 'builtin', id })), id).toEqual([])
    }
    expect(faint(await draw(PLAIN, sticker(), PHOTO)), 'a photo picked').toEqual([])
  })
})

describe('the canvas these tests read (T10.7b)', () => {
  it('sees a painted corner, a card cut off, text off the card, text on text and faint text', () => {
    const d = fakeCanvas()
    const ctx = d.canvas.getContext('2d')!
    ctx.translate(W / 2, H / 2)
    ctx.rotate((-4 * Math.PI) / 180)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(-450, -360, 900, 720)
    expectClear(d, 'a tilted card')
    ctx.fillStyle = '#000000'
    ctx.font = "500 40px 'DM Sans', sans-serif"
    ctx.fillText('one', -400, 0)
    ctx.fillText('two', 0, 60)
    expectClean(d, 'two texts')
    expect(d.texts[0].angle).toBeCloseTo(-4, 6)
    expect(faint(d)).toEqual([])
    ctx.fillStyle = '#999999'
    ctx.fillText('three', -390, 10)
    expect(overlaps(d.texts)).toEqual(['"one" × "three"'])
    expect(faint(d)).toHaveLength(1)
    ctx.fillText('four', 440, 0)
    expect(() => expectClean(d, 'off the card')).toThrow(/outside the card/)
    ctx.fillRect(-460, -450, 900, 720)
    expect(() => expectClear(d, 'cut off')).toThrow(/off the canvas/)
    ctx.resetTransform()
    ctx.fillRect(0, 0, W, H)
    expect(() => expectClear(d, 'a background')).toThrow(/painted at 2, 2/)
  })
})
