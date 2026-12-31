// T12.1 Card opacity is back: the drawing (TASKS.md Milestone 12, the user's calls, 2026-12-30). "Only the panel fades
// (on Tiles, the tiles inside it fade with it); the text, the dots and the logo stay solid. At 0% nothing is drawn behind
// the text. A sticker's corners stay clear at any setting." Acceptance: "0, 50 and 100% drawn for each layout, on every
// court and over a photo (panel at that strength, text and logo solid) … at 100% the cards are the same as before this
// task and small text keeps 4.5:1".
//
// Contract: `drawPlayerCard(data, { size, background, darkness, layout })` reads `layout.opacity`, a percent. Each panel
// shape (the panel, and on Tiles each tile) is painted in its own colour at that strength, by the colour's alpha or
// `globalAlpha`; at 0 it's painted fully clear or not at all. As in the other drawing tests, colours are hex or rgb() and
// shapes are drawn on the canvas's own context (no Path2D, no second canvas, no clip()).
//
// How it's read: every paint is kept in order, with its place and its real colour. The card at 100% is the reference: at
// any other strength every paint must be the same but the panel's own, which must have that alpha. The reference itself is
// held to the cards as they were before this task by the fingerprints at the end. Contrast at 100% is measured by
// drawCard.contrast.t107a, drawCard.layout and drawCard.sticker.t107b, which draw the default opacity, 100.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { BACKGROUNDS, CARD_THEMES, type BackgroundId, type CardBackground, type CardTheme } from './backgrounds'
import { CARD_SIZES, type CardSize, type PlayerCardData } from './cardData'
import { STICKER_SIZE, drawPlayerCard } from './drawCard'
import { LOOK_PARTS, TILES, cardBox, defaultLayout, moveCard, resizeCard, setLook, showPart, tileCount, type CardLayout, type CardLook } from './layout'

vi.mock('../fonts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../fonts')>()), loadCardFonts: vi.fn(() => Promise.resolve()) }))

const { share } = paddleStack

// ---------- a canvas that remembers every paint ----------

type M = [number, number, number, number, number, number]
type Pt = [number, number]
type Rgba = [number, number, number, number]
interface Op {
  kind: 'fill' | 'stroke' | 'image' | 'text'
  /** A text's one shape is its box. */
  shapes: Pt[][]
  /** Its colour with `globalAlpha` in it, or a gradient's stops; the photo is white. */
  colours: Rgba[]
  /** The text and its font, a line's width, or a box's corner radius. */
  detail: string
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

const pxOf = (font: string) => Number.parseFloat(font.match(/(\d+(?:\.\d+)?)px/)?.[1] ?? '10')

function fakeCanvas(): { canvas: HTMLCanvasElement; ops: Op[] } {
  const realCreate = document.createElement.bind(document)
  const canvas = realCreate('canvas') as HTMLCanvasElement
  const ops: Op[] = []
  let canvases = 0
  const state: Record<string | symbol, unknown> = {
    canvas,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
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
  let radii: number[] = []
  const saved: { s: Record<string | symbol, unknown>; m: M }[] = []
  const faded = ([r, g, b, a]: Rgba): Rgba => [r, g, b, a * Number(state.globalAlpha)]
  const paints = (style: unknown): Rgba[] => (typeof style === 'string' ? [style] : ((style as { stops?: string[] }).stops ?? [])).map(rgba).map(faded)
  const corners = (x: number, y: number, w: number, h: number): Pt[] => [apply(m, x, y), apply(m, x + w, y), apply(m, x + w, y + h), apply(m, x, y + h)]
  const add = (...pts: Pt[]) => {
    if (path.length === 0) path.push([])
    path[path.length - 1].push(...pts)
  }
  const drawn = () => path.filter((s) => s.length > 1).map((s) => [...s])
  const fill = (shapes: Pt[][], rounded: number[] = []) =>
    ops.push({ kind: 'fill', shapes, colours: paints(state.fillStyle), detail: rounded.length > 0 ? `corners ${[...new Set(rounded.map(r1))].join('/')}` : '' })
  const stroke = (shapes: Pt[][]) => ops.push({ kind: 'stroke', shapes, colours: paints(state.strokeStyle), detail: `${r1(Number(state.lineWidth))} wide` })
  const ellipse = (x: number, y: number, rx: number, ry: number, from: number, to: number) =>
    add(...Array.from({ length: 13 }, (_, i) => apply(m, x + rx * Math.cos(from + ((to - from) * i) / 12), y + ry * Math.sin(from + ((to - from) * i) / 12))))
  const gradient = () => {
    const stops: string[] = []
    return { stops, addColorStop: (_: number, c: string) => stops.push(c) }
  }
  const widthOf = (text: string) => Array.from(text).length * (0.6 * pxOf(String(state.font)) + (Number.parseFloat(String(state.letterSpacing)) || 0))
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
    beginPath: () => {
      path = []
      radii = []
    },
    moveTo: (x: number, y: number) => path.push([apply(m, x, y)]),
    lineTo: (x: number, y: number) => add(apply(m, x, y)),
    arcTo: (x: number, y: number, _x: number, _y: number, r: number) => {
      radii.push(r)
      add(apply(m, x, y))
    },
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => add(apply(m, cx, cy), apply(m, x, y)),
    bezierCurveTo: (ax: number, ay: number, bx: number, by: number, x: number, y: number) => add(apply(m, ax, ay), apply(m, bx, by), apply(m, x, y)),
    arc: (x: number, y: number, r: number, from: number, to: number) => ellipse(x, y, r, r, from, to),
    ellipse: (x: number, y: number, rx: number, ry: number, _turn: number, from: number, to: number) => ellipse(x, y, rx, ry, from, to),
    rect: (x: number, y: number, w: number, h: number) => path.push(corners(x, y, w, h), []),
    roundRect: (x: number, y: number, w: number, h: number, r: number) => {
      radii.push(r)
      path.push(corners(x, y, w, h), [])
    },
    closePath: () => undefined,
    fill: () => fill(drawn(), radii),
    stroke: () => stroke(drawn()),
    fillRect: (x: number, y: number, w: number, h: number) => fill([corners(x, y, w, h)]),
    strokeRect: (x: number, y: number, w: number, h: number) => stroke([corners(x, y, w, h)]),
    drawImage: (...a: number[]) => {
      const [x, y, w, h] = a.slice(-4)
      ops.push({ kind: 'image', shapes: [corners(x, y, w, h)], colours: [faded([255, 255, 255, 1])], detail: 'the photo' })
    },
    measureText: (text: string) => ({ width: widthOf(text) }),
    fillText: (text: string, x: number, y: number) => {
      const w = widthOf(text)
      const align = String(state.textAlign)
      const left = align === 'center' ? x - w / 2 : align === 'right' || align === 'end' ? x - w : x
      const up = 0.75 * pxOf(String(state.font))
      ops.push({ kind: 'text', shapes: [corners(left, y - up, w, up)], colours: paints(state.fillStyle), detail: `"${text}" ${String(state.font)}` })
    },
    strokeText: unread('strokeText()'),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createConicGradient: gradient,
    createPattern: unread('A pattern'),
    clearRect: unread('clearRect()'),
    putImageData: unread('putImageData()'),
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
      if (prop === 'globalCompositeOperation' && value !== 'source-over') throw new Error(`${String(value)} isn't read by this canvas`)
      target[prop] = value
      return true
    },
  })
  Object.defineProperty(canvas, 'getContext', { value: (kind: string) => (kind === '2d' ? ctx : null) })
  Object.defineProperty(canvas, 'toBlob', { value: (cb: BlobCallback) => cb(new Blob(['png'], { type: 'image/png' })) })
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, o?: ElementCreationOptions) => {
    if (tag.toLowerCase() !== 'canvas') return realCreate(tag, o)
    canvases += 1
    if (canvases > 1) throw new Error('A second canvas isn’t read by these tests')
    return canvas
  }) as typeof document.createElement)
  return { canvas, ops }
}

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------- reading a drawing ----------

/** One decimal, and no −0. */
const r1 = (n: number) => Math.round(n * 10) / 10 + 0
const boundsOf = (shapes: Pt[][]) => {
  const pts = shapes.flat()
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}
const visible = (op: Op) => op.colours.some((c) => c[3] > 0)
/** What was painted where, as text: two paints that look the same read the same (alpha to two decimals, so #rrggbbaa does too). */
const line = ({ kind, shapes, colours, detail }: Op) => {
  const { x, y, w, h } = boundsOf(shapes)
  const colour = colours.map(([r, g, b, a]) => `rgba(${r},${g},${b},${Math.round(a * 100) / 100})`).join(' to ')
  return `${kind} ${r1(x)},${r1(y)} ${r1(w)}×${r1(h)} ${colour} ${detail}`.trim()
}
const seen = (ops: Op[]) => ops.filter(visible).map(line)

/** Ray casting. */
const inShape = (shape: Pt[], x: number, y: number) =>
  shape.reduce((inside, [ax, ay], i) => {
    const [bx, by] = shape[(i + 1) % shape.length]
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !inside : inside
  }, false)
const covers = (op: Op, x: number, y: number) => visible(op) && op.shapes.some((s) => inShape(s, x, y))
const middleOf = (op: Op): Pt => {
  const { x, y, w, h } = boundsOf(op.shapes)
  return [x + w / 2, y + h / 2]
}

const areaOf = (s: Pt[]) => Math.abs(s.reduce((sum, [ax, ay], i) => sum + ax * s[(i + 1) % s.length][1] - s[(i + 1) % s.length][0] * ay, 0)) / 2
const near = (a: number, b: number) => Math.abs(a - b) < 1

/**
 * Where the panel's own paints are in a card drawn at 100%: the panel first, then on Tiles each tile. Found by their
 * place and their colour, as the logo has colours of the courts in it.
 */
function panelOf(ops: Op[], layout: CardLayout, size: CardSize, theme: CardTheme): number[] {
  const is = (op: Op, colour: string) => op.kind === 'fill' && op.shapes.length === 1 && line({ ...op, detail: '' }).includes(line({ ...op, colours: [rgba(colour)], detail: '' }))
  const fills = ops.map((op, i) => ({ op, i, b: boundsOf(op.shapes) })).filter(({ op }) => op.kind === 'fill')
  if (layout.look === 'sticker') {
    const [largest] = [...fills].sort((a, b) => areaOf(b.op.shapes[0]) - areaOf(a.op.shapes[0]))
    expect(is(largest.op, theme.bg), 'the Sticker’s card in the court’s colour').toBe(true)
    return [largest.i]
  }
  const box = cardBox(layout, size)!
  const panel = fills.filter(({ op, b }) => is(op, theme.bg) && near(b.x, box.x) && near(b.y, box.y) && near(b.w, box.w) && near(b.h, box.h))
  expect(panel, 'one panel').toHaveLength(1)
  if (layout.look !== 'tiles') return [panel[0].i]
  const tileH = TILES.tile[size] * (box.w / TILES.width)
  const tiles = fills.filter(({ op, i, b }) => i > panel[0].i && is(op, theme.court) && near(b.h, tileH) && b.x > box.x && b.x + b.w < box.x + box.w)
  expect(tiles, 'its tiles').toHaveLength(tileCount(layout))
  return [panel[0].i, ...tiles.map((t) => t.i)]
}

// ---------- the cards ----------

const PLAIN: PlayerCardData = {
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
  date: 'Wed, 30 Dec 2026',
  footer: share.footer,
  results: ['W', 'L', 'W', 'W', 'W', 'W', 'W', 'L'],
}
/** 24 characters, wide letters and an ñ; 10–12; a 60-character title. */
const LONG: PlayerCardData = {
  ...PLAIN,
  name: 'Maximo Wenceslao Mañalac',
  wins: 10,
  losses: 12,
  games: 22,
  record: '10–12',
  winRate: 45,
  streak: 4,
  diff: '−118',
  title: 'Sunday Open Play (ALL LEVELS) at Claudex Courts, Quezon City',
}
/** No game scored yet, and a session with no title. */
const NEW: PlayerCardData = { ...PLAIN, name: 'María Concepción Peña Ng', wins: 0, losses: 0, games: 0, record: '0–0', winRate: null, streak: 0, diff: '0', title: '', results: [] }

const SIZES: CardSize[] = ['story', 'post']
const PANELS = ['tiles', 'strip', 'sticker'] as const
const PHOTO: CardBackground = { kind: 'photo', image: { width: 3000, height: 2000 } as unknown as CanvasImageSource }
const GROUNDS: [string, CardBackground][] = [...BACKGROUNDS.map(({ id }): [string, CardBackground] => [`the ${id} court`, { kind: 'builtin', id }]), ['a photo', PHOTO]]
const themeOf = (background: CardBackground) => CARD_THEMES[background.kind === 'photo' ? 'photo' : (background.id as BackgroundId)]
const CASES = PANELS.flatMap((look) => GROUNDS.map(([ground, background]) => [look, ground, background] as const))
const picked = (look: CardLook) => setLook(defaultLayout(), look)

async function draw(layout: CardLayout, opacity: number, { size = 'story' as CardSize, background = GROUNDS[0][1], data = PLAIN } = {}) {
  const { canvas, ops } = fakeCanvas()
  await drawPlayerCard(data, { size, background, darkness: 50, layout: { ...layout, opacity } })
  vi.mocked(document.createElement).mockRestore()
  const { width, height } = layout.look === 'sticker' ? STICKER_SIZE : CARD_SIZES[size]
  expect([canvas.width, canvas.height], 'the picked layout’s own canvas').toEqual([width, height])
  return ops
}

/** The card at 100%, and which of its paints are the panel's. */
async function solid(layout: CardLayout, opts: { size: CardSize; background: CardBackground; data?: PlayerCardData }) {
  const ops = await draw(layout, 100, opts)
  const own = panelOf(ops, layout, opts.size, themeOf(opts.background))
  /** The same card with only the panel at another strength. */
  const at = (opacity: number) =>
    ops.map((op, i): Op => (own.includes(i) ? { ...op, colours: op.colours.map(([r, g, b, a]): Rgba => [r, g, b, (a * opacity) / 100]) } : op))
  return { ops, own, at }
}

// ---------- the tests ----------

describe('drawPlayerCard: the panel at 0, 50 and 100%, the rest solid (T12.1)', () => {
  it.each(CASES)('%s on %s: at 100% the panel and everything on it is solid', async (look, _, background) => {
    for (const size of SIZES) {
      const { ops, own } = await solid(picked(look), { size, background })
      expect(own, `${size}: the panel, and on Tiles the W–L and three stats`).toHaveLength(look === 'tiles' ? 5 : 1)
      const on = ops.slice(own[0])
      expect(on.filter((op) => op.kind === 'text').length, `${size}: text`).toBeGreaterThan(3)
      expect(on.filter((op) => op.kind === 'stroke').length, `${size}: the logo and the dots`).toBeGreaterThan(8)
      expect(on.filter((op) => op.colours.some((c) => c[3] !== 1)).map(line), size).toEqual([])
    }
  })

  it.each(CASES)('%s on %s: at 50% only the panel fades, to half; text, dots, logo and background stay', async (look, _, background) => {
    for (const size of SIZES) {
      const { at } = await solid(picked(look), { size, background })
      expect(seen(await draw(picked(look), 50, { size, background })), size).toEqual(seen(at(50)))
    }
  })

  it.each(CASES)('%s on %s: at 0% there is nothing behind the text but the background', async (look, _, background) => {
    for (const size of SIZES) {
      const { ops, own, at } = await solid(picked(look), { size, background })
      const drawn = await draw(picked(look), 0, { size, background })
      expect(seen(drawn), size).toEqual(seen(at(0)))
      // Read again without the reference: what covers each text's middle was there before the panel's place.
      const behind = seen(ops.slice(0, own[0]))
      const texts = drawn.filter((op) => op.kind === 'text' && !op.detail.startsWith('"km"'))
      expect(texts.length).toBeGreaterThan(3)
      for (const text of texts) {
        const under = drawn.slice(0, drawn.indexOf(text)).filter((op) => op.kind !== 'text' && covers(op, ...middleOf(text)))
        expect(under.map(line).filter((l) => !behind.includes(l)), `${size}: behind ${text.detail}`).toEqual([])
      }
    }
  })

  it('takes every other step too: the strength is the slider’s percent', async () => {
    for (const look of PANELS) {
      const { at } = await solid(picked(look), { size: 'story', background: PHOTO })
      for (const opacity of [5, 35, 95]) expect(seen(await draw(picked(look), opacity, { background: PHOTO })), `${look} at ${opacity}`).toEqual(seen(at(opacity)))
    }
  })

  // L7: the worst cases, not only the usual card.
  it.each(PANELS)('%s with long names, no games, parts left out, and moved and small, still fades only its panel', async (look) => {
    const bare = LOOK_PARTS[look].reduce((l, p) => showPart(l, p, false), picked(look))
    const odd = showPart(picked(look), 'streak', false)
    for (const size of SIZES) {
      const small = moveCard(resizeCard(odd, size, 0.5), size, 5000, 5000)
      for (const [what, layout] of Object.entries({ whole: picked(look), odd, bare, small })) {
        for (const data of [LONG, NEW]) {
          const opts = { size, background: PHOTO, data }
          const { at } = await solid(layout, opts)
          for (const opacity of [0, 50]) expect(seen(await draw(layout, opacity, opts)), `${size}, ${what}, ${data.record} at ${opacity}`).toEqual(seen(at(opacity)))
        }
      }
    }
  })

  it('Big score has no panel to fade: the value kept for the others does nothing to it', async () => {
    for (const [ground, background] of GROUNDS) {
      for (const size of SIZES) {
        const before = seen(await draw(picked('big'), 100, { size, background }))
        for (const opacity of [0, 50]) {
          expect(seen(await draw(picked('big'), opacity, { size, background })), `${ground}, ${size}, ${opacity}`).toEqual(before)
          // Not because nothing reads it: on Tiles the same value does.
          expect(seen(await draw(picked('tiles'), opacity, { size, background }))).not.toEqual(seen(await draw(picked('tiles'), 100, { size, background })))
        }
      }
    }
  })
})

describe('drawPlayerCard: a see-through Sticker (T12.1)', () => {
  it.each(GROUNDS)('its corners stay clear at any setting, and no photo is drawn on it: %s', async (_, background) => {
    const { width: W, height: H } = STICKER_SIZE
    for (const opacity of [0, 5, 50, 100]) {
      const ops = await draw(picked('sticker'), opacity, { background })
      const corners: Pt[] = [
        [2, 2],
        [W - 2, 2],
        [2, H - 2],
        [W - 2, H - 2],
      ]
      for (const [x, y] of corners) expect(ops.filter((op) => covers(op, x, y)).map(line), `${opacity}%: painted at ${x}, ${y}`).toEqual([])
      expect(ops.filter((op) => op.kind === 'image')).toEqual([])
      // And it is see-through behind the W–L: only the card's own colour is there, at that strength.
      const score = ops.find((op) => op.detail.startsWith(`"${PLAIN.record}"`))!
      const under = ops.filter((op) => op.kind === 'fill' && covers(op, ...middleOf(score)))
      expect(under.map((op) => Math.round(op.colours[0][3] * 100)), `${opacity}% behind the W–L`).toEqual(opacity === 0 ? [] : [opacity])
    }
  })
})

/** FNV-1a, as eight hex digits. */
const fingerprint = (lines: string[]) => {
  let h = 0x811c9dc5
  for (const c of lines.join('\n')) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

describe('drawPlayerCard: at 100% the cards are the same as before this task (T12.1)', () => {
  // Every paint of every card (both sizes, the four courts and a photo, a usual and a long name), taken on 2026-12-30 from
  // the code before T12.1 (6314563). A later task that changes a card on purpose takes its layout's fingerprint again.
  it.each([
    ['big', '5341a310'],
    ['tiles', 'f0ef66c0'],
    ['strip', 'e0a25b08'],
    ['sticker', '24b80bc7'],
  ] as const)('%s', async (look, before) => {
    const lines: string[] = []
    for (const size of SIZES) for (const [, background] of GROUNDS) for (const data of [PLAIN, LONG]) lines.push(...seen(await draw(picked(look), 100, { size, background, data })))
    expect(fingerprint(lines)).toBe(before)
  })
})

describe('the canvas these tests read (T12.1)', () => {
  it('sees a panel’s strength from its colour or from globalAlpha, the text on it, and a strength that leaked onto the text', () => {
    const { canvas, ops } = fakeCanvas()
    const ctx = canvas.getContext('2d')!
    const panel = () => {
      ctx.beginPath()
      ctx.rect(10, 10, 100, 60)
      ctx.fill()
    }
    ctx.fillStyle = 'rgba(122, 63, 44, 0.5)'
    panel()
    ctx.fillStyle = '#7a3f2c80'
    panel()
    ctx.save()
    ctx.globalAlpha = 0.5
    ctx.fillStyle = '#7a3f2c'
    panel()
    ctx.restore()
    ctx.fillStyle = '#ffffff'
    ctx.fillText('one', 20, 50)
    ctx.globalAlpha = 0.5
    ctx.fillText('two', 20, 50)
    ctx.strokeStyle = '#ffffff'
    ctx.strokeRect(20, 20, 5, 5)
    ctx.globalAlpha = 0
    panel()
    expect(seen(ops.slice(0, 3))).toEqual(Array(3).fill('fill 10,10 100×60 rgba(122,63,44,0.5)'))
    expect(ops.slice(3).map((op) => op.colours[0][3])).toEqual([1, 0.5, 0.5, 0])
    expect(seen(ops)).toHaveLength(6)
    expect(covers(ops[0], 60, 40)).toBe(true)
    expect(covers(ops[6], 60, 40), 'fully clear covers nothing').toBe(false)
  })
})
