// T12.1 Card opacity is back: the slider in the card studio (TASKS.md Milestone 12, the user's calls, 2026-12-30). "a
// slider **Card background**, 0–100% in steps of 5, in the card studio's Layout tab for **Tiles, Strip and Sticker**. Big
// score has none." My choices there: "it starts at 100% …; one value for the three layouts, kept with the saved layout on
// the device; a layout saved before this task … opens solid; Reset layout doesn't change it; it isn't offered on the
// standings card". Acceptance: "the slider on the three layouts and its absence on Big score and the standings card; …
// saved and read back; … keyboard use and its spoken value".
//
// Contract (the plan's names; ./drawCard and ../shareImage mocked, ./layout real): in the tab `share.tabs.layout`, a
// native range input named `share.layout.opacity`, 0–100 by 5, whose `aria-valuetext` is `share.layout.opacityValue(n)`.
// Every `drawPlayerCard` gets the value as `opts.layout.opacity`. jsdom doesn't move a range input with the arrow keys, so
// the keys themselves are pressed in e2e/share-cards.spec.ts; here the slider has to be a real one that they reach.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore, recordWinner } from '../engine'
import { saveImages } from '../shareImage'
import type { Session } from '../types'
import type { CardSize } from './cardData'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import { CARD_LAYOUT_KEY, cardBox, defaultLayout, loadCardLayout, moveCard, resizeCard, saveCardLayout, setLook, type CardLayout, type CardLook } from './layout'
import { ShareCardDialog } from './ShareCardDialog'

const mocks = vi.hoisted(() => ({ blob: new Blob(['png'], { type: 'image/png' }) }))

vi.mock('./drawCard', () => ({
  drawPlayerCard: vi.fn(() => Promise.resolve(mocks.blob)),
  drawGroupCard: vi.fn(() => Promise.resolve(mocks.blob)),
}))

vi.mock('../shareImage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shareImage')>()
  return { ...actual, saveImages: vi.fn(), shareOrDownloadMany: vi.fn(() => Promise.resolve('shared' as const)) }
})

const { share } = paddleStack
const L = share.layout
const PANELS = ['tiles', 'strip', 'sticker'] as const

class MemoryStorage {
  #items = new Map<string, string>()
  getItem(k: string) {
    return this.#items.has(k) ? this.#items.get(k)! : null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
}

const NAMES = ['Maximo Wenceslao Mañalac', 'Maria Clara de los Santos', 'Juan', 'Jose']
const playing = (s: Session) => s.games.find((g) => g.status === 'playing')!.id
function played(): Session {
  const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, title: 'Saturday open play' }))
  return fillCourts(recordScore(s, playing(s), 11, 5))
}
function winnerPlayed(): Session {
  const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, title: 'Saturday open play', scoring: 'winner' }))
  return fillCourts(recordWinner(s, playing(s), 'A'))
}

type User = ReturnType<typeof userEvent.setup>
type TabId = 'font' | 'court' | 'layout' | 'show'
const dialog = () => within(screen.getByRole('dialog', { name: share.dialogTitle }))
const openTab = (user: User, id: TabId) => user.click(dialog().getByRole('tab', { name: share.tabs[id] }))
const pick = (user: User, look: CardLook) => user.click(dialog().getByRole('radio', { name: L.looks[look] }))
/** The slider's name; without one, a query would find any slider. */
const named = () => {
  expect(L.opacity, 'share.layout.opacity').toBeTruthy()
  return { name: L.opacity }
}
const slider = () => dialog().getByRole<HTMLInputElement>('slider', named())
const noSlider = (what: string) => {
  for (const hidden of [false, true]) expect(dialog().queryByRole('slider', { ...named(), hidden }), what).toBeNull()
}
const slide = (percent: number) => fireEvent.change(slider(), { target: { value: String(percent) } })

const lastOpts = () => vi.mocked(drawPlayerCard).mock.calls.at(-1)![1]
const lastLayout = () => lastOpts().layout as CardLayout
const drawnAt = (percent: number) => waitFor(() => expect(lastLayout().opacity).toBe(percent))

/** The studio with its first card drawn, on the Layout tab. */
async function openPlayer({ session = played(), start = undefined as CardLayout | undefined } = {}) {
  if (start) saveCardLayout(start)
  const user = userEvent.setup()
  const view = render(<ShareCardDialog session={session} playerId={session.players[0].id} onClose={() => {}} />)
  await dialog().findByRole('img', { name: share.previewAlt })
  await openTab(user, 'layout')
  return { user, ...view }
}
const picked = (look: CardLook) => setLook(defaultLayout(), look)

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:http://localhost/card'), configurable: true, writable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true })
  vi.mocked(drawPlayerCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(drawGroupCard).mockImplementation(() => Promise.resolve(mocks.blob))
})
afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('the card studio: the Card background slider (T12.1)', () => {
  it.each(PANELS)('%s has it on the Layout tab, 0–100 by 5, at 100% until it’s moved', async (look) => {
    const { user } = await openPlayer()
    await pick(user, look)
    expect(slider()).toHaveAttribute('min', '0')
    expect(slider()).toHaveAttribute('max', '100')
    expect(slider()).toHaveAttribute('step', '5')
    expect(slider()).toHaveValue('100')
    await waitFor(() => expect(lastLayout()).toMatchObject({ look, opacity: 100 }))
    for (const other of ['font', 'court', 'show'] as const) {
      await openTab(user, other)
      expect(dialog().queryByRole('slider', named()), `not on ${other}`).toBeNull()
    }
  })

  it('Big score has none, whatever the others were set to', async () => {
    const { user } = await openPlayer()
    noSlider('Big score, first opened')
    for (const look of PANELS) {
      await pick(user, look)
      slide(40)
      await pick(user, 'big')
      noSlider(`Big score after ${look}`)
    }
  })

  it('the standings card has none, and is drawn the same whatever is saved for the player card', async () => {
    const drawn: unknown[] = []
    for (const opacity of [100, 0]) {
      saveCardLayout({ ...picked('tiles'), opacity })
      const user = userEvent.setup()
      const { unmount } = render(<ShareCardDialog session={played()} onClose={() => {}} />)
      await dialog().findByRole('img', { name: share.previewAlt })
      for (const id of ['font', 'court'] as const) {
        await openTab(user, id)
        noSlider(`the standings card, ${id}`)
      }
      drawn.push(vi.mocked(drawGroupCard).mock.calls.at(-1)![1])
      unmount()
    }
    expect(drawn[0]).toEqual(drawn[1])
    expect(JSON.stringify(drawn[0])).not.toMatch(/opacity|layout/)
  })

  it.each(PANELS)('moving it on %s redraws the card at that strength and saves it, down to 0', async (look) => {
    const { user } = await openPlayer({ start: picked(look) })
    for (const percent of [50, 0, 5, 100]) {
      slide(percent)
      expect(slider()).toHaveValue(String(percent))
      await drawnAt(percent)
      // Only that changed, and only that is saved.
      expect(lastLayout()).toEqual({ ...picked(look), opacity: percent })
      expect(loadCardLayout()).toEqual({ ...picked(look), opacity: percent })
    }
    slide(0)
    await openTab(user, 'show')
    await openTab(user, 'layout')
    expect(slider(), 'still there after another tab').toHaveValue('0')
  })

  it('is one value for the three layouts and for both sizes, and is back after Big score', async () => {
    const { user } = await openPlayer({ start: picked('tiles') })
    slide(35)
    for (const look of ['strip', 'sticker', 'big', 'tiles'] as const) {
      await pick(user, look)
      if (look !== 'big') expect(slider(), look).toHaveValue('35')
      await waitFor(() => expect(lastLayout()).toMatchObject({ look, opacity: 35 }))
    }
    await user.click(dialog().getByRole('radio', { name: share.sizes.post }))
    expect(slider(), 'post').toHaveValue('35')
    await waitFor(() => expect(lastOpts()).toMatchObject({ size: 'post', layout: { opacity: 35 } }))
  })

  it.each(['story', 'post'] as CardSize[])('Reset layout puts the card back on a %s and leaves the slider where it is', async (size) => {
    const start = moveCard(resizeCard(picked('tiles'), size, 0.6), size, 40, 90)
    const { user } = await openPlayer({ start })
    await user.click(dialog().getByRole('radio', { name: share.sizes[size] }))
    slide(20)
    await user.click(dialog().getByRole('button', { name: L.reset }))
    expect(slider()).toHaveValue('20')
    await waitFor(() => expect(cardBox(lastLayout(), size)).toEqual(cardBox(picked('tiles'), size)))
    expect(lastLayout().opacity).toBe(20)
    expect(loadCardLayout().opacity).toBe(20)
  })

  it('Save right after moving it saves the card at that strength', async () => {
    const faded = new Blob(['faded'], { type: 'image/png' })
    vi.mocked(drawPlayerCard).mockImplementation((_, o) => Promise.resolve(o.layout?.opacity === 50 ? faded : mocks.blob))
    const { user } = await openPlayer({ start: picked('sticker') })
    slide(50)
    await user.click(dialog().getByRole('button', { name: share.saveButton }))
    await waitFor(() => expect(saveImages).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveImages).mock.calls[0][0][0].blob).toBe(faded)
  })

  it('in a Winner only session the +/− it leaves out isn’t saved as left out', async () => {
    await openPlayer({ session: winnerPlayed(), start: picked('tiles') })
    slide(50)
    await drawnAt(50)
    expect(lastLayout().hidden).toEqual(['diff'])
    expect(loadCardLayout()).toEqual({ ...picked('tiles'), opacity: 50 })
  })
})

describe('the card studio: the slider by keyboard and out loud (T12.1)', () => {
  it.each(PANELS)('%s: says its value as a percent, and keeps up with it', async (look) => {
    await openPlayer({ start: picked(look) })
    expect(slider()).toHaveAttribute('aria-valuetext', L.opacityValue(100))
    for (const percent of [50, 5, 0]) {
      slide(percent)
      expect(slider()).toHaveAttribute('aria-valuetext', `${percent}%`)
    }
  })

  it.each(PANELS)('%s: is a real slider that Tab reaches, and its keys are left to it', async (look) => {
    const { user } = await openPlayer({ start: picked(look) })
    expect(slider().tagName).toBe('INPUT')
    expect(slider()).toHaveAttribute('type', 'range')
    expect(slider()).toBeEnabled()
    const seen: (Element | null)[] = []
    for (let i = 0; i < 12 && document.activeElement !== slider(); i++) {
      await user.tab()
      seen.push(document.activeElement)
    }
    expect(seen).toContain(slider())
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']) {
      // False when something on the way (the tabs, the dialog, the box's arrow keys) took the key.
      expect(fireEvent.keyDown(slider(), { key }), key).toBe(true)
    }
    expect(slider()).toHaveFocus()
    expect(dialog().getByRole('tab', { name: share.tabs.layout })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('the card studio: the slider as it was left (T12.1)', () => {
  it.each(PANELS)('%s opens again at the value it was left at', async (look) => {
    const { unmount } = await openPlayer({ start: picked(look) })
    slide(65)
    await drawnAt(65)
    unmount()
    vi.mocked(drawPlayerCard).mockClear()
    await openPlayer()
    expect(slider()).toHaveValue('65')
    expect(slider()).toHaveAttribute('aria-valuetext', L.opacityValue(65))
    // Its first card too, not only once something is changed.
    expect(vi.mocked(drawPlayerCard).mock.calls[0][1].layout).toMatchObject({ look, opacity: 65 })
  })

  it('a card saved before this version opens solid, its old opacity (T8.7b) too', async () => {
    const spots = defaultLayout().spots
    for (const old of [
      { look: 'tiles', font: 'stadium', hidden: [], spots },
      { look: 'tiles', font: 'stadium', hidden: [], spots, opacity: 'half' },
      { story: { items: { player: { x: 80, y: 600, scale: 0.9 } }, removedParts: [], opacity: 35, look: 'default' } },
    ]) {
      localStorage.setItem(CARD_LAYOUT_KEY, JSON.stringify(old))
      vi.mocked(drawPlayerCard).mockClear()
      const { unmount } = await openPlayer()
      expect(lastLayout()).toMatchObject({ look: 'tiles', opacity: 100 })
      expect(slider()).toHaveValue('100')
      unmount()
    }
  })
})
