// T9.4 Add or remove a court during a session: closing a busy last court on the organizer's board (TASKS.md
// Milestone 9; SPEC §4 "Courts during a session"; SPEC §6 row of 2026-12-08). Do (the user's call, 2026-12-08, after
// the phone check): "− Court on a free last court removes it at once; on a busy last court it marks the court
// **closing**: the court shows "Closing after this game" with a **Keep court** button to undo, the game is finished as
// usual, and when its result is in (or it's skipped, or cancelled) the court goes instead of refilling. In Winners stay
// all four leave a closing court, losers first (as at the win cap)." Acceptance (user, 2026-12-08): "tests cover −
// Court on a busy last court marking it closing, Keep court undoing it, the court going when its game is scored, won,
// skipped or cancelled (nobody starts on it), Winners stay sending all four off a closing court, and saves keeping a
// closing court".
// Plan names (renamed by T10.3a, which calls − Court "Close court 2" and + Court "Add a court"; changed by the user on
// 2026-12-24, T10.8 Acceptance and SPEC §6): Close court (`board.closeCourt(n)`) is only in each court's own menu
// (`board.courtOptions(n)`, dialog `board.courtMenu(n)`), while another court stays open; on a busy court it marks it
// closing (`closeCourt`). While closing, the court's card (region `${board.court} n`) shows `board.courtClosing`, and
// its menu has `board.keepCourt` (`keepCourt`) instead. `board.courtBusy` and `board.courtClosingHint` are gone. Add a
// court (`addCourt`) leaves the mark. Closing Court 1, a middle court or several is in StackPage.t108close.test.tsx.
// The TV shows nothing new. Copy in `src/config/paddleStack.ts` under `board`, re-exported through `site.ts`.
// (A game is cancelled only by removing a player on court, which the board doesn't offer; the engine tests cover it.)
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { closeCourt, createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import { TvBoard } from './TvBoard'
import type { Format, Session } from './types'

/** A team's names as one text on the TV: the innermost element holding it. */
const teamText = (text: string) => (_: string, el: Element | null) =>
  !!el && el.textContent === text && ![...el.children].some((c) => c.textContent === text)

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board, tv } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']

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

/** Two courts, ten players: Ana & Cy v Ben & Dee on 1, Eli & Gus v Fay & Hal on 2, Ida and Jo wait. */
const twoBusy = (format: Format = 'fair', scoring?: 'winner') =>
  fillCourts(createSession({ format, courts: 2, names: NAMES, scoring }))

const page = () => (
  <MemoryRouter initialEntries={['/paddle-stack']}>
    <StackPage />
  </MemoryRouter>
)

function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(page())
}

const courtLabel = new RegExp(`^${board.court} \\d+$`)
const courtHeadings = () =>
  screen.queryAllByRole('region', { name: courtLabel }).map((r) => within(r).getAllByRole('heading')[0].textContent?.trim())
const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
type User = ReturnType<typeof userEvent.setup>
/** A side of the game on court `n` (T10.3a). */
const side = (n: number, team: string) => within(court(n)).getByRole('button', { name: board.sideWon(team, n) })
const addButton = () => screen.getByRole('button', { name: board.addCourt })
/** Opens the court's menu, for its items. */
async function courtMenu(user: User, n: number) {
  await user.click(within(court(n)).getByRole('button', { name: board.courtOptions(n) }))
  return within(screen.getByRole('dialog', { name: board.courtMenu(n) }))
}
/** Close court N, from that court's own menu (T10.8). */
const closeFromMenu = async (user: User, n: number) => user.click((await courtMenu(user, n)).getByRole('button', { name: board.closeCourt(n) }))
/** Whether the court has a menu that offers Close court; closes the menu again. */
async function closeOffered(user: User, n: number) {
  if (!within(court(n)).queryByRole('button', { name: board.courtOptions(n) })) return false
  const offered = (await courtMenu(user, n)).queryByRole('button', { name: board.closeCourt(n) }) !== null
  await user.keyboard('{Escape}')
  return offered
}
/** Close court isn't in the row under the courts (T10.8, user 2026-12-24): with every menu closed, no button has it. */
const expectNoCloseButton = () => {
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('button', { name: /^Close court/ })).toBeNull()
}
/** Whether the court's menu offers Keep court; closes the menu again. */
async function keepOffered(user: User, n: number) {
  const offered = (await courtMenu(user, n)).queryByRole('button', { name: board.keepCourt }) !== null
  await user.keyboard('{Escape}')
  return offered
}
const keepCourtFromMenu = async (user: User, n: number) => user.click((await courtMenu(user, n)).getByRole('button', { name: board.keepCourt }))
const saved = () => loadStack()!.session
const playingOn = (s: Session, n: number) => s.games.find((g) => g.court === n && g.status === 'playing')
const lineNames = (s: Session) => s.line.map((id) => s.players.find((p) => p.id === id)!.name)

/** Team A wins with `a` points against `b`, through Other score (T10.3a). */
async function scoreCourt(user: User, n: number, a: string, b: string) {
  await user.click(within(court(n)).getAllByRole('button', { name: (name) => name.endsWith(board.sideWon('', n)) })[0])
  const sheet = within(screen.getByRole('dialog', { name: board.score.title(n) }))
  await user.click(sheet.getByRole('button', { name: board.score.other }))
  const [boxA, boxB] = sheet.getAllByRole('textbox')
  await user.type(boxA, a)
  await user.type(boxB, b)
  await user.click(sheet.getByRole('button', { name: board.saveScore }))
}

/** Renders two busy courts and picks Close court in Court 2's menu, so court 2 is closing. */
async function closingBoard(format: Format = 'fair', scoring?: 'winner') {
  const user = userEvent.setup()
  const view = renderWith(twoBusy(format, scoring))
  await closeFromMenu(user, 2)
  return { user, view }
}

// ---------- copy ----------

describe('the closing-court copy (T9.4, 2026-12-08)', () => {
  it('is in paddleStack.board, as the plan names it', () => {
    expect(board.courtClosing).toBe('Closing after this game')
    expect(board.keepCourt).toBe('Keep court')
    expect(board.closeCourt(3)).toBe('Close court 3')
    expect(board.closeCourtHint).toBe('After this game')
    expect(board.keepCourtHint).toBe('It goes on after this game')
  })

  it('the old hints are gone: "in use", and the row’s "Court 3 closes after this game." (T10.8)', () => {
    expect('courtBusy' in board).toBe(false)
    expect('courtClosingHint' in board).toBe(false)
  })
})

// ---------- marking a busy court closing ----------

describe('− Court on a busy last court marks it closing (T9.4, 2026-12-08)', () => {
  it('Close court is offered while a game plays on the last court, saying it closes after this game', async () => {
    const user = userEvent.setup()
    renderWith(twoBusy())
    expect(playingOn(saved(), 2)).toBeDefined()
    const item = (await courtMenu(user, 2)).getByRole('button', { name: board.closeCourt(2) })
    expect(item).toBeEnabled()
    expect(item).toHaveAccessibleDescription(board.closeCourtHint)
    await user.keyboard('{Escape}')
    expect(screen.queryByText(board.courtClosing)).toBeNull()
    expect(await keepOffered(user, 2)).toBe(false)
  })

  it('tapping it keeps Court 2 and its game, shows "Closing after this game" on that card and Keep court in its menu', async () => {
    const { user } = await closingBoard()
    // Its game can still be finished as usual.
    expect(side(2, 'Eli & Gus')).toBeEnabled()
    expect(side(2, 'Fay & Hal')).toBeEnabled()
    expect(within(court(2)).getByText(board.courtClosing)).toBeInTheDocument()
    const menu = await courtMenu(user, 2)
    expect(menu.getByRole('button', { name: board.keepCourt })).toBeEnabled()
    expect(menu.getByRole('button', { name: board.score.none })).toBeEnabled()
    expect(menu.queryByRole('button', { name: board.closeCourt(2) }), 'Keep court instead of Close court').toBeNull()
    await user.keyboard('{Escape}')
    // Only the court asked for is closing.
    expect(within(court(1)).queryByText(board.courtClosing)).toBeNull()
    expect(courtHeadings()).toEqual([`${board.court} 1`, `${board.court} 2`])
  })

  it('while Court 2 is closing, neither court can be closed: Court 2 already is, and Court 1 is the one that stays', async () => {
    const { user } = await closingBoard()
    expect(await closeOffered(user, 2)).toBe(false)
    expect(await closeOffered(user, 1)).toBe(false)
    expect(await keepOffered(user, 1)).toBe(false)
    expectNoCloseButton()
    expect(court(2)).toBeInTheDocument()
    expect(saved().courts).toBe(2)
  })

  it('the save keeps the closing court: courts 2, closing [2], the game still on court 2', async () => {
    await closingBoard()
    const s = saved()
    expect(s.courts).toBe(2)
    expect(s.closing).toEqual([2])
    expect(playingOn(s, 2)).toBeDefined()
  })

  it('a reload shows the court still closing, with Keep court', async () => {
    const { user, view } = await closingBoard()
    view.unmount()
    render(page())
    expect(within(court(2)).getByText(board.courtClosing)).toBeInTheDocument()
    expect(await keepOffered(user, 2)).toBe(true)
    expect(await closeOffered(user, 2)).toBe(false)
    expect(saved().closing).toEqual([2])
  })

  it('Close court on a free last court still removes it at once, with no closing mark', async () => {
    const user = userEvent.setup()
    renderWith(fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES.slice(0, 6) })))
    await closeFromMenu(user, 2)
    expect(courtHeadings()).toEqual([`${board.court} 1`])
    expect(saved().courts).toBe(1)
    expect(saved().closing).toBeUndefined()
    expect(screen.queryByText(board.courtClosing)).toBeNull()
  })

  it('one court: Close court isn’t offered', async () => {
    const user = userEvent.setup()
    renderWith(fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 4) })))
    expect(await closeOffered(user, 1)).toBe(false)
    expectNoCloseButton()
  })
})

// ---------- Keep court ----------

describe('Keep court undoes it (T9.4, 2026-12-08)', () => {
  it('tapping Keep court clears the mark: no closing line, no Keep court, Close court offered again, the save not closing', async () => {
    const { user } = await closingBoard()
    await keepCourtFromMenu(user, 2)
    expect(within(court(2)).queryByText(board.courtClosing)).toBeNull()
    expect(await keepOffered(user, 2)).toBe(false)
    expect(await closeOffered(user, 2)).toBe(true)
    expect(saved().closing).toBeUndefined()
    expect(saved().courts).toBe(2)
  })

  it('after Keep court, scoring court 2 refills it as usual', async () => {
    const { user } = await closingBoard()
    await keepCourtFromMenu(user, 2)
    await scoreCourt(user, 2, '11', '5')
    expect(saved().courts).toBe(2)
    expect(side(2, 'Ida & Eli')).toBeInTheDocument()
    expect(side(2, 'Jo & Fay')).toBeInTheDocument()
  })
})

// ---------- the court goes when its game ends ----------

describe('the closing court goes when its game ends, and nobody starts on it (T9.4, 2026-12-08)', () => {
  it('scored: Court 2 leaves the board, the four wait in line, the save has one court and nothing on court 2', async () => {
    const { user } = await closingBoard()
    await scoreCourt(user, 2, '11', '5')
    expect(screen.queryByRole('region', { name: `${board.court} 2` })).toBeNull()
    expect(courtHeadings()).toEqual([`${board.court} 1`])
    const s = saved()
    expect(s.courts).toBe(1)
    expect(s.closing).toBeUndefined()
    expect(playingOn(s, 2)).toBeUndefined()
    expect(lineNames(s)).toEqual(['Ida', 'Jo', 'Eli', 'Fay', 'Gus', 'Hal'])
    // Court 1 plays on; as the last court open it can't be closed, and nothing says closing.
    expect(side(1, 'Ana & Cy')).toBeInTheDocument()
    expect(await closeOffered(user, 1)).toBe(false)
    expect(screen.queryByText(board.courtClosing)).toBeNull()
    expect(screen.getByText(board.courtsOpen(1))).toBeInTheDocument()
  })

  it('skipped: Court 2 leaves the board and nobody starts on it', async () => {
    const { user } = await closingBoard()
    await user.click((await courtMenu(user, 2)).getByRole('button', { name: board.score.none }))
    expect(courtHeadings()).toEqual([`${board.court} 1`])
    const s = saved()
    expect(s.courts).toBe(1)
    expect(s.closing).toBeUndefined()
    expect(playingOn(s, 2)).toBeUndefined()
    expect(lineNames(s)).toEqual(['Ida', 'Jo', 'Eli', 'Fay', 'Gus', 'Hal'])
  })

  it('won (Winner only): Court 2 leaves the board and nobody starts on it', async () => {
    const { user } = await closingBoard('fair', 'winner')
    await user.click(side(2, 'Fay & Hal'))
    expect(courtHeadings()).toEqual([`${board.court} 1`])
    const s = saved()
    expect(s.courts).toBe(1)
    expect(s.closing).toBeUndefined()
    expect(playingOn(s, 2)).toBeUndefined()
    expect(s.games.find((g) => g.court === 2)).toMatchObject({ status: 'scored', winner: 'B' })
  })

  it('a game ending on Court 1 leaves Court 2 closing', async () => {
    const { user } = await closingBoard()
    await scoreCourt(user, 1, '11', '3')
    expect(courtHeadings()).toEqual([`${board.court} 1`, `${board.court} 2`])
    expect(within(court(2)).getByText(board.courtClosing)).toBeInTheDocument()
    expect(saved().closing).toEqual([2])
    expect(playingOn(saved(), 1)).toBeDefined()
  })
})

describe('Winners stay sends all four off a closing court, losers first (T9.4, 2026-12-08)', () => {
  it('Eli & Gus win on the closing Court 2: it leaves, and the line is Ida, Jo, then Fay, Hal, then Eli, Gus', async () => {
    const { user } = await closingBoard('winners-split')
    await scoreCourt(user, 2, '11', '5')
    expect(courtHeadings()).toEqual([`${board.court} 1`])
    const s = saved()
    expect(s.courts).toBe(1)
    expect(playingOn(s, 2)).toBeUndefined()
    expect(lineNames(s)).toEqual(['Ida', 'Jo', 'Fay', 'Hal', 'Eli', 'Gus'])
  })
})

// ---------- + Court while closing ----------

describe('Add a court while a court is closing (T9.4, 2026-12-08; the mark stays since T10.8, user 2026-12-24)', () => {
  it('adds Court 3 and leaves the mark: Court 2 keeps its game, still closing, with Keep court', async () => {
    const { user } = await closingBoard()
    await user.click(addButton())
    expect(courtHeadings()).toEqual([`${board.court} 1`, `${board.court} 2`, `${board.court} 3`])
    expect(within(court(2)).getByText(board.courtClosing)).toBeInTheDocument()
    expect(side(2, 'Eli & Gus')).toBeInTheDocument()
    expect(await keepOffered(user, 2)).toBe(true)
    // Ten players: Ida and Jo wait, so Court 3 is free. With two courts staying, either can be closed.
    expect(await closeOffered(user, 3)).toBe(true)
    expect(await closeOffered(user, 1)).toBe(true)
    const s = saved()
    expect(s.courts).toBe(3)
    expect(s.closing).toEqual([2])
  })
})

// ---------- the TV ----------

describe('the TV shows nothing new for a closing court (T9.4, 2026-12-08)', () => {
  it('a closing Court 2 is drawn with its players, with no closing line and no Keep court', () => {
    const s = closeCourt(twoBusy(), 2)
    expect(s.closing).toEqual([2])
    render(<TvBoard session={s} nowOn={null} onExit={() => {}} />)
    const c2 = screen.getByRole('region', { name: `${tv.court} 2` })
    // T10.5: the teams are one sentence for screen readers, "Eli & Gus vs Fay & Hal".
    expect(within(c2).getByText(teamText(`Eli & Gus ${tv.vs} Fay & Hal`))).toBeInTheDocument()
    expect(screen.queryByText(board.courtClosing)).toBeNull()
    expect(screen.queryByText(board.closeCourtHint)).toBeNull()
    expect(screen.queryByRole('button', { name: new RegExp(board.keepCourt) })).toBeNull()
  })
})
