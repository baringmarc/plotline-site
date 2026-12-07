// T9.3 Winner-only scoring: the share card preview (TASKS.md Milestone 9; SPEC §6 rows of 2026-12-07).
// Do: "the points columns are hidden … on both share cards in a Winner only session".
// Plan names: `ShareCardDialog` for a Winner only session draws the player card with the 'diff' part removed (not
// saved to the stored layout) and doesn't offer it among the removable/restorable parts; the group card is drawn from
// `groupCardPages`, whose pages carry `points: false`. Setup as in ShareCardDialog.layout.test.tsx (./drawCard
// mocked, ./layout real; the remove chips are `share.layout.remove(share.layout.parts[part])`, the restore chips
// `share.layout.restore(…)` in the group `share.layout.removedLabel`).
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore, recordWinner } from '../engine'
import type { Session } from '../types'
import type { GroupCardData } from './cardData'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import { CARD_LAYOUT_KEY, defaultLayout, saveCardLayout, type CardLayout, type CardPartId } from './layout'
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
const partChip = (p: CardPartId) => within(dialog()).queryByRole('button', { name: L.remove(L.parts[p]) })
const restoreChip = (p: CardPartId) => within(dialog()).queryByRole('button', { name: L.restore(L.parts[p]) })
const storedLayout = (size: 'story' | 'post'): CardLayout | undefined => {
  const raw = localStorage.getItem(CARD_LAYOUT_KEY)
  return raw ? (JSON.parse(raw) as Record<string, CardLayout>)[size] : undefined
}

async function openPlayer(s: Session) {
  const user = userEvent.setup()
  render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
  await waitFor(() => expect(lastLayout()).toBeDefined())
  const btn = within(dialog()).getByRole('button', { name: L.select(L.items.player) })
  await user.click(btn)
  await waitFor(() => expect(btn).toHaveAttribute('aria-pressed', 'true'))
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
  it("draws the card with the 'diff' part removed", async () => {
    await openPlayer(winnerPlayed())
    await waitFor(() => expect(lastLayout()!.removedParts).toContain('diff'))
    for (const call of vi.mocked(drawPlayerCard).mock.calls) {
      expect((call[1] as { layout?: CardLayout }).layout!.removedParts, 'every draw').toContain('diff')
    }
  })

  it('offers no +/− chip to remove, and none to restore, while the other parts keep theirs', async () => {
    await openPlayer(winnerPlayed())
    expect(partChip('diff')).toBeNull()
    expect(restoreChip('diff')).toBeNull()
    for (const p of ['name', 'record', 'winRate', 'streak', 'date', 'title'] as CardPartId[]) expect(partChip(p), p).not.toBeNull()
  })

  it("doesn't save the removed 'diff' to the stored layout", async () => {
    const user = await openPlayer(winnerPlayed())
    await user.click(partChip('streak')!)
    await waitFor(() => expect(lastLayout()!.removedParts).toEqual(expect.arrayContaining(['streak', 'diff'])))
    const stored = storedLayout('story')
    expect(stored).toBeDefined()
    expect(stored!.removedParts).toEqual(['streak'])
    // Restoring the streak brings it back; still no +/−.
    expect(restoreChip('streak')).not.toBeNull()
    expect(restoreChip('diff')).toBeNull()
  })

  it('a stored layout from a Points session that removed +/− offers no +/− restore chip here', async () => {
    saveCardLayout('story', { ...defaultLayout('story'), removedParts: ['diff'] })
    await openPlayer(winnerPlayed())
    expect(restoreChip('diff')).toBeNull()
    expect(lastLayout()!.removedParts).toContain('diff')
  })

  it('a Points session still offers the +/− chip and draws it', async () => {
    await openPlayer(pointsPlayed())
    expect(partChip('diff')).not.toBeNull()
    expect(lastLayout()!.removedParts).not.toContain('diff')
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
