// T10.7a Share cards, round 1 review: a font file that stalls. Acceptance: "a blocked font"; SPEC §6: "the card fonts wait
// 4 s at most". The stylesheet may load and `document.fonts.load` still never settle: the card is drawn all the same,
// `CARD_FONT_WAIT` after its drawing began, the wait for the stylesheet included.
//
// `../fonts` is real here, with a fresh copy for each test, so nothing "already loaded" carries over. The canvas only
// has to be drawn on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GroupCardData, PlayerCardData } from './cardData'

const player: PlayerCardData = {
  name: 'Andrew Santos',
  place: 1,
  of: 4,
  wins: 1,
  losses: 0,
  games: 1,
  record: '1–0',
  winRate: 100,
  streak: 1,
  diff: '+6',
  title: 'Saturday open play',
  date: 'Wed, 23 Dec 2026',
  footer: 'plotline.fit/paddle-stack',
  results: ['W'],
}
const group: GroupCardData = {
  title: 'Saturday open play',
  date: 'Wed, 23 Dec 2026',
  podium: [{ place: 1, name: 'Andrew Santos', record: '1–0', winRate: 100, diff: '+6' }],
  rows: [{ place: 2, name: 'Ng', record: '0–1', winRate: 0, diff: '−6' }],
  columns: 1,
  rowHeight: 60,
  page: 1,
  pages: 1,
  points: true,
  footer: 'plotline.fit/paddle-stack',
}
const CARDS = ['player', 'group'] as const

const links = () => [...document.head.querySelectorAll<HTMLLinkElement>('link[data-card-fonts]')]
const load = vi.fn((): Promise<FontFace[]> => new Promise(() => {}))

/** A canvas that takes everything drawn on it. */
function stubCanvas() {
  const realCreate = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, o?: ElementCreationOptions) => {
    const el = realCreate(tag, o)
    if (tag.toLowerCase() !== 'canvas') return el
    const state: Record<string | symbol, unknown> = {}
    const ctx = new Proxy(state, {
      get: (target, prop) => {
        if (prop in target) return target[prop]
        if (prop === 'measureText') return (text: string) => ({ width: text.length * 10 })
        if (prop === 'createLinearGradient') return () => ({ addColorStop: () => undefined })
        return typeof prop === 'symbol' || prop === 'then' ? undefined : () => undefined
      },
    })
    Object.defineProperty(el, 'getContext', { value: () => ctx })
    Object.defineProperty(el, 'toBlob', { value: (cb: BlobCallback) => cb(new Blob(['png'], { type: 'image/png' })) })
    return el
  }) as typeof document.createElement)
}

/** Starts drawing a card, and says when it's done. */
async function startDrawing() {
  vi.resetModules()
  const { drawPlayerCard, drawGroupCard } = await import('./drawCard')
  const { CARD_FONT_WAIT } = await import('../fonts')
  const opts = { size: 'story' as const, background: { kind: 'builtin' as const, id: 'clay' }, darkness: 50 }
  const draw = (card: (typeof CARDS)[number]) => {
    const state: { blob: Blob | null; error: unknown } = { blob: null, error: null }
    ;(card === 'player' ? drawPlayerCard(player, opts) : drawGroupCard(group, opts)).then(
      (blob) => (state.blob = blob),
      (error: unknown) => (state.error = error),
    )
    return state
  }
  return { draw, wait: CARD_FONT_WAIT }
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const drawn = { blob: expect.any(Blob), error: null }
const waiting = { blob: null, error: null }

beforeEach(() => {
  vi.useFakeTimers()
  for (const l of links()) l.remove()
  load.mockClear()
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load } })
  stubCanvas()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'fonts')
  for (const l of links()) l.remove()
})

describe.each(CARDS)('a font file that never answers: the %s card (T10.7a)', (card) => {
  it.each([
    ['at once', 0],
    ['after 3 s', 3000],
    ['just before the wait is over', 3999],
  ])('the stylesheet loads %s: drawn when CARD_FONT_WAIT has passed since drawing began', async (_, sheetAt) => {
    const { draw, wait } = await startDrawing()
    const state = draw(card)
    await pass(sheetAt)
    expect(links(), 'the stylesheet is asked for').toHaveLength(1)
    links()[0].dispatchEvent(new Event('load'))
    await pass(0)
    expect(load, 'then the font files').toHaveBeenCalled()
    expect(state, 'still waiting for the files').toEqual(waiting)
    await pass(wait - sheetAt)
    expect(state).toEqual(drawn)
  })

  it('the stylesheet never answers either: the same', async () => {
    const { draw, wait } = await startDrawing()
    const state = draw(card)
    await pass(wait)
    expect(state).toEqual(drawn)
  })

  it('the stylesheet is in from an earlier card: the next one waits no longer than that either', async () => {
    const { draw, wait } = await startDrawing()
    const first = draw(card)
    await pass(0)
    links()[0].dispatchEvent(new Event('load'))
    await pass(wait)
    expect(first).toEqual(drawn)
    const next = draw(card)
    await pass(0)
    expect(next).toEqual(waiting)
    await pass(wait)
    expect(next).toEqual(drawn)
  })
})
