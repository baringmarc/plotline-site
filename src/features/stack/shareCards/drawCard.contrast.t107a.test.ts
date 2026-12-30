// T10.7a Share cards, round 1 review: contrast where the text really stands. Acceptance: "small text at 4.5:1 or more on
// every background". drawCard.layout.test.ts and drawCard.group.test.ts read one line through a text's middle, leave
// out the court's lines and take a gradient by its stops. Here every small text is read over its whole height, from the
// top of its letters to the baseline, and all along its width, against:
// - the organizer's photo, white all over (the worst one for light text), not darkened and at the default darkness;
// - each drawn court, with its lines as layers under the text;
// - gradients at the colour they have at that point.
// The names on the podium count too, whatever their size.
//
// The fake canvas: colours must be hex or rgb(), shapes drawn on the context (no Path2D), gradients linear, no clip().
// A dashed line counts as a whole one.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { BACKGROUNDS, DEFAULT_DARKNESS, type CardBackground } from './backgrounds'
import { CARD_SIZES, groupPageCapacity, groupLayout, type CardSize, type GroupCardData, type GroupCardRow, type PlayerCardData } from './cardData'
import { CARD_FONT_IDS, type CardFontId } from './cardFonts'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import { defaultLayout, setLook, type CardLook } from './layout'

vi.mock('../fonts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../fonts')>()), loadCardFonts: vi.fn(() => Promise.resolve()) }))

const { share } = paddleStack

/** The layouts that fill a story or a post; the Sticker's contrast is in drawCard.sticker.t107b.test.ts (T10.7b). */
const LOOKS = ['big', 'tiles', 'strip'] as const

// ---------- a canvas that knows the colour under each point ----------

/** In ems: a letter's usual width, a tall letter's height and an accented capital's (drawCard.layout.test.ts has them all). */
const FACES: Record<string, { width: number; top: number; accent: number }> = {
  Anton: { width: 0.48, top: 0.92, accent: 1.07 },
  Unbounded: { width: 0.83, top: 0.84, accent: 0.99 },
  Kanit: { width: 0.6, top: 0.69, accent: 0.86 },
  'Permanent Marker': { width: 0.58, top: 0.76, accent: 0.99 },
  'DM Sans': { width: 0.58, top: 0.73, accent: 0.88 },
}
const faceOf = (font: string) =>
  Object.keys(FACES)
    .filter((f) => font.includes(f))
    .sort((a, b) => font.indexOf(a) - font.indexOf(b))[0] ?? 'DM Sans'
const pxOf = (font: string) => Number.parseFloat(font.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '10')

type M = [number, number, number, number, number, number]
type Pt = [number, number]
type Rgba = [number, number, number, number]
interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}
interface Layer extends Box {
  covers: (x: number, y: number) => boolean
  colourAt: (x: number, y: number) => Rgba
}
/** `y0` is the top of its letters, `y1` the baseline. */
interface Text extends Box {
  text: string
  font: string
  px: number
  colour: Rgba
  /** What was painted before it. */
  under: Layer[]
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
const unapply = (m: M, x: number, y: number): Pt => {
  const det = m[0] * m[3] - m[1] * m[2]
  const [dx, dy] = [x - m[4], y - m[5]]
  return [(m[3] * dx - m[2] * dy) / det, (m[0] * dy - m[1] * dx) / det]
}
const zoom = (m: M) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))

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

/** Ray casting. */
const inShape = (shape: Pt[], x: number, y: number) =>
  shape.reduce((inside, [ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length]
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !inside : inside
  }, false)

/** How far a point is from the line between two others. */
function distance([ax, ay]: Pt, [bx, by]: Pt, x: number, y: number) {
  const [dx, dy] = [bx - ax, by - ay]
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len))
  return Math.hypot(x - ax - t * dx, y - ay - t * dy)
}

const boundsOf = (shapes: Pt[][], more = 0): Box => {
  const pts = shapes.flat()
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
  return { x0: Math.min(...xs) - more, y0: Math.min(...ys) - more, x1: Math.max(...xs) + more, y1: Math.max(...ys) + more }
}

interface Gradient {
  line: [number, number, number, number]
  stops: { at: number; colour: Rgba }[]
}
/** A linear gradient's colour at a point of its own space. */
function gradientAt({ line: [x0, y0, x1, y1], stops }: Gradient, x: number, y: number): Rgba {
  const sorted = [...stops].sort((a, b) => a.at - b.at)
  const len = (x1 - x0) ** 2 + (y1 - y0) ** 2
  if (sorted.length === 0 || len === 0) return [0, 0, 0, 0]
  const t = ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / len
  const next = sorted.findIndex((s) => s.at >= t)
  if (next === -1) return sorted[sorted.length - 1].colour
  if (next === 0) return sorted[0].colour
  const [a, b] = [sorted[next - 1], sorted[next]]
  const k = b.at === a.at ? 1 : (t - a.at) / (b.at - a.at)
  return a.colour.map((v, i) => v + (b.colour[i] - v) * k) as Rgba
}

function fakeCanvas(): Text[] {
  const realCreate = document.createElement.bind(document)
  const canvas = realCreate('canvas') as HTMLCanvasElement
  const texts: Text[] = []
  const layers: Layer[] = []
  const state: Record<string | symbol, unknown> = {
    canvas,
    globalAlpha: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '10px sans-serif',
    textAlign: 'start',
    letterSpacing: '0px',
    lineWidth: 1,
  }
  let m: M = [1, 0, 0, 1, 0, 0]
  let path: Pt[][] = []
  const saved: { s: Record<string | symbol, unknown>; m: M }[] = []

  /** A fill or stroke style as it is now, by point of the card. */
  const paint = (style: unknown): Layer['colourAt'] => {
    const alpha = Number(state.globalAlpha)
    const faded = ([r, g, b, a]: Rgba): Rgba => [r, g, b, a * alpha]
    if (typeof style === 'string') {
      const colour = faded(rgba(style))
      return () => colour
    }
    const [g, at] = [style as Gradient, m]
    return (x, y) => faded(gradientAt(g, ...unapply(at, x, y)))
  }
  const filled = (shapes: Pt[][]) => {
    const kept = shapes.filter((s) => s.length > 2).map((s) => [...s])
    if (kept.length > 0) layers.push({ ...boundsOf(kept), covers: (x, y) => kept.some((s) => inShape(s, x, y)), colourAt: paint(state.fillStyle) })
  }
  const stroked = (shapes: Pt[][]) => {
    const kept = shapes.filter((s) => s.length > 1).map((s) => [...s])
    const half = (Number(state.lineWidth) * zoom(m)) / 2
    if (kept.length === 0) return
    layers.push({
      ...boundsOf(kept, half),
      covers: (x, y) => kept.some((s) => s.some((p, i) => i > 0 && distance(s[i - 1], p, x, y) <= half)),
      colourAt: paint(state.strokeStyle),
    })
  }
  const corners = (x: number, y: number, w: number, h: number): Pt[] => [apply(m, x, y), apply(m, x + w, y), apply(m, x + w, y + h), apply(m, x, y + h)]
  const closed = (pts: Pt[]) => [...pts, pts[0]]
  const add = (...pts: Pt[]) => {
    if (path.length === 0) path.push([])
    path[path.length - 1].push(...pts)
  }
  const ellipse = (x: number, y: number, rx: number, ry: number, from: number, to: number) =>
    add(...Array.from({ length: 13 }, (_, i) => apply(m, x + rx * Math.cos(from + ((to - from) * i) / 12), y + ry * Math.sin(from + ((to - from) * i) / 12))))
  const widthOf = (text: string) => {
    const font = String(state.font)
    return Array.from(text).length * (FACES[faceOf(font)].width * pxOf(font) + (Number.parseFloat(String(state.letterSpacing)) || 0))
  }
  const unread = (what: string) => () => {
    throw new Error(`${what} isn't read by this canvas`)
  }
  const fns: Record<string, (...a: never[]) => unknown> = {
    save: () => saved.push({ s: { ...state }, m }),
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
    rect: (x: number, y: number, w: number, h: number) => path.push(closed(corners(x, y, w, h)), []),
    roundRect: (x: number, y: number, w: number, h: number) => path.push(closed(corners(x, y, w, h)), []),
    closePath: () => {
      const last = path[path.length - 1]
      if (last?.length) path.push([...path.pop()!, last[0]], [last[0]])
    },
    fill: () => filled(path),
    stroke: () => stroked(path),
    fillRect: (x: number, y: number, w: number, h: number) => filled([corners(x, y, w, h)]),
    strokeRect: (x: number, y: number, w: number, h: number) => stroked([closed(corners(x, y, w, h))]),
    // The photo: white, wherever it's drawn.
    drawImage: (...a: number[]) => {
      const [x, y, w, h] = a.slice(-4)
      const shape = corners(x, y, w, h)
      layers.push({ ...boundsOf([shape]), covers: (px, py) => inShape(shape, px, py), colourAt: () => [255, 255, 255, 1] })
    },
    measureText: (text: string) => {
      const px = pxOf(String(state.font))
      return { width: widthOf(text), actualBoundingBoxAscent: FACES[faceOf(String(state.font))].top * px, actualBoundingBoxDescent: 0.2 * px }
    },
    fillText: (text: string, x: number, y: number) => {
      const font = String(state.font)
      const w = widthOf(text)
      const align = String(state.textAlign)
      const left = align === 'center' ? x - w / 2 : align === 'right' || align === 'end' ? x - w : x
      const face = FACES[faceOf(font)]
      const up = (/[ÁÉÍÓÚÑ]/.test(text) ? face.accent : face.top) * pxOf(font)
      if (state.textBaseline !== 'alphabetic') throw new Error(`"${text}": this canvas reads text on its baseline`)
      texts.push({ text, font, px: pxOf(font) * zoom(m), colour: paint(state.fillStyle)(x, y), under: [...layers], ...boundsOf([corners(left, y - up, w, up)]) })
    },
    createLinearGradient: (...line: number[]) => {
      const g: Gradient = { line: line as Gradient['line'], stops: [] }
      return Object.assign(g, { addColorStop: (at: number, c: string) => g.stops.push({ at, colour: rgba(c) }) })
    },
    createRadialGradient: unread('A radial gradient'),
    createConicGradient: unread('A conic gradient'),
    createPattern: unread('A pattern'),
    clip: unread('clip()'),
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
  return texts
}

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------- reading a drawing ----------

const over = (top: Rgba, base: number[]) => base.map((v, i) => top[i] * top[3] + v * (1 - top[3]))
const light = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: number[], b: number[]) => {
  const [x, y] = [light(a), light(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** Evenly from `a` to `b`, no more than `step` apart. */
const along = (a: number, b: number, step: number) => {
  const n = Math.max(1, Math.ceil((b - a) / step))
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)
}

/** The lowest contrast of a text with what is under it, anywhere on it, and how far down the card that is. */
function worst(t: Text): { ratio: number; y: number } {
  const under = t.under.filter((l) => l.x0 < t.x1 && l.x1 > t.x0 && l.y0 < t.y1 && l.y1 > t.y0)
  const found = { ratio: Infinity, y: 0 }
  // The court's lines are 15 px wide, so no point is far enough from the next to miss one. Half a pixel in from the edges.
  for (const y of along(t.y0 + 0.5, t.y1 - 0.5, 5)) {
    for (const x of along(t.x0 + 0.5, t.x1 - 0.5, 5)) {
      const base = under.reduce<number[]>((c, l) => (l.covers(x, y) ? over(l.colourAt(x, y), c) : c), [255, 255, 255])
      const ratio = contrast(over(t.colour, base), base)
      if (ratio < found.ratio) Object.assign(found, { ratio, y })
    }
  }
  return found
}

/** Small text: DM Sans, or anything under 48 card pixels (the logo's "km" is part of the logo). */
const isSmall = (t: Text) => t.text !== 'km' && (faceOf(t.font) === 'DM Sans' || t.px < 48)
const faint = (texts: Text[]) =>
  texts.flatMap((t) => {
    const { ratio, y } = worst(t)
    return ratio < 4.5 ? [`"${t.text}" ${ratio.toFixed(2)} at y ${Math.round(y)}`] : []
  })
/** The texts asked for, each of which has to be on the card. */
function pick(texts: Text[], wanted: string[]): Text[] {
  return wanted.map((text) => {
    const found = texts.filter((t) => t.text === text || (t.text.endsWith('…') && t.text.length > 4 && text.startsWith(t.text.slice(0, -1).trimEnd())))
    expect(found, `"${text}" in ${JSON.stringify(texts.map((t) => t.text))}`).toHaveLength(1)
    return found[0]
  })
}

// ---------- the cards ----------

const SIZES: CardSize[] = ['story', 'post']
const WHITE: CardBackground = { kind: 'photo', image: { width: 3000, height: 2000 } as unknown as CanvasImageSource }
const DATE = 'Wed, 23 Dec 2026'
/** One crosses the whole card, one stops early, one starts with an accent. */
const TITLES = ['Sunday Open Play (ALL LEVELS) at Claudex Courts, Quezon City', 'Friday', 'Ñoños Pickleball Night']

const player = (title: string): PlayerCardData => ({
  name: 'Maximo Wenceslao Mañalac',
  place: 2,
  of: 14,
  wins: 6,
  losses: 2,
  games: 8,
  record: '6–2',
  winRate: 75,
  streak: 5,
  diff: '+23',
  title,
  date: DATE,
  footer: share.footer,
  results: ['W', 'L', 'W', 'W', 'W', 'W', 'W', 'L'],
})

const row = (place: number, name: string): GroupCardRow => ({ place, name, record: '8–4', winRate: 67, diff: '+6' })
const PODIUM = [row(1, 'Maximo Wenceslao Mañalac'), row(2, 'Ng'), row(3, 'Ma. Concepción Peña')]
/** One image, the first of two, or the last (with no podium, and a few rows or a full page of them). */
function group(size: CardSize, which: 'only' | 'first' | 'last' | 'last, full'): GroupCardData {
  const podium = which === 'only' || which === 'first' ? PODIUM : []
  const full = groupPageCapacity(size, podium.length > 0)
  const rows = Array.from({ length: which === 'only' ? 8 : which === 'last' ? 3 : full }, (_, i) => row(i + 4, `Andrew Santos ${i + 4}`))
  return {
    title: TITLES[0],
    date: DATE,
    podium,
    rows,
    ...groupLayout(rows.length, size, podium.length > 0),
    page: which === 'only' || which === 'first' ? 1 : 2,
    pages: which === 'only' ? 1 : 2,
    points: true,
    // T12.2: Win % in the rows of a card with one column.
    rates: which === 'only',
    footer: share.footer,
  }
}
const IMAGES = ['only', 'first', 'last', 'last, full'] as const
/** The small text that stands on the background itself. */
const loose = (g: GroupCardData) => [g.date, g.footer, ...(g.pages > 1 ? [share.pageOf(g.page, g.pages)] : [])]

async function drawPlayer(size: CardSize, look: CardLook, title: string, background: CardBackground, darkness: number) {
  const texts = fakeCanvas()
  await drawPlayerCard(player(title), { size, background, darkness, layout: setLook(defaultLayout(), look) })
  vi.mocked(document.createElement).mockRestore()
  return texts
}
async function drawGroup(size: CardSize, data: GroupCardData, background: CardBackground, darkness: number, font: CardFontId = 'stadium') {
  const texts = fakeCanvas()
  await drawGroupCard(data, { size, background, darkness, font })
  vi.mocked(document.createElement).mockRestore()
  return texts
}

/** Each background, with the darkness the photo is drawn at. */
const GROUNDS: [string, CardBackground, number][] = [
  ['a white photo, not darkened', WHITE, 0],
  ['a white photo at the default darkness', WHITE, DEFAULT_DARKNESS],
  ...BACKGROUNDS.map(({ id }): [string, CardBackground, number] => [`the ${id} court and its lines`, { kind: 'builtin', id }, DEFAULT_DARKNESS]),
]

describe.each(GROUNDS)('small text at 4.5:1 or more over its whole height (T10.7a): %s', (_, background, darkness) => {
  it.each(SIZES)('Big score’s title, %s', async (size) => {
    for (const title of TITLES) expect(faint(pick(await drawPlayer(size, 'big', title, background, darkness), [title])), title).toEqual([])
  })

  it.each(SIZES)('all the other small text on the player card, in every layout, %s', async (size) => {
    for (const look of LOOKS) {
      const small = (await drawPlayer(size, look, TITLES[0], background, darkness)).filter(isSmall)
      expect(small.length, look).toBeGreaterThan(1)
      expect(faint(small), look).toEqual([])
    }
  })

  it.each(SIZES)('the standings card’s date, link and "1 of 2", with one image and with several, %s', async (size) => {
    for (const which of IMAGES) {
      const data = group(size, which)
      expect(faint(pick(await drawGroup(size, data, background, darkness), loose(data))), which).toEqual([])
    }
  })

  it.each(SIZES)('the standings card’s rows and paddles, %s', async (size) => {
    const texts = await drawGroup(size, group(size, 'only'), background, darkness)
    const names = pick(texts, PODIUM.map((p) => p.name))
    const small = texts.filter((t) => isSmall(t) && !names.includes(t))
    expect(small.length).toBeGreaterThan(24)
    expect(faint(small)).toEqual([])
  })

  it.each(SIZES)('the names on the podium, in every font, %s', async (size) => {
    const data = group(size, 'only')
    const found: string[] = []
    for (const font of CARD_FONT_IDS) {
      const names = pick(await drawGroup(size, data, background, darkness, font), PODIUM.map((p) => p.name))
      // On a photo they have to read whatever their size; on a court, large ones are not small text.
      found.push(...faint(background.kind === 'photo' ? names : names.filter(isSmall)).map((f) => `${font}: ${f}`))
    }
    expect(found).toEqual([])
  })
})

describe('the canvas these tests read (T10.7a)', () => {
  it('has the court’s lines under the text, and a gradient’s colour at its place', async () => {
    const { width, height } = CARD_SIZES.story
    const [title] = pick(await drawPlayer('story', 'big', TITLES[0], { kind: 'builtin', id: 'sand' }, 0), [TITLES[0]])
    // Sand's lines are the only white on it.
    const white = title.under.filter((l) => l.colourAt(width / 2, height / 2).join() === '255,255,255,1')
    const seen = along(0, height, 10).some((y) => along(0, width, 10).some((x) => white.some((l) => l.covers(x, y))))
    expect(seen, 'a line somewhere on the card').toBe(true)
    const g: Gradient = { line: [0, 100, 0, 200], stops: [{ at: 0, colour: [0, 0, 0, 1] }, { at: 1, colour: [0, 0, 0, 0] }] }
    expect([50, 100, 150, 250].map((y) => gradientAt(g, 7, y)[3])).toEqual([1, 1, 0.5, 0])
  })
})
