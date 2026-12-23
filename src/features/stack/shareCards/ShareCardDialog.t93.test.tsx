// T9.3 Winner-only scoring: the share card preview (TASKS.md Milestone 9; SPEC §6 rows of 2026-12-07).
// Do: "the points columns are hidden … on both share cards in a Winner only session".
// Plan names: `ShareCardDialog` for a Winner only session draws the player card with the 'diff' part hidden (not
// saved to the stored layout) and doesn't offer it; the group card is drawn from `groupCardPages`, whose pages carry
// `points: false`. Setup as in ShareCardDialog.layout.test.tsx (./drawCard mocked, ./layout real).
// T10.7a (TASKS.md Milestone 10): the ✕ and Removed chips are a checkbox per part, `share.layout.parts[part]`, in the
// group `share.layout.showLabel`; "A Winner only session has no +/− checkbox".
// T10.7b (the card studio): the parts are in the tab `share.tabs.show`, the layouts and the size slider in
// `share.tabs.layout`; "a Winner only card left at the bottom edge reopens there".
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore, recordWinner } from '../engine'
import type { Session } from '../types'
import { CARD_SIZES, type GroupCardData } from './cardData'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import {
  cardBox,
  defaultLayout,
  loadCardLayout,
  partShown,
  resizeCard,
  saveCardLayout,
  setLook,
  showPart,
  type CardLayout,
  type CardPartId,
} from './layout'
import { ShareCardDialog } from './ShareCardDialog'

const mocks = vi.hoisted(() => ({ blob: new Blob(['png'], { type: 'image/png' }) }))

vi.mock('./drawCard', () => ({
  drawPlayerCard: vi.fn(() => Promise.resolve(mocks.blob)),
  drawGroupCard: vi.fn(() => Promise.resolve(mocks.blob)),
}))

const { share } = paddleStack
const L = share.layout

class MemoryStorage {
  #items = new Map<string, string>()
  get length() {
    return this.#items.size
  }
  key(i: number) {
    return [...this.#items.keys()][i] ?? null
  }
  getItem(k: string) {
    return this.#items.has(k) ? this.#items.get(k)! : null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
  clear() {
    this.#items.clear()
  }
}

const NAMES = ['Andrew', 'Maria', 'Juan', 'Jose', 'Ana', 'Ben']
const playingGame = (s: Session) => s.games.find((g) => g.status === 'playing')!

function winnerPlayed(): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, title: 'Saturday open play', scoring: 'winner' }))
  s = fillCourts(recordWinner(s, playingGame(s).id, 'A'))
  s = fillCourts(recordWinner(s, playingGame(s).id, 'B'))
  return s
}

function pointsPlayed(): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, title: 'Saturday open play' }))
  s = fillCourts(recordScore(s, playingGame(s).id, 11, 5))
  s = fillCourts(recordScore(s, playingGame(s).id, 7, 11))
  return s
}

const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const dialog = () => screen.getByRole('dialog', { name: share.dialogTitle })
const lastLayout = (): CardLayout | undefined => {
  const calls = vi.mocked(drawPlayerCard).mock.calls
  return calls.length ? (calls[calls.length - 1][1] as { layout?: CardLayout }).layout : undefined
}
const partBox = (p: CardPartId) => within(within(dialog()).getByRole('group', { name: L.showLabel })).queryByRole('checkbox', { name: L.parts[p] })
const drawsDiff = (l: CardLayout) => partShown(l, 'diff', { hasTitle: true })

/** The studio on the tab asked for, with its first card being drawn. */
async function openPlayer(s: Session, tab: 'layout' | 'show' = 'show') {
  const user = userEvent.setup()
  render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
  await waitFor(() => expect(lastLayout()).toBeDefined())
  await user.click(within(dialog()).getByRole('tab', { name: share.tabs[tab] }))
  return user
}

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:http://localhost/card'), configurable: true, writable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ x: 0, y: 0, left: 0, top: 0, width: 540, height: 960, right: 540, bottom: 960, toJSON: () => ({}) }) as DOMRect,
  )
  vi.mocked(drawPlayerCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(drawGroupCard).mockImplementation(() => Promise.resolve(mocks.blob))
})
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the player card in a Winner only session (T9.3): no +/−', () => {
  it('draws the card without it, every time', async () => {
    const user = await openPlayer(winnerPlayed(), 'layout')
    await user.click(within(dialog()).getByRole('radio', { name: L.looks.tiles }))
    await waitFor(() => expect(lastLayout()!.look).toBe('tiles'))
    const draws = vi.mocked(drawPlayerCard).mock.calls.map((call) => call[1].layout!)
    expect(draws.map(drawsDiff), 'every draw').toEqual(draws.map(() => false))
  })

  it('offers no +/− box, while the other parts keep theirs', async () => {
    await openPlayer(winnerPlayed())
    expect(partBox('diff')).toBeNull()
    for (const p of ['name', 'results', 'winRate', 'streak', 'date', 'title'] as CardPartId[]) expect(partBox(p), p).toBeChecked()
  })

  it("doesn't save it as hidden, so the next Points session's card has it", async () => {
    const user = await openPlayer(winnerPlayed())
    await user.click(partBox('streak')!)
    await waitFor(() => expect(lastLayout()!.hidden).toContain('streak'))
    expect(drawsDiff(lastLayout()!)).toBe(false)
    expect(loadCardLayout().hidden).toEqual(['streak'])
    expect(partBox('diff')).toBeNull()
  })

  it('a layout that already hides it changes nothing here, and keeps it hidden', async () => {
    saveCardLayout(showPart(defaultLayout(), 'diff', false))
    const user = await openPlayer(winnerPlayed())
    expect(partBox('diff')).toBeNull()
    expect(drawsDiff(lastLayout()!)).toBe(false)
    await user.click(partBox('date')!)
    await waitFor(() => expect([...loadCardLayout().hidden].sort()).toEqual(['date', 'diff']))
  })

  it('a Points session still offers the +/− box and draws it', async () => {
    await openPlayer(pointsPlayed())
    expect(partBox('diff')).toBeChecked()
    expect(drawsDiff(lastLayout()!)).toBe(true)
  })
})

// Round 1 review of T10.7a: Tiles with Win rate hidden and Best streak shown has two rows of tiles with the +/− and one
// without it, so a Winner only card is shorter than the saved layout, and has that much further to go.
describe.each(['story', 'post'] as const)('Tiles in a Winner only session, shorter without the +/− (T10.7a), %s', (size) => {
  const { width: W, height: H } = CARD_SIZES[size]
  const START = showPart(setLook(defaultLayout(), 'tiles'), 'winRate', false)
  const moveButton = () => within(dialog()).getByRole('button', { name: L.move })
  const slider = () => within(dialog()).getByRole('slider', { name: L.size })
  /** The card's box as it stands over the preview, in card pixels. */
  const onScreen = () => {
    const { left, top, width, height } = moveButton().style
    const of = (v: string, all: number) => (Number.parseFloat(v) / 100) * all
    return { x: of(left, W), y: of(top, H), w: of(width, W), h: of(height, H) }
  }
  const bottom = () => onScreen().y + onScreen().h

  async function open(start: CardLayout) {
    saveCardLayout(start)
    const user = await openPlayer(winnerPlayed(), 'layout')
    if (size === 'post') await user.click(within(dialog()).getByRole('radio', { name: share.sizes.post }))
    await waitFor(() => expect(vi.mocked(drawPlayerCard).mock.calls.at(-1)![1].size).toBe(size))
    await within(dialog()).findByRole('button', { name: L.move })
    return user
  }
  /** The preview is drawn where the box stands, and the +/− isn't saved as hidden. */
  async function expectDrawnAndSaved() {
    const box = onScreen()
    await waitFor(() => expect(cardBox(lastLayout()!, size)!.y).toBeCloseTo(box.y, 2))
    expect(cardBox(lastLayout()!, size)!.h).toBeCloseTo(box.h, 2)
    expect(drawsDiff(lastLayout()!)).toBe(false)
    expect(loadCardLayout().hidden).toEqual(['winRate'])
  }

  it('is shorter on screen than the saved layout with the +/−', async () => {
    await open(START)
    expect(onScreen().h).toBeCloseTo(cardBox(showPart(START, 'diff', false), size)!.h, 2)
    expect(onScreen().h).toBeLessThan(cardBox(START, size)!.h - 100)
    await expectDrawnAndSaved()
  })

  it('drags down to the bottom edge', async () => {
    await open(START)
    const common = { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0 }
    fireEvent.pointerDown(moveButton(), { ...common, buttons: 1, clientX: 200, clientY: 300 })
    fireEvent.pointerMove(moveButton(), { ...common, buttons: 1, clientX: 200, clientY: 2300 })
    expect(bottom(), 'while dragging').toBeCloseTo(H, 2)
    fireEvent.pointerUp(moveButton(), { ...common, buttons: 0, clientX: 200, clientY: 2300 })
    expect(bottom(), 'let go').toBeCloseTo(H, 2)
    await expectDrawnAndSaved()
  })

  it('moves down to the bottom edge with the arrow keys, a step at a time', async () => {
    const user = await open(START)
    moveButton().focus()
    for (let presses = 0; bottom() < H - 0.01; presses++) {
      expect(presses, 'stuck before the edge').toBeLessThan(100)
      const before = onScreen().y
      await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
      expect(onScreen().y - before, `step ${presses + 1}`).toBeCloseTo(Math.min(40, H - onScreen().h - before), 2)
    }
    expect(bottom()).toBeCloseTo(H, 2)
    await user.keyboard('{ArrowUp}')
    expect(bottom(), 'one step back').toBeCloseTo(H - 10, 2)
    await expectDrawnAndSaved()
  })

  it('stays on the bottom edge as it grows, and its top stays put as it shrinks', async () => {
    const user = await open(resizeCard(START, size, 0.5))
    moveButton().focus()
    for (let presses = 0; bottom() < H - 0.01 && presses < 100; presses++) await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    expect(bottom(), 'half size, at the edge').toBeCloseTo(H, 2)
    fireEvent.change(slider(), { target: { value: '1' } })
    expect(bottom(), 'full size, at the edge').toBeCloseTo(H, 2)
    const { y } = onScreen()
    fireEvent.change(slider(), { target: { value: '0.75' } })
    expect(onScreen().y, 'smaller: the top stays').toBeCloseTo(y, 2)
    fireEvent.change(slider(), { target: { value: '1' } })
    expect(bottom(), 'and back to the edge').toBeCloseTo(H, 2)
    await expectDrawnAndSaved()
  })

  it('left on the bottom edge, it opens there the next time (T10.7b)', async () => {
    const user = await open(START)
    moveButton().focus()
    for (let presses = 0; bottom() < H - 0.01 && presses < 100; presses++) await user.keyboard('{Shift>}{ArrowDown}{/Shift}')
    await expectDrawnAndSaved()
    cleanup()
    vi.mocked(drawPlayerCard).mockClear()
    await open(loadCardLayout())
    expect(bottom()).toBeCloseTo(H, 2)
    await expectDrawnAndSaved()
  })
})

describe('the group card in a Winner only session (T9.3)', () => {
  it('is drawn with points: false', async () => {
    render(<ShareCardDialog session={winnerPlayed()} onClose={() => {}} />)
    await waitFor(() => expect(vi.mocked(drawGroupCard)).toHaveBeenCalled())
    for (const call of vi.mocked(drawGroupCard).mock.calls) expect((call[0] as GroupCardData).points).toBe(false)
  })

  it('a Points session’s group card is drawn with points (true or absent)', async () => {
    render(<ShareCardDialog session={pointsPlayed()} onClose={() => {}} />)
    await waitFor(() => expect(vi.mocked(drawGroupCard)).toHaveBeenCalled())
    for (const call of vi.mocked(drawGroupCard).mock.calls) expect((call[0] as GroupCardData).points ?? true).toBe(true)
  })
})
