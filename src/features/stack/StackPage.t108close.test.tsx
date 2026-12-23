// T10.8 Close any court: the organizer's page (TASKS.md Milestone 10, T10.8, Acceptance (user, 2026-12-24); SPEC §6 row
// of 2026-12-24). "the row under the courts has only '2 courts open' and Add a court; Close court N is in every court's
// own menu, beside Replace a player and No score, so Court 1 can close while Courts 2 and 3 run on … closing the first,
// a middle and the last court, free (goes at once) and busy (after its game); the others keep their numbers, games and
// colours; … several courts closing at once, each with its own Keep court; the last court left open can't be closed; Add
// a court; the save, undo, TV, … recap and Next game after Court 1 closes; saves … from before still load."
//
// Plan names: each court a region "Court N" (`openCourts`); its menu (`board.courtOptions(n)`, dialog
// `board.courtMenu(n)`) has `board.closeCourt(n)`, with the hint `board.closeCourtHint` while a game is on, or
// `board.keepCourt` when it's closing; `board.courtsOpen(n)` counts the open ones. Undo of each of these is in
// StackPage.t102.test.tsx; two courts and the closing words are in StackPage.t94close.test.tsx.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { closeCourt, createSession, fillCourts, recordScore, serialize, timeOut } from './engine'
import { StackPage } from './StackPage'
import { STACK_STORAGE_KEY, loadStack, saveStack } from './storage'
import type { Session } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board, session: menu, tv, end, ended } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned']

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
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

type User = ReturnType<typeof userEvent.setup>

/** Fair rotation, three busy courts: Ana to Dee on 1, Eli to Hal on 2, Ida to Lu on 3; Mo and Ned wait. */
const three = () => fillCourts(createSession({ format: 'fair', courts: 3, names: NAMES }))

/** Three courts, 12 players: this court's game is scored and one of its players rests, so three wait and it stays free. */
function freeOn(court: number): Session {
  const s = fillCourts(createSession({ format: 'fair', courts: 3, names: NAMES.slice(0, 12) }))
  const g = s.games.find((x) => x.court === court)!
  return fillCourts(timeOut(recordScore(s, g.id, 11, 5), g.teamA[0]))
}

const page = () => (
  <MemoryRouter initialEntries={['/paddle-stack']}>
    <StackPage />
  </MemoryRouter>
)
function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(page())
}
const saved = () => loadStack()!.session
const playingOn = (s: Session, n: number) => s.games.find((g) => g.court === n && g.status === 'playing')
const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
/** The courts on the page, by their headings, in order. */
const shown = () =>
  screen
    .queryAllByRole('region', { name: new RegExp(`^${board.court} \\d+$`) })
    .map((r) => within(r).getAllByRole('heading')[0].textContent?.trim())
const courtsNamed = (...numbers: number[]) => numbers.map((n) => `${board.court} ${n}`)
const closingLine = (n: number) => within(court(n)).queryByText(board.courtClosing)

async function courtMenu(user: User, n: number) {
  await user.click(within(court(n)).getByRole('button', { name: board.courtOptions(n) }))
  return within(screen.getByRole('dialog', { name: board.courtMenu(n) }))
}
const pick = async (user: User, n: number, item: string) => user.click((await courtMenu(user, n)).getByRole('button', { name: item }))
/** Which of Close court N and Keep court the court's menu offers; none when it has no menu. */
async function offered(user: User, n: number) {
  if (!within(court(n)).queryByRole('button', { name: board.courtOptions(n) })) return []
  const items = await courtMenu(user, n)
  const found = [board.closeCourt(n), board.keepCourt].filter((name) => items.queryByRole('button', { name }))
  await user.keyboard('{Escape}')
  return found
}
/** The first side wins 11–5, in two taps. */
async function score(user: User, n: number) {
  await user.click(within(court(n)).getAllByRole('button', { name: (name) => name.endsWith(board.sideWon('', n)) })[0])
  await user.click(within(screen.getByRole('dialog', { name: board.score.title(n) })).getByRole('button', { name: board.score.points(5) }))
}
async function sessionMenu(user: User, item: string) {
  await user.click(screen.getByRole('button', { name: menu.menu }))
  await user.click(within(screen.getByRole('dialog', { name: menu.menu })).getByRole('button', { name: item }))
}

// ---------- one court ----------

describe('closing any court from its own menu (T10.8)', () => {
  it('every court’s menu has its own Close court, and the row under the courts none', async () => {
    const user = userEvent.setup()
    renderWith(three())
    expect(screen.getByText(board.courtsOpen(3))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Close court/ })).toBeNull()
    for (const n of [1, 2, 3]) {
      const items = await courtMenu(user, n)
      for (const name of [board.replaceOpen, board.score.none, board.closeCourt(n)]) expect(items.getByRole('button', { name })).toBeEnabled()
      expect(items.getByRole('button', { name: board.closeCourt(n) })).toHaveAccessibleDescription(board.closeCourtHint)
      expect(items.getAllByRole('button', { name: /^Close court/ }), 'only this court').toHaveLength(1)
      await user.keyboard('{Escape}')
    }
  })

  it.each([
    [1, [2, 3], [1]],
    [2, [1, 3], [2]],
    [3, [1, 2], undefined],
  ])('Court %i, busy: it says so until its game ends, then goes; the others keep their numbers, games and colours', async (n, others, closed) => {
    const user = userEvent.setup()
    const s = three()
    renderWith(s)
    await pick(user, n, board.closeCourt(n))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(shown()).toEqual(courtsNamed(1, 2, 3))
    expect(closingLine(n)).toBeInTheDocument()
    for (const c of others) expect(closingLine(c), `court ${c}`).toBeNull()
    expect(saved()).toEqual({ ...s, closing: [n] })
    expect(screen.getByText(board.courtsOpen(3))).toBeInTheDocument()

    await score(user, n)
    expect(shown()).toEqual(courtsNamed(...others))
    expect(screen.getByText(board.courtsOpen(2))).toBeInTheDocument()
    expect(screen.queryByText(board.courtClosing)).toBeNull()
    const after = saved()
    expect(after.closed).toEqual(closed)
    expect(after.closing).toBeUndefined()
    expect(playingOn(after, n)).toBeUndefined()
    // Six wait, enough for a game, and nobody went on the closed court.
    expect(after.line).toHaveLength(6)
    for (const c of others) {
      expect(playingOn(after, c)).toEqual(playingOn(s, c))
      expect(court(c)).toHaveClass(`tone-${c}`)
    }
  })

  it.each([
    [1, [2, 3], [1]],
    [2, [1, 3], [2]],
    [3, [1, 2], undefined],
  ])('Court %i, free: it goes at once', async (n, others, closed) => {
    const user = userEvent.setup()
    const s = freeOn(n)
    renderWith(s)
    expect(court(n)).toHaveTextContent(board.waiting)
    const items = await courtMenu(user, n)
    expect(items.getByRole('button', { name: board.closeCourt(n) }), 'no game to wait for').not.toHaveAccessibleDescription(board.closeCourtHint)
    await user.click(items.getByRole('button', { name: board.closeCourt(n) }))
    expect(shown()).toEqual(courtsNamed(...others))
    expect(screen.queryByText(board.courtClosing)).toBeNull()
    expect(saved().closed).toEqual(closed)
    expect(saved().closing).toBeUndefined()
    expect(saved().games).toEqual(s.games)
  })

  it('No score on a closing Court 1 closes it too', async () => {
    const user = userEvent.setup()
    renderWith(closeCourt(three(), 1))
    await pick(user, 1, board.score.none)
    expect(shown()).toEqual(courtsNamed(2, 3))
    expect(saved()).toMatchObject({ courts: 3, closed: [1] })
  })

  it('Courts 2 and 3 play on and refill after Court 1 has closed', async () => {
    const user = userEvent.setup()
    renderWith(closeCourt(three(), 1))
    await score(user, 1)
    await score(user, 3)
    expect(shown()).toEqual(courtsNamed(2, 3))
    for (const name of ['Mo', 'Ned', 'Ana', 'Ben']) expect(court(3)).toHaveTextContent(name)
    await score(user, 2)
    for (const name of ['Cy', 'Dee', 'Ida', 'Jo']) expect(court(2)).toHaveTextContent(name)
    expect(shown()).toEqual(courtsNamed(2, 3))
  })
})

// ---------- several courts, and the last one ----------

describe('several courts closing at once (T10.8)', () => {
  it('Courts 1 and 3: each has its own Keep court, and Court 2, the one that stays, can’t be closed', async () => {
    const user = userEvent.setup()
    renderWith(three())
    await pick(user, 1, board.closeCourt(1))
    await pick(user, 3, board.closeCourt(3))
    expect(saved().closing).toEqual([1, 3])
    for (const n of [1, 3]) {
      expect(closingLine(n), `court ${n}`).toBeInTheDocument()
      expect(await offered(user, n), `court ${n}`).toEqual([board.keepCourt])
    }
    expect(closingLine(2)).toBeNull()
    expect(await offered(user, 2)).toEqual([])
  })

  it('Keep court on one leaves the other closing', async () => {
    const user = userEvent.setup()
    renderWith(closeCourt(closeCourt(three(), 1), 3))
    await pick(user, 1, board.keepCourt)
    expect(saved().closing).toEqual([3])
    expect(closingLine(1)).toBeNull()
    expect(closingLine(3)).toBeInTheDocument()
    // Two stay now, so either can be closed.
    expect(await offered(user, 1)).toEqual([board.closeCourt(1)])
    expect(await offered(user, 2)).toEqual([board.closeCourt(2)])
    // Court 1 refills after its game.
    await score(user, 1)
    expect(shown()).toEqual(courtsNamed(1, 2, 3))
    expect(playingOn(saved(), 1)).toBeDefined()
  })

  it('both go after their games, and the last court left open can’t be closed, whatever its number', async () => {
    const user = userEvent.setup()
    renderWith(closeCourt(closeCourt(three(), 1), 3))
    await score(user, 1)
    expect(shown()).toEqual(courtsNamed(2, 3))
    expect(closingLine(3)).toBeInTheDocument()
    await score(user, 3)
    expect(shown()).toEqual(courtsNamed(2))
    expect(screen.getByText(board.courtsOpen(1))).toBeInTheDocument()
    expect(await offered(user, 2)).toEqual([])
    expect(screen.queryByRole('button', { name: /^Close court/ })).toBeNull()
  })
})

// ---------- Add a court ----------

describe('Add a court after one has closed (T10.8)', () => {
  it('opens Court 1 again, in its place and filled at once, then Court 4', async () => {
    const user = userEvent.setup()
    renderWith(closeCourt(three(), 1))
    await score(user, 1)
    await user.click(screen.getByRole('button', { name: board.addCourt }))
    expect(shown()).toEqual(courtsNamed(1, 2, 3))
    expect(court(1)).toHaveClass('tone-1')
    for (const name of ['Mo', 'Ned', 'Ana', 'Ben']) expect(court(1)).toHaveTextContent(name)
    expect(saved().closed).toBeUndefined()
    await user.click(screen.getByRole('button', { name: board.addCourt }))
    expect(shown()).toEqual(courtsNamed(1, 2, 3, 4))
    expect(screen.getByText(board.courtsOpen(4))).toBeInTheDocument()
  })

  it('Court 5 of 12 closed: 11 are open, so one can be added; with 12 open again, none can', async () => {
    const user = userEvent.setup()
    renderWith(fillCourts(closeCourt(createSession({ format: 'fair', courts: 12, names: NAMES }), 5)))
    const add = () => screen.getByRole('button', { name: board.addCourt })
    expect(screen.getByText(board.courtsOpen(11))).toBeInTheDocument()
    expect(add()).toBeEnabled()
    expect(screen.queryByText(board.courtsMax)).toBeNull()
    await user.click(add())
    expect(shown()).toEqual(courtsNamed(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12))
    expect(add()).toBeDisabled()
    expect(add()).toHaveAccessibleDescription(board.courtsMax)
  })
})

// ---------- the rest of the page ----------

describe('the page after Court 1 closes (T10.8)', () => {
  /** Court 1 closed after its game: Mo, Ned, Ana, Ben, Cy and Dee wait. */
  const closedOne = () => {
    const s = closeCourt(three(), 1)
    return fillCourts(recordScore(s, playingOn(s, 1)!.id, 11, 5))
  }

  it('Next game is still known, and goes on Court 2', async () => {
    const user = userEvent.setup()
    renderWith(closedOne())
    const next = screen.getByRole('region', { name: board.nextGame })
    for (const name of ['Mo', 'Ned', 'Ana', 'Ben']) expect(next).toHaveTextContent(name)
    expect(next).not.toHaveTextContent('Dee')
    await score(user, 2)
    for (const name of ['Mo', 'Ned', 'Ana', 'Ben']) expect(court(2)).toHaveTextContent(name)
  })

  it('a reload shows Courts 2 and 3', () => {
    const { unmount } = renderWith(closedOne())
    unmount()
    render(page())
    expect(shown()).toEqual(courtsNamed(2, 3))
    expect(screen.getByText(board.courtsOpen(2))).toBeInTheDocument()
  })

  it('TV mode shows Courts 2 and 3 only', async () => {
    const user = userEvent.setup()
    renderWith(closedOne())
    await sessionMenu(user, tv.open)
    expect(screen.getByRole('button', { name: tv.exit })).toBeInTheDocument()
    expect(shown()).toEqual([`${tv.court} 2`, `${tv.court} 3`])
  })

  it('the recap counts the two courts still open', async () => {
    const user = userEvent.setup()
    renderWith(closedOne())
    await sessionMenu(user, end.button)
    await user.click(screen.getByRole('button', { name: end.yes }))
    const recap = screen.getByRole('region', { name: ended.title })
    expect(recap).toHaveTextContent('1 game, 2 courts')
    expect(recap).not.toHaveTextContent('3 courts')
  })
})

// ---------- a save from before ----------

describe('a session saved before this change (T10.8)', () => {
  it.each([4, 5, 6])('version %i with `closing: true`: the last court is closing, and Keep court undoes it', async (version) => {
    const user = userEvent.setup()
    const save = JSON.parse(serialize(three())) as { version: number; session: Record<string, unknown> }
    save.version = version
    save.session.closing = true
    localStorage.setItem(STACK_STORAGE_KEY, JSON.stringify({ ended: false, session: JSON.stringify(save) }))
    render(page())
    expect(shown()).toEqual(courtsNamed(1, 2, 3))
    expect(closingLine(3)).toBeInTheDocument()
    for (const n of [1, 2]) expect(closingLine(n), `court ${n}`).toBeNull()
    await pick(user, 3, board.keepCourt)
    expect(closingLine(3)).toBeNull()
    expect(saved()).toEqual(three())
  })
})
