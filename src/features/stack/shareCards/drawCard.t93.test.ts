// T9.3 Winner-only scoring: drawing the group card (TASKS.md Milestone 9; SPEC §6 rows of 2026-12-07).
// Do: "the points columns are hidden on the board, the TV, the player view and both share cards in a Winner only
// session". Plan names: `drawGroupCard(data, opts)` draws no +/− column (neither the `share.diff` header nor the row
// values) when `data.points` is false; absent or true draws it as before (T9.1's fixtures leave it out).
// T10.7a (TASKS.md Milestone 10): the top three are a podium of paddles and the rows start at the fourth; the plan names
// no column headers, so only the values are checked here ("no +/− in a Winner only session").
// The recording canvas is copied from drawCard.group.test.ts (it follows the transform; text read in card pixels).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { BACKGROUNDS, type CardBackground } from './backgrounds'
import { groupLayout, type CardSize, type GroupCardData, type GroupCardRow } from './cardData'
import { drawGroupCard } from './drawCard'

vi.mock('../fonts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../fonts')>()), loadCardFonts: vi.fn(() => Promise.resolve()) }))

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

/** `n` rows with distinctive point differences ("+31", "−7", …) that nothing else on the card spells. */
function rows(n: number): GroupCardRow[] {
  return Array.from({ length: n }, (_, k) => {
    const i = k + 1
    return { place: i, name: `Player ${i}`, record: `${20 - i}–${i}`, winRate: (20 - i) * 5, diff: i % 2 ? `+${30 + i}` : `−${40 + i}` }
  })
}

/** The first three on the podium (T10.7a), the rest in the rows. */
function page(r: GroupCardRow[], size: CardSize, over: Partial<GroupCardData> = {}): GroupCardData {
  const rows = r.slice(3)
  return { title: 'Friday Open Play', date: 'Mon, 7 Dec 2026', podium: r.slice(0, 3), rows, ...groupLayout(rows.length, size, true), page: 1, pages: 1, footer: share.footer, ...over }
}

async function draw(data: GroupCardData, size: CardSize) {
  const fake = fakeCanvas()
  await drawGroupCard(data, { size, background: bg(), darkness: 50 })
  vi.mocked(document.createElement).mockRestore()
  return fake.texts.map((t) => t.text)
}

// ---------- tests ----------

describe('drawGroupCard without points (T9.3: a Winner only session)', () => {
  for (const size of SIZES) {
    for (const count of [5, 20]) {
      it(`draws no +/− and no point differences, on the podium or in the rows (${size}, ${count} players)`, async () => {
        const r = rows(count)
        const texts = await draw(page(r, size, { points: false }), size)
        for (const text of texts) expect(text).not.toContain('+/−')
        for (const row of r) expect(texts, `${row.name}'s ${row.diff}`).not.toContain(row.diff)
        // The rest of each row is still drawn: place, name and record.
        for (const row of r) {
          expect(texts, row.name).toContain(row.name)
          expect(texts, row.record).toContain(row.record)
        }
      })
    }
  }
})

describe('drawGroupCard with points (T9.3: Points sessions unchanged)', () => {
  for (const over of [{ points: true }, {}] as Partial<GroupCardData>[]) {
    it(`draws every row’s point difference (points ${'points' in over ? 'true' : 'absent'})`, async () => {
      const r = rows(8)
      const texts = await draw(page(r, 'story', over), 'story')
      for (const row of r.slice(3)) expect(texts, row.diff).toContain(row.diff)
    })
  }
})
