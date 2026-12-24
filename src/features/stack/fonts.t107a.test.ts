// T10.7a Share cards: loading the card fonts (TASKS.md Milestone 10, T10.7a). Do: "four card fonts from Google Fonts …
// They load only when the share dialog opens, and a font that doesn't load falls back without failing the card."
//
// Contract (the plan's names, `./fonts`): `CARD_FONT_URL`; `loadCardFonts(): Promise<void>` adds one
// `link[data-card-fonts]` to the head and resolves on its `load`, on its `error` (the link is taken out, so the next
// card tries again) or after `CARD_FONT_WAIT` (4000 ms); it never rejects. Only drawing a card calls it.
/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import html from '../../../index.html?raw'

/** A fresh copy of the module each time, so nothing "already loaded" carries over between tests. */
async function freshFonts(): Promise<typeof import('./fonts')> {
  vi.resetModules()
  return import('./fonts')
}

const links = () => [...document.head.querySelectorAll<HTMLLinkElement>('link[data-card-fonts]')]

/** Whether a promise has settled yet, and how. */
function watch(p: Promise<unknown>) {
  const state = { done: false, failed: false }
  p.then(
    () => (state.done = true),
    () => (state.failed = true),
  )
  return state
}
/** Lets promise callbacks run without moving the clock. */
const flush = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  for (const l of links()) l.remove()
})
afterEach(() => {
  vi.useRealTimers()
  for (const l of links()) l.remove()
})

describe('CARD_FONT_URL (T10.7a)', () => {
  it('is one Google Fonts stylesheet with the four faces, at the weight and slant each is drawn in', async () => {
    const { CARD_FONT_URL } = await freshFonts()
    const url = new URL(CARD_FONT_URL)
    expect(url.origin + url.pathname).toBe('https://fonts.googleapis.com/css2')
    const families = url.searchParams.getAll('family')
    expect(families).toHaveLength(4)
    for (const want of [/^Anton(:|$)/, /^Unbounded:wght@800$/, /^Kanit:ital,wght@1,800$/, /^Permanent Marker(:|$)/]) {
      expect(families.filter((f) => want.test(f)), String(want)).toHaveLength(1)
    }
  })
})

describe('loadCardFonts (T10.7a)', () => {
  it('adds the stylesheet to the head once, and waits for it', async () => {
    const { CARD_FONT_URL, loadCardFonts } = await freshFonts()
    expect(links(), 'nothing at import time').toHaveLength(0)
    const state = watch(loadCardFonts())
    expect(links()).toHaveLength(1)
    expect(links()[0].rel).toBe('stylesheet')
    expect(links()[0].getAttribute('href')).toBe(CARD_FONT_URL)
    await flush()
    expect(state.done, 'before the stylesheet is in').toBe(false)
    links()[0].dispatchEvent(new Event('load'))
    await flush()
    expect(state).toEqual({ done: true, failed: false })
  })

  it('two cards drawn at once share one stylesheet and both go on when it loads', async () => {
    const { loadCardFonts } = await freshFonts()
    const states = [watch(loadCardFonts()), watch(loadCardFonts())]
    expect(links()).toHaveLength(1)
    links()[0].dispatchEvent(new Event('load'))
    await flush()
    expect(states.map((s) => s.done)).toEqual([true, true])
  })

  it('once it has loaded, the next card doesn’t wait and adds nothing', async () => {
    const { loadCardFonts } = await freshFonts()
    void loadCardFonts()
    links()[0].dispatchEvent(new Event('load'))
    await flush()
    const next = watch(loadCardFonts())
    await flush()
    expect(next.done).toBe(true)
    expect(links()).toHaveLength(1)
  })

  it('a blocked stylesheet: resolves, takes the link out, and the next card tries again', async () => {
    const { loadCardFonts } = await freshFonts()
    const state = watch(loadCardFonts())
    links()[0].dispatchEvent(new Event('error'))
    await flush()
    expect(state).toEqual({ done: true, failed: false })
    expect(links()).toHaveLength(0)

    const again = watch(loadCardFonts())
    expect(links(), 'a new try').toHaveLength(1)
    await flush()
    expect(again.done, 'the new try is waited for too').toBe(false)
    links()[0].dispatchEvent(new Event('load'))
    await flush()
    expect(again.done).toBe(true)
  })

  it('a stylesheet that never answers: goes on after CARD_FONT_WAIT, 4 s', async () => {
    const { CARD_FONT_WAIT, loadCardFonts } = await freshFonts()
    expect(CARD_FONT_WAIT).toBe(4000)
    const state = watch(loadCardFonts())
    await vi.advanceTimersByTimeAsync(CARD_FONT_WAIT - 1)
    expect(state.done).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(state).toEqual({ done: true, failed: false })
  })
})

describe('the card fonts load only for a card (T10.7a)', () => {
  const FACES = /\b(Anton|Unbounded|Kanit)\b|Permanent[ +]Marker/

  it('only drawCard.ts calls loadCardFonts', () => {
    const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/features/stack/fonts.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    })
    const callers = Object.entries(sources)
      .filter(([, source]) => /\bloadCardFonts\(/.test(source))
      .map(([file]) => file)
    expect(callers).toEqual(['/src/features/stack/shareCards/drawCard.ts'])
  })

  it('index.html and the stylesheets name none of them (the page itself never asks for them)', () => {
    expect(html).not.toMatch(FACES)
    // stack.css holds Paddle Stack's rules since T11.9; read from the disk, since Vitest blanks an import of home.css
    for (const name of ['global.css', 'home.css', 'stack.css']) {
      expect(readFileSync(resolve(process.cwd(), 'src/styles', name), 'utf8'), name).not.toMatch(FACES)
    }
  })

  it('loadStackFonts, which the page calls when it opens, doesn’t bring them', async () => {
    const { STACK_FONT_URL, CARD_FONT_URL, loadStackFonts } = await freshFonts()
    expect(STACK_FONT_URL).not.toMatch(FACES)
    expect(CARD_FONT_URL).toMatch(FACES)
    loadStackFonts()
    expect(links()).toHaveLength(0)
  })
})
