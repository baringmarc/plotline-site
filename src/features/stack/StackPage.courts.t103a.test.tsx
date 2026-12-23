// T10.3a The court cards, the court menu and the courts row (TASKS.md Milestone 10; SPEC §6 rows of 2026-12-23).
// Do: "each court card is drawn as a court in its own colour, with the names in the service boxes and the minutes on
// court"; "court menu: Replace a player, No score, and closing or keeping the court (T9.4's rules and hints stay)".
// Acceptance: "every option in both menus, closing courts, 1 and 12 courts, singles, long names and locked pairs;
// keyboard and screen reader names ('Andrew & Juan won, court 1')".
//
// Plan names (copy under `paddleStack.board`): region "Court N"; `justStarted`, `minutes(n)` (nothing when
// `minutesOnCourt` is null; it moves on by itself, at least every 30 s); a button per side `sideWon(team, n)`;
// `courtOptions(n)` opens the dialog `courtMenu(n)`, and isn't there when the menu would be empty; `waiting` or
// `waitingSingles` on an empty court; the row `courtsOpen(n)` and `addCourt`. Since T10.8 (user, 2026-12-24)
// `closeCourt(n)` is in every court's menu while another court stays open, and no longer in the row.
// The Replace dialog itself is in ReplaceDialog.t95.test.tsx, closing a court in StackPage.t94close.test.tsx, win
// streaks in StackPage.t86.test.tsx. Sizes (44 px targets, the first 200 px) and axe are Playwright's.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { closeCourt, createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import type { Session } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']

class MemoryStorage {
  #items = new Map<string, string>()
  getItem(k: string) {
    return this.#items.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
}

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

type User = ReturnType<typeof userEvent.setup>

/** Fair rotation: on one court, Ana & Cy against Ben & Dee; on a second, Eli & Gus against Fay & Hal. */
const start = (courts: number, count: number, more: Partial<Parameters<typeof createSession>[0]> = {}, now?: number) =>
  fillCourts(createSession({ format: 'fair', courts, names: NAMES.slice(0, count), ...more }), now)

function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}
const saved = () => loadStack()!.session
const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
/** The buttons for the sides on a court, team A first. */
const sides = (n: number) => within(court(n)).queryAllByRole('button', { name: (name) => name.endsWith(board.sideWon('', n)) })
const optionsButton = (n: number) => within(court(n)).queryByRole('button', { name: board.courtOptions(n) })
async function courtMenu(user: User, n: number) {
  await user.click(optionsButton(n)!)
  return within(screen.getByRole('dialog', { name: board.courtMenu(n) }))
}
/** Which of the menu's four options are offered. */
const offered = (menu: ReturnType<typeof within>, n: number) =>
  [board.replaceOpen, board.score.none, board.closeCourt(n), board.keepCourt].filter((name) => menu.queryByRole('button', { name }))

// ---------- copy ----------

describe('the court copy (T10.3a)', () => {
  it('is in paddleStack.board, as the plan names it', () => {
    expect(board.justStarted).toBe('Just started')
    expect(board.minutes(9)).toBe('9 min')
    expect(board.waitingSingles).toBe('Waiting for 2 players')
    expect(board.courtOptions(1)).toBe('Court 1 options')
    expect(board.courtMenu(1)).toBe('Court 1')
    expect(board.replaceOpen).toBe('Replace a player')
    expect(board.replaceWho).toBe('Who’s going off?')
    expect(board.closeCourt(2)).toBe('Close court 2')
    expect(board.keepCourt).toBe('Keep court')
    expect(board.addCourt).toBe('Add a court')
    expect(board.courtsOpen(1)).toBe('1 court open')
    expect(board.courtsOpen(2)).toBe('2 courts open')
  })
})

// ---------- the sides ----------

describe('a court has a button per side (T10.3a)', () => {
  it('is named for the team and the court: "Ana & Cy won, court 1"', () => {
    renderWith(start(2, 10))
    expect(sides(1)).toHaveLength(2)
    expect(sides(1)[0]).toHaveAccessibleName('Ana & Cy won, court 1')
    expect(sides(1)[1]).toHaveAccessibleName('Ben & Dee won, court 1')
    expect(sides(2)[0]).toHaveAccessibleName('Eli & Gus won, court 2')
    expect(sides(2)[1]).toHaveAccessibleName('Fay & Hal won, court 2')
  })

  it('shows every name in full, however long', () => {
    const long = ['Maria Consolacion dela Cruz-Villanueva', 'Bartholomew Christopher Santos III', 'Jo', 'Alexandrina Montgomery-Reyes']
    renderWith(fillCourts(createSession({ format: 'fair', courts: 1, names: long })))
    expect(within(court(1)).getByRole('button', { name: board.sideWon(`${long[0]} & ${long[2]}`, 1) })).toHaveTextContent(long[0])
    expect(within(court(1)).getByRole('button', { name: board.sideWon(`${long[1]} & ${long[3]}`, 1) })).toHaveTextContent(long[3])
  })

  it('a locked pair is one side', () => {
    renderWith(start(1, 6, { locks: [['Ana', 'Ben']] }))
    expect(within(court(1)).getByRole('button', { name: board.sideWon('Ana & Ben', 1) })).toBeInTheDocument()
    expect(within(court(1)).getByRole('button', { name: board.sideWon('Cy & Dee', 1) })).toBeInTheDocument()
  })

  it('1 court and 12 courts: a card for each, with its own colour class and its own sides', () => {
    const { unmount } = renderWith(start(1, 6))
    expect(screen.getAllByRole('region', { name: /^Court \d+$/ })).toHaveLength(1)
    expect(sides(1)).toHaveLength(2)
    unmount()
    const many = Array.from({ length: 50 }, (_, i) => `P${i + 1}`)
    renderWith(fillCourts(createSession({ format: 'fair', courts: 12, names: many })))
    expect(screen.getAllByRole('region', { name: /^Court \d+$/ })).toHaveLength(12)
    for (let n = 1; n <= 12; n++) {
      expect(sides(n), `court ${n}`).toHaveLength(2)
      expect(optionsButton(n), `court ${n} options`).toBeInTheDocument()
      expect(court(n)).toHaveClass(`tone-${((n - 1) % 6) + 1}`)
    }
  })

  it('an empty court has no sides, and says how many it waits for: 4, or 2 in singles', () => {
    const { unmount } = renderWith(start(2, 4))
    expect(sides(1)).toHaveLength(2)
    expect(sides(2)).toHaveLength(0)
    expect(court(2)).toHaveTextContent(board.waiting)
    unmount()
    renderWith(start(2, 2, { play: 'singles' }))
    expect(sides(1)).toHaveLength(2)
    expect(court(2)).toHaveTextContent(board.waitingSingles)
    expect(court(2)).not.toHaveTextContent(board.waiting)
  })
})

// ---------- the minutes ----------

describe('the minutes on court (T10.3a)', () => {
  /** The time shown on a court: "Just started", "9 min", or nothing. */
  const time = (n: number) => within(court(n)).queryByText(/^(Just started|\d+ min)$/)?.textContent ?? null
  const at = (iso: string) => {
    vi.useFakeTimers()
    vi.setSystemTime(Date.parse(iso))
  }
  const wait = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000))

  it.each([
    ['late at night, past midnight in Manila', '2026-12-23T23:55:00+08:00'],
    ['early in the morning, the day before in UTC', '2026-12-24T06:55:00+08:00'],
  ])('%s: "Just started", then "1 min", then "9 min", with nobody touching it', (_, iso) => {
    at(iso)
    renderWith(start(1, 6, {}, Date.now()))
    expect(time(1)).toBe(board.justStarted)
    wait(29)
    expect(time(1), 'under a minute').toBe(board.justStarted)
    // The time moves on at least every 30 s, so 90 s in it has passed the first minute.
    wait(61)
    expect(time(1)).toBe(board.minutes(1))
    wait(8 * 60)
    expect(time(1)).toBe(board.minutes(9))
  })

  it('counts from when each game went on, after a reload too', () => {
    at('2026-12-23T23:55:00+08:00')
    const s = start(2, 10, {}, Date.now() - 20 * 60_000)
    s.games[1].startedAt = Date.now() - 59_000
    renderWith(s)
    expect(time(1)).toBe(board.minutes(20))
    expect(time(2)).toBe(board.justStarted)
  })

  it('a new game starts again at "Just started", while the other court’s time goes on', () => {
    at('2026-12-23T23:55:00+08:00')
    renderWith(start(2, 10, {}, Date.now() - 12 * 60_000))
    fireEvent.click(within(court(1)).getByRole('button', { name: board.sideWon('Ana & Cy', 1) }))
    fireEvent.click(within(screen.getByRole('dialog', { name: board.score.title(1) })).getByRole('button', { name: board.score.points(5) }))
    expect(time(1)).toBe(board.justStarted)
    expect(time(2)).toBe(board.minutes(12))
  })

  it('shows nothing with no start time (a stack from before T10.2), a clock behind it, or an empty court', () => {
    at('2026-12-23T23:55:00+08:00')
    const s = start(4, 12, {}, Date.now() - 5 * 60_000)
    delete s.games[1].startedAt
    s.games[2].startedAt = Date.now() + 60_000
    renderWith(s)
    expect(time(1)).toBe(board.minutes(5))
    expect(time(2)).toBeNull()
    expect(time(3)).toBeNull()
    expect(time(4)).toBeNull()
  })
})

// ---------- the court menu ----------

describe('the court menu has only what applies (T10.3a)', () => {
  it('the only court, busy: Replace a player and No score', async () => {
    const user = userEvent.setup()
    renderWith(start(1, 6))
    expect(offered(await courtMenu(user, 1), 1)).toEqual([board.replaceOpen, board.score.none])
  })

  it('of two busy courts, either can close, from its own menu (T10.8)', async () => {
    const user = userEvent.setup()
    renderWith(start(2, 10))
    expect(offered(await courtMenu(user, 1), 1)).toEqual([board.replaceOpen, board.score.none, board.closeCourt(1)])
    await user.keyboard('{Escape}')
    expect(offered(await courtMenu(user, 2), 2)).toEqual([board.replaceOpen, board.score.none, board.closeCourt(2)])
  })

  it.each([
    [2, 1],
    [1, 2],
  ])('Court %i closing: Keep court instead of Close court; Court %i, the only one staying, has neither (T10.8)', async (closes, stays) => {
    const user = userEvent.setup()
    renderWith(closeCourt(start(2, 10), closes))
    expect(offered(await courtMenu(user, closes), closes)).toEqual([board.replaceOpen, board.score.none, board.keepCourt])
    await user.keyboard('{Escape}')
    expect(offered(await courtMenu(user, stays), stays)).toEqual([board.replaceOpen, board.score.none])
  })

  it('a free last court: only Close court', async () => {
    const user = userEvent.setup()
    renderWith(start(2, 6))
    expect(offered(await courtMenu(user, 2), 2)).toEqual([board.closeCourt(2)])
  })

  it('a free court that isn’t the last: only Close court too (T10.8)', async () => {
    const user = userEvent.setup()
    renderWith(start(3, 6))
    for (const n of [1, 2, 3]) expect(optionsButton(n), `court ${n}`).toBeInTheDocument()
    expect(offered(await courtMenu(user, 2), 2)).toEqual([board.closeCourt(2)])
  })

  it('no options button when nothing applies: the only court, free', () => {
    renderWith(start(1, 3))
    expect(court(1)).toHaveTextContent(board.waiting)
    expect(optionsButton(1)).toBeNull()
  })

  it('Close court on a busy last court: it stays until its game ends, and its card says so', async () => {
    const user = userEvent.setup()
    renderWith(start(2, 10))
    await user.click((await courtMenu(user, 2)).getByRole('button', { name: board.closeCourt(2) }))
    expect(saved()).toMatchObject({ courts: 2, closing: [2] })
    expect(court(2)).toHaveTextContent(board.courtClosing)
    expect(court(1)).not.toHaveTextContent(board.courtClosing)
  })

  it('Close court on a free last court takes it away at once', async () => {
    const user = userEvent.setup()
    renderWith(start(2, 6))
    await user.click((await courtMenu(user, 2)).getByRole('button', { name: board.closeCourt(2) }))
    expect(saved().courts).toBe(1)
    expect(screen.queryByRole('region', { name: `${board.court} 2` })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Escape closes the menu and changes nothing', async () => {
    const user = userEvent.setup()
    const s = start(2, 10)
    renderWith(s)
    await courtMenu(user, 2)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(saved()).toEqual(s)
  })
})

// ---------- the courts row ----------

describe('the courts row (T10.3a)', () => {
  it('has only how many courts are open and Add a court; no Close court (T10.8, user 2026-12-24)', () => {
    renderWith(start(3, 10))
    expect(screen.getByText(board.courtsOpen(3))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: board.addCourt })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /^Close court/ })).toBeNull()
  })

  it('1 court open: it can’t be closed, and one can be added', async () => {
    const user = userEvent.setup()
    renderWith(start(1, 10))
    expect(screen.getByText(board.courtsOpen(1))).toBeInTheDocument()
    expect(offered(await courtMenu(user, 1), 1)).toEqual([board.replaceOpen, board.score.none])
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: board.addCourt }))
    expect(screen.getByText(board.courtsOpen(2))).toBeInTheDocument()
    // The new court fills from the line, and can be closed.
    expect(sides(2)).toHaveLength(2)
    expect((await courtMenu(user, 2)).getByRole('button', { name: board.closeCourt(2) })).toBeEnabled()
  })

  it('12 courts open: none can be added, and the hint says why; any can be closed', async () => {
    const user = userEvent.setup()
    renderWith(start(12, 10))
    expect(screen.getByText(board.courtsOpen(12))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: board.addCourt })).toBeDisabled()
    expect(screen.getByRole('button', { name: board.addCourt })).toHaveAccessibleDescription(board.courtsMax)
    for (const n of [1, 7, 12]) {
      expect((await courtMenu(user, n)).getByRole('button', { name: board.closeCourt(n) })).toBeEnabled()
      await user.keyboard('{Escape}')
    }
  })
})
