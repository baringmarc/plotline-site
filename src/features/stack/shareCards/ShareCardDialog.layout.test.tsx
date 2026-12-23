// The share dialog's font, layout and parts (T8.7b; rebuilt by T10.7a, TASKS.md Milestone 10, the user's calls,
// 2026-12-23): "four card fonts … Three layouts for the player card … Tiles and Strip can be dragged and resized";
// "Goes: the Compact and List looks, the Sunset background and the card background slider." So the tests of the looks,
// the panel's opacity slider, the item buttons and the ✕ and Removed chips went, each replaced by the new control.
//
// Contract (the plan's names; ./drawCard mocked, ./layout real):
// - radios in the group `share.fontLabel`, named `share.fonts[id]`, on the standings card too;
// - radios in the group `share.layout.lookLabel`, named `share.layout.looks[look]`;
// - checkboxes in the group `share.layout.showLabel`, named `share.layout.parts[part]`, one per part of the layout;
// - for Tiles and Strip only: a button `share.layout.move` over the card's box in the preview (drag it, or arrow keys,
//   10 card pixels, 40 with Shift), a slider `share.layout.size` and a button `share.layout.reset`;
// - one layout for both sizes, loaded with `loadCardLayout()`, saved with `saveCardLayout(layout)` after each change; every
//   `drawPlayerCard` gets it as `opts.layout`, and `drawGroupCard` its font as `opts.font`.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore } from '../engine'
import { shareOrDownload } from '../shareImage'
import type { Session } from '../types'
import type { CardSize } from './cardData'
import { CARD_FONT_IDS } from './cardFonts'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import {
  CARD_LAYOUT_KEY,
  CARD_LOOKS,
  LOOK_PARTS,
  MAX_SCALE,
  MIN_SCALE,
  cardBox,
  defaultLayout,
  loadCardLayout,
  moveCard,
  resizeCard,
  saveCardLayout,
  setFont,
  setLook,
  showPart,
  type CardLayout,
  type CardLook,
  type CardPartId,
} from './layout'
import { ShareCardDialog } from './ShareCardDialog'

const mocks = vi.hoisted(() => ({ blob: new Blob(['png'], { type: 'image/png' }) }))

vi.mock('./drawCard', () => ({
  drawPlayerCard: vi.fn(() => Promise.resolve(mocks.blob)),
  drawGroupCard: vi.fn(() => Promise.resolve(mocks.blob)),
}))

vi.mock('../shareImage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shareImage')>()
  return { ...actual, shareOrDownload: vi.fn(() => Promise.resolve('shared' as const)) }
})

const { share } = paddleStack
const L = share.layout

// Node 25's own (file-less) `localStorage` global shadows jsdom's in this test environment and has no methods,
// so each test gets a fresh in-memory Storage on both `globalThis` and `window`. Spies go on the instance.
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

function played(title = 'Saturday open play'): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Andrew', 'Maria', 'Juan', 'Jose', 'Ana', 'Ben'], title }))
  for (const [a, b] of [
    [11, 5],
    [7, 11],
  ]) {
    const g = s.games.find((x) => x.status === 'playing')!
    s = fillCourts(recordScore(s, g.id, a, b))
  }
  return s
}

const dialog = () => within(screen.getByRole('dialog', { name: share.dialogTitle }))
const radio = (group: string, name: string) => within(dialog().getByRole('radiogroup', { name: group })).getByRole('radio', { name })
const partBox = (part: CardPartId) => within(dialog().getByRole('group', { name: L.showLabel })).queryByRole('checkbox', { name: L.parts[part] })
const moveButton = () => dialog().getByRole('button', { name: L.move })
const slider = () => dialog().getByRole('slider', { name: L.size }) as HTMLInputElement

const lastDraw = () => vi.mocked(drawPlayerCard).mock.calls.at(-1)?.[1]
/** The layout the preview was last drawn with. */
const lastLayout = () => lastDraw()?.layout as CardLayout
const drawnWith = (check: (l: CardLayout) => void) => waitFor(() => check(lastLayout()))
const drawnBox = (l: CardLayout, size: CardSize = 'story') => waitFor(() => expect(cardBox(lastLayout(), size)).toEqual(cardBox(l, size)))

async function openPlayer(s = played(), start?: CardLayout) {
  if (start) saveCardLayout(start)
  const user = userEvent.setup()
  render(<ShareCardDialog session={s} playerId={s.players[0].id} onClose={() => {}} />)
  await waitFor(() => expect(lastLayout()).toBeDefined())
  return user
}

/** A movable card at half size, so it has room to move whatever its shape. */
const small = (look: CardLook) => resizeCard(resizeCard(setLook(defaultLayout(), look), 'story', 0.5), 'post', 0.5)

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:http://localhost/card'), configurable: true, writable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true })
  // jsdom lays nothing out: give every box the story preview's on-screen size (half the card), and pointer capture.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ x: 0, y: 0, left: 0, top: 0, width: 540, height: 960, right: 540, bottom: 960, toJSON: () => ({}) }) as DOMRect,
  )
  for (const k of ['setPointerCapture', 'releasePointerCapture'] as const) {
    Object.defineProperty(Element.prototype, k, { configurable: true, writable: true, value: vi.fn() })
  }
  Object.defineProperty(Element.prototype, 'hasPointerCapture', { configurable: true, writable: true, value: vi.fn(() => false) })
  vi.mocked(drawPlayerCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(drawGroupCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(shareOrDownload).mockImplementation(() => Promise.resolve('shared'))
})
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('ShareCardDialog: the player card’s font and layout (T10.7a)', () => {
  it('opens as Big score in Stadium, with nothing to move, size or reset', async () => {
    await openPlayer()
    expect(lastLayout()).toEqual(defaultLayout())
    expect(radio(share.fontLabel, share.fonts.stadium)).toBeChecked()
    expect(radio(L.lookLabel, L.looks.big)).toBeChecked()
    expect(dialog().queryByRole('button', { name: L.move })).toBeNull()
    expect(dialog().queryByRole('slider')).toBeNull()
    expect(dialog().queryByRole('button', { name: L.reset })).toBeNull()
  })

  it('offers the four fonts and redraws in the one picked', async () => {
    const user = await openPlayer()
    expect(within(dialog().getByRole('radiogroup', { name: share.fontLabel })).getAllByRole('radio')).toHaveLength(4)
    for (const id of [...CARD_FONT_IDS].reverse()) {
      await user.click(radio(share.fontLabel, share.fonts[id]))
      expect(radio(share.fontLabel, share.fonts[id])).toBeChecked()
      await drawnWith((l) => expect(l).toEqual(setFont(defaultLayout(), id)))
    }
  })

  it('offers the three layouts and redraws with the one picked', async () => {
    const user = await openPlayer()
    expect(within(dialog().getByRole('radiogroup', { name: L.lookLabel })).getAllByRole('radio')).toHaveLength(3)
    for (const look of ['tiles', 'strip', 'big'] as const) {
      await user.click(radio(L.lookLabel, L.looks[look]))
      expect(radio(L.lookLabel, L.looks[look])).toBeChecked()
      await drawnWith((l) => expect(l.look).toBe(look))
      expect(dialog().queryAllByRole('button', { name: L.move }), look).toHaveLength(look === 'big' ? 0 : 1)
      expect(dialog().queryAllByRole('button', { name: L.reset }), look).toHaveLength(look === 'big' ? 0 : 1)
    }
  })
})

describe('ShareCardDialog: what the card shows (T10.7a)', () => {
  it.each(CARD_LOOKS)('%s has a ticked box for each of its parts, and none for the W–L, the logo or the link', async (look) => {
    await openPlayer(played(), setLook(defaultLayout(), look))
    const boxes = within(dialog().getByRole('group', { name: L.showLabel })).getAllByRole('checkbox')
    expect(boxes).toHaveLength(LOOK_PARTS[look].length)
    for (const part of LOOK_PARTS[look]) expect(partBox(part), part).toBeChecked()
  })

  it('unticking a part redraws without it, ticking brings it back', async () => {
    const user = await openPlayer()
    await user.click(partBox('winRate')!)
    await drawnWith((l) => expect(l.hidden).toEqual(['winRate']))
    expect(partBox('winRate')).not.toBeChecked()
    expect(partBox('streak')).toBeChecked()
    await user.click(partBox('winRate')!)
    await drawnWith((l) => expect(l.hidden).toEqual([]))
    expect(partBox('winRate')).toBeChecked()
  })

  it('a session with no title has no box for it', async () => {
    await openPlayer(played(''))
    expect(partBox('title')).toBeNull()
    expect(partBox('date')).toBeChecked()
  })
})

describe('ShareCardDialog: moving and sizing Tiles and Strip (T10.7a)', () => {
  for (const pointerType of ['mouse', 'touch']) {
    it(`drags the card with ${pointerType === 'mouse' ? 'a mouse' : 'a finger'}, in card pixels`, async () => {
      const start = small('tiles')
      await openPlayer(played(), start)
      const common = { pointerId: 7, pointerType, isPrimary: true, button: 0 }
      const down = cardBox(start, 'story')!.y > 200 ? -1 : 1
      fireEvent.pointerDown(moveButton(), { ...common, buttons: 1, clientX: 200, clientY: 300 })
      fireEvent.pointerMove(moveButton(), { ...common, buttons: 1, clientX: 210, clientY: 300 + 30 * down })
      fireEvent.pointerMove(moveButton(), { ...common, buttons: 1, clientX: 220, clientY: 300 + 60 * down })
      fireEvent.pointerUp(moveButton(), { ...common, buttons: 0, clientX: 220, clientY: 300 + 60 * down })
      // The preview is half the card's size, so 20 by 60 on the screen is 40 by 120 on the card.
      const moved = moveCard(start, 'story', 40, 120 * down)
      expect(cardBox(moved, 'story')).not.toEqual(cardBox(start, 'story'))
      await drawnBox(moved)
      await waitFor(() => expect(cardBox(loadCardLayout(), 'story')).toEqual(cardBox(moved, 'story')))
    })
  }

  it.each(['tiles', 'strip'] as const)('moves %s 10 card pixels with an arrow key, 40 with Shift', async (look) => {
    const start = moveCard(small(look), 'story', 100, 100)
    const user = await openPlayer(played(), start)
    moveButton().focus()
    await user.keyboard('{ArrowDown}')
    let now = moveCard(start, 'story', 0, 10)
    await drawnBox(now)
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}')
    now = moveCard(now, 'story', 0, -40)
    await drawnBox(now)
    await user.keyboard('{ArrowRight}{Shift>}{ArrowLeft}{/Shift}')
    now = moveCard(moveCard(now, 'story', 10, 0), 'story', -40, 0)
    await drawnBox(now)
  })

  it.each(['tiles', 'strip'] as const)('sizes %s with the slider, between its smallest and its largest', async (look) => {
    const start = setLook(defaultLayout(), look)
    await openPlayer(played(), start)
    expect(Number(slider().min)).toBe(MIN_SCALE)
    expect(Number(slider().max)).toBe(MAX_SCALE[look])
    expect(Number(slider().value)).toBe(1)
    fireEvent.change(slider(), { target: { value: '0.75' } })
    await drawnBox(resizeCard(start, 'story', 0.75))
    expect(Number(slider().value)).toBe(0.75)
  })

  it('Reset puts the card back where it starts, on this size only, and keeps the font and what’s hidden', async () => {
    const start = showPart(setFont(moveCard(moveCard(small('tiles'), 'story', 90, 90), 'post', 90, 90), 'marker'), 'date', false)
    const user = await openPlayer(played(), start)
    await user.click(dialog().getByRole('button', { name: L.reset }))
    await drawnBox(setLook(defaultLayout(), 'tiles'))
    expect(lastLayout()).toMatchObject({ look: 'tiles', font: 'marker', hidden: ['date'] })
    await waitFor(() => expect(cardBox(loadCardLayout(), 'story')).toEqual(cardBox(setLook(defaultLayout(), 'tiles'), 'story')))
    expect(cardBox(loadCardLayout(), 'post')).toEqual(cardBox(start, 'post'))
  })
})

describe('ShareCardDialog: the saved layout (T10.7a: one for both sizes)', () => {
  it('opens with the layout, the font and the parts saved, and keeps them on the other size', async () => {
    const saved = showPart(setFont(small('strip'), 'speed'), 'name', false)
    const user = await openPlayer(played(), saved)
    expect(lastLayout()).toEqual(saved)
    expect(radio(share.fontLabel, share.fonts.speed)).toBeChecked()
    expect(radio(L.lookLabel, L.looks.strip)).toBeChecked()
    expect(partBox('name')).not.toBeChecked()
    await user.click(radio(share.sizeLabel, share.sizes.post))
    await waitFor(() => expect(lastDraw()!.size).toBe('post'))
    expect(lastLayout()).toEqual(saved)
  })

  it('opens a card arranged before this version: Default as Tiles, List as Big score', async () => {
    const old = (look: string) => JSON.stringify({ story: { items: { player: { x: 80, y: 600, scale: 0.9 } }, removedParts: ['streak'], opacity: 35, look } })
    for (const [look, now] of [
      ['default', 'tiles'],
      ['list', 'big'],
    ] as const) {
      localStorage.setItem(CARD_LAYOUT_KEY, old(look))
      vi.mocked(drawPlayerCard).mockClear()
      const s = played()
      const { unmount } = render(<ShareCardDialog session={s} playerId={s.players[0].id} onClose={() => {}} />)
      await drawnWith((l) => expect(l).toMatchObject({ look: now, hidden: ['streak'] }))
      expect(radio(L.lookLabel, L.looks[now])).toBeChecked()
      unmount()
    }
  })

  it('saves each choice, so the next card opens with it', async () => {
    const user = await openPlayer()
    await user.click(radio(share.fontLabel, share.fonts.wide))
    await user.click(radio(L.lookLabel, L.looks.tiles))
    await user.click(partBox('title')!)
    fireEvent.change(slider(), { target: { value: '0.8' } })
    await waitFor(() => expect(loadCardLayout()).toEqual(resizeCard(showPart(setLook(setFont(defaultLayout(), 'wide'), 'tiles'), 'title', false), 'story', 0.8)))
  })

  it('works for the visit when storage fails', async () => {
    for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
      vi.spyOn(localStorage, method).mockImplementation(() => {
        throw new DOMException('denied', 'SecurityError')
      })
    }
    const user = await openPlayer()
    expect(lastLayout()).toEqual(defaultLayout())
    await user.click(radio(L.lookLabel, L.looks.tiles))
    await user.click(partBox('title')!)
    await drawnWith((l) => expect(l).toMatchObject({ look: 'tiles', hidden: ['title'] }))
    expect(dialog().queryByRole('alert')).toBeNull()
  })

  it('shares the picture drawn with the layout in the preview', async () => {
    const stripBlob = new Blob(['strip'], { type: 'image/png' })
    vi.mocked(drawPlayerCard).mockImplementation((_, o) => Promise.resolve(o.layout?.look === 'strip' ? stripBlob : mocks.blob))
    const user = await openPlayer()
    await user.click(radio(L.lookLabel, L.looks.strip))
    await user.click(dialog().getByRole('button', { name: share.shareButton }))
    await waitFor(() => expect(shareOrDownload).toHaveBeenCalledTimes(1))
    expect(vi.mocked(shareOrDownload).mock.calls[0][0]).toBe(stripBlob)
  })
})

describe('ShareCardDialog: the standings card (T10.7a)', () => {
  const openGroup = async () => {
    const user = userEvent.setup()
    render(<ShareCardDialog session={played()} onClose={() => {}} />)
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    return user
  }
  const lastFont = () => vi.mocked(drawGroupCard).mock.calls.at(-1)![1].font

  it('has the fonts, and none of the player card’s layout controls', async () => {
    const user = await openGroup()
    expect(radio(share.fontLabel, share.fonts.stadium)).toBeChecked()
    expect(lastFont()).toBe('stadium')
    await user.click(radio(share.fontLabel, share.fonts.marker))
    await waitFor(() => expect(lastFont()).toBe('marker'))
    expect(dialog().queryByRole('radiogroup', { name: L.lookLabel })).toBeNull()
    expect(dialog().queryByRole('checkbox')).toBeNull()
    expect(dialog().queryByRole('slider')).toBeNull()
    for (const name of [L.move, L.reset]) expect(dialog().queryByRole('button', { name })).toBeNull()
    expect(vi.mocked(drawGroupCard).mock.calls.at(-1)![1]).not.toHaveProperty('layout')
  })

  it('opens in the font saved on this device, and saves the one picked, leaving the player card’s layout (SPEC §6: the font is remembered)', async () => {
    const saved = showPart(setFont(small('tiles'), 'speed'), 'date', false)
    saveCardLayout(saved)
    const user = await openGroup()
    expect(lastFont()).toBe('speed')
    await user.click(radio(share.fontLabel, share.fonts.wide))
    await waitFor(() => expect(loadCardLayout()).toEqual(setFont(saved, 'wide')))
  })
})
