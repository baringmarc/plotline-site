// T9.4 Add or remove a court during a session: the organizer's board (TASKS.md Milestone 9; SPEC §4; SPEC §6 rows
// of 2026-12-07). Do (the user's calls): "the board gets **+ Court** and **− Court**. − Court removes only the
// highest-numbered court and only while no game is on it (refused with its own code otherwise, and the button says
// why). A new court fills at once … (`fillCourts` after the action) … The TV board and the live snapshot follow".
// Acceptance: "tests cover adding a court …, removing a free last court, refusing a busy one and refusing past 1 and
// 12, the TV and the snapshot showing the new count". Since T10.6c (user, 2026-12-23) a new court fills at once in
// Americano and Mexicano too, instead of from the next round.
// Plan names (renamed by T10.3a): in `Board`, a row under the courts with `board.courtsOpen(n)` ("2 courts open") and
// `board.addCourt` ("Add a court"), disabled at 12 courts with the hint `board.courtsMax`. Each side of a game is a
// button on its court card, `board.sideWon(team, n)`. Changed by the user on 2026-12-08: a busy court closes after its
// game, with Keep court to undo. Changed by the user on 2026-12-24 (T10.8 Acceptance; SPEC §6 row of 2026-12-24): any
// court can close, and `board.closeCourt(n)` ("Close court 2") is in each court's own menu instead of the row; the only
// court has none, and `board.courtClosingHint` is gone. More on closing is in `StackPage.t94close.test.tsx` and
// `StackPage.t108close.test.tsx`. Copy in `src/config/paddleStack.ts` under `board`, re-exported through `site.ts`.
// Accessible structure as in StackPage.test.tsx: each court a region "Court N".
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore, timeOut } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import type { Format, Session } from './types'

/** A team's names as one text on the TV: the innermost element holding it. */
const teamText = (text: string) => (_: string, el: Element | null) =>
  !!el && el.textContent === text && ![...el.children].some((c) => c.textContent === text)

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board, session: menu, tv } = paddleStack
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

const start = (format: Format, courts: number, count: number) =>
  fillCourts(createSession({ format, courts, names: NAMES.slice(0, count) }))

function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}

type User = ReturnType<typeof userEvent.setup>
const courtLabel = new RegExp(`^${board.court} \\d+$`)
const courtHeadings = () =>
  screen.queryAllByRole('region', { name: courtLabel }).map((r) => within(r).getAllByRole('heading')[0].textContent?.trim())
const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
/** A side of the game on court `n` (T10.3a). */
const side = (n: number, team: string) => within(court(n)).getByRole('button', { name: board.sideWon(team, n) })
const upNext = () => screen.getByRole('region', { name: board.upNext })
const openTv = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: menu.menu }))
  await user.click(within(screen.getByRole('dialog', { name: menu.menu })).getByRole('button', { name: tv.open }))
}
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
const saved = () => loadStack()!.session
const playingOn = (s: Session, n: number) => s.games.find((g) => g.court === n && g.status === 'playing')

// ---------- copy ----------

describe('the court-count copy (T9.4)', () => {
  it('is in paddleStack.board, as the plan names it', () => {
    // Renamed by T10.3a (they were "+ Court" and "− Court").
    expect(board.addCourt).toBe('Add a court')
    expect(board.closeCourt(3)).toBe('Close court 3')
    expect(board.courtsOpen(3)).toBe('3 courts open')
    expect(board.courtsOpen(1)).toBe('1 court open')
    // T9.4 (user, 2026-12-08): the "in use" hint is gone; a busy court closes after its game instead.
    expect('courtBusy' in board).toBe(false)
    expect(board.courtsMax).toBe('12 courts is the most.')
  })
})

// ---------- the buttons ----------

describe('the board shows Add a court, and Close court in each court’s menu (T9.4, T10.3a, T10.8)', () => {
  it('reads "2 courts open" with "Add a court" only; "Close court N" is in the menu of each court', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 2, 6))
    expect(screen.getByText(board.courtsOpen(2))).toBeInTheDocument()
    expect(addButton()).toHaveTextContent(board.addCourt)
    expect(addButton()).toBeEnabled()
    expectNoCloseButton()
    // Any court can be closed, not only the highest-numbered one.
    for (const n of [1, 2]) {
      const item = (await courtMenu(user, n)).getByRole('button', { name: board.closeCourt(n) })
      expect(item).toHaveTextContent(board.closeCourt(n))
      expect(item).toBeEnabled()
      await user.keyboard('{Escape}')
    }
  })
})

// ---------- adding ----------

describe('adding a court in a continuous format fills it at once from the front of the line (T9.4)', () => {
  it('Fair rotation: Add a court adds Court 2 and the four at the front of the line go on it', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 1, 8))
    expect(screen.queryByRole('region', { name: `${board.court} 2` })).toBeNull()
    await user.click(addButton())
    expect(side(2, 'Eli & Gus')).toBeInTheDocument()
    expect(side(2, 'Fay & Hal')).toBeInTheDocument()
    expect(within(court(2)).queryByText(board.waiting)).toBeNull()
    expect(within(upNext()).getByText(board.lineEmpty)).toBeInTheDocument()
    const s = saved()
    expect(s.courts).toBe(2)
    expect(playingOn(s, 2)).toBeDefined()
    // Court 1 is untouched.
    expect(side(1, 'Ana & Cy')).toBeInTheDocument()
  })

  it('the new court can be closed too, while its game plays (user, 2026-12-08), and so can Court 1 now that it isn’t the only one', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 1, 8))
    await user.click(addButton())
    expect(playingOn(saved(), 2)).toBeDefined()
    expect(await closeOffered(user, 2)).toBe(true)
    expect(await closeOffered(user, 1)).toBe(true)
    expect(screen.queryByText(board.courtClosing)).toBeNull()
  })
})

describe('adding a court in Americano and Mexicano fills it at once (T10.6c; from the next round before)', () => {
  it.each(['americano', 'mexicano'] as const)('%s: Court 2 opens with a game on it, and Court 1 refills when its game ends', async (format) => {
    const user = userEvent.setup()
    renderWith(start(format, 1, 8))
    const first = playingOn(saved(), 1)!
    await user.click(addButton())
    expect(saved().courts).toBe(2)
    expect(within(court(2)).queryByText(board.waiting)).toBeNull()
    for (const name of ['Eli', 'Fay', 'Gus', 'Hal']) expect(court(2)).toHaveTextContent(name)
    const added = playingOn(saved(), 2)!
    expect(playingOn(saved(), 1)).toEqual(first)
    expect(saved().line).toEqual([])

    // Court 1 ends: the first side wins 11–6, in two taps (T10.3a).
    await user.click(within(court(1)).getAllByRole('button', { name: (name) => name.endsWith(board.sideWon('', 1)) })[0])
    await user.click(within(screen.getByRole('dialog', { name: board.score.title(1) })).getByRole('button', { name: board.score.points(6) }))
    expect(saved().games[0]).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 6 })

    const s = saved()
    expect(playingOn(s, 1)).toBeDefined()
    expect(within(court(1)).queryByText(board.waiting)).toBeNull()
    expect(playingOn(s, 2)).toEqual(added)
    expect(s.line).toEqual([])
  })
})

// ---------- removing ----------

describe('removing a free last court (T9.4)', () => {
  it('Close court removes the free Court 2; the board and the save show one court', async () => {
    const user = userEvent.setup()
    // Six players on two courts: court 1 plays, Eli and Fay wait, court 2 is free.
    renderWith(start('fair', 2, 6))
    expect(within(court(2)).getByText(board.waiting)).toBeInTheDocument()
    await closeFromMenu(user, 2)
    expect(screen.queryByRole('region', { name: `${board.court} 2` })).toBeNull()
    expect(court(1)).toBeInTheDocument()
    expect(courtHeadings()).toEqual([`${board.court} 1`])
    expect(saved().courts).toBe(1)
    expect(screen.getByText(board.courtsOpen(1))).toBeInTheDocument()
    // Now there is one court, and the last one open can't be closed.
    expect(await closeOffered(user, 1)).toBe(false)
  })

  it('a court whose game has ended can go; the save still loads after a reload, with that game kept', async () => {
    const user = userEvent.setup()
    // Two courts: court 2's game is scored, and one of its players takes a time out, so court 2 can't refill.
    let s = start('fair', 2, 8)
    const g2 = playingOn(s, 2)!
    s = recordScore(s, g2.id, 11, 7)
    s = fillCourts(timeOut(s, g2.teamA[0]))
    expect(playingOn(s, 2)).toBeUndefined()
    const view = renderWith(s)

    await closeFromMenu(user, 2)
    const after = loadStack()
    expect(after).not.toBeNull()
    expect(after!.session.courts).toBe(1)
    expect(after!.session.games.find((g) => g.id === g2.id)).toMatchObject({ court: 2, status: 'scored', scoreA: 11, scoreB: 7 })

    // A reload shows the board with one court, not the start screen.
    view.unmount()
    render(
      <MemoryRouter initialEntries={['/paddle-stack']}>
        <StackPage />
      </MemoryRouter>,
    )
    expect(courtHeadings()).toEqual([`${board.court} 1`])
  })
})

describe('a busy court is not removed at once: it closes after its game (T9.4, user 2026-12-08)', () => {
  it('Close court is offered while a game plays on the last court; tapping it keeps the court and its game, marked closing', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 2, 8))
    const remove = (await courtMenu(user, 2)).getByRole('button', { name: board.closeCourt(2) })
    expect(remove).toBeEnabled()
    await user.click(remove)
    expect(court(2)).toBeInTheDocument()
    expect(side(2, 'Eli & Gus')).toBeInTheDocument()
    expect(within(court(2)).getByText(board.courtClosing)).toBeInTheDocument()
    const s = saved()
    expect(s.courts).toBe(2)
    expect(s.closing).toEqual([2])
    expect(playingOn(s, 2)).toBeDefined()
    expect(await closeOffered(user, 2)).toBe(false)
    expectNoCloseButton()
  })

  it('no court says it’s closing while the last court is free', () => {
    renderWith(start('fair', 2, 6))
    expect(court(2)).toBeInTheDocument()
    expect(screen.queryByText(board.courtClosing)).toBeNull()
  })
})

describe('refusing past 1 and 12 (T9.4)', () => {
  it('one court: Close court isn’t offered, free or busy', async () => {
    const user = userEvent.setup()
    const { unmount } = renderWith(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 2) }))
    expect(await closeOffered(user, 1)).toBe(false)
    expectNoCloseButton()
    unmount()
    renderWith(start('fair', 1, 6))
    expect(playingOn(saved(), 1)).toBeDefined()
    expect(await closeOffered(user, 1)).toBe(false)
    expectNoCloseButton()
    expect(addButton()).toBeEnabled()
  })

  it('12 courts: Add a court is disabled and the hint says 12 is the most', () => {
    renderWith(start('fair', 12, 10))
    expect(addButton()).toBeDisabled()
    expect(screen.getByText(board.courtsMax)).toBeInTheDocument()
  })

  it('from 11 courts, Add a court adds Court 12, then is disabled with the hint', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 11, 10))
    expect(screen.queryByText(board.courtsMax)).toBeNull()
    await user.click(addButton())
    expect(court(12)).toBeInTheDocument()
    expect(courtHeadings()).toHaveLength(12)
    expect(saved().courts).toBe(12)
    expect(addButton()).toBeDisabled()
    expect(screen.getByText(board.courtsMax)).toBeInTheDocument()
  })
})

// ---------- the TV follows ----------

describe('the TV board follows the new count (T9.4)', () => {
  it('after Add a court, TV mode shows Court 2 with its players', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 1, 8))
    await user.click(addButton())
    await openTv(user)
    const c2 = screen.getByRole('region', { name: `${tv.court} 2` })
    // T10.5: the teams are one sentence for screen readers, "Eli & Gus vs Fay & Hal".
    expect(within(c2).getByText(teamText(`Eli & Gus ${tv.vs} Fay & Hal`))).toBeInTheDocument()
  })

  it('after Close court, TV mode no longer shows Court 2', async () => {
    const user = userEvent.setup()
    renderWith(start('fair', 2, 6))
    await closeFromMenu(user, 2)
    await openTv(user)
    expect(screen.getByRole('region', { name: `${tv.court} 1` })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: `${tv.court} 2` })).toBeNull()
  })
})
