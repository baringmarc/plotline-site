// T10.3a "Next game" on the organizer's board (TASKS.md Milestone 10; SPEC §6 rows of 2026-12-23).
// Do: "'Next game' shows the next four as paddles in their teams when the line already settles them; otherwise (…
// Winners stay, too few waiting) it shows who is at the front of the line, with no teams."
// Plan: "Region `board.nextGame` 'Next game' with 'vs' and `board.nextFree` 'First free court' when it's known;
// otherwise region `board.frontOfLine` 'Front of the line' with the first 2 or 4 waiting, no 'vs', or `board.lineEmpty`."
// Since T10.6c (user, 2026-12-23) Americano and Mexicano refill a court at once, so they show the next game like the
// others and `board.roundWait` ("The next round starts when every court is done.") is gone.
// Which game is next is `nextGame`'s job (engine.nextGame.t103a.test.ts); here, what the board shows of it.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { addMatch, createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import type { Format, Level, Session, Team } from './types'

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
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

const start = (format: Format, courts: number, count: number, more: Partial<Parameters<typeof createSession>[0]> = {}) =>
  fillCourts(createSession({ format, courts, names: NAMES.slice(0, count), ...more }))

function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}
const next = () => screen.getByRole('region', { name: board.nextGame })
const front = () => screen.getByRole('region', { name: board.frontOfLine })
const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
/** The players named in a region, in the order they are read, with "vs" where it stands. */
const read = (region: HTMLElement): string[] => [...(region.textContent!.match(new RegExp([...NAMES, board.vs].join('|'), 'g')) ?? [])]

describe('the next game, once the line settles it (T10.3a)', () => {
  it('its copy is in paddleStack.board, as the plan names it', () => {
    expect(board.nextGame).toBe('Next game')
    expect(board.nextFree).toBe('First free court')
    expect(board.frontOfLine).toBe('Front of the line')
  })

  it('shows the four in their teams, "vs" between them, for the first free court', () => {
    renderWith(start('fair', 1, 10))
    expect(read(next())).toEqual(['Eli', 'Gus', 'vs', 'Fay', 'Hal'])
    expect(next()).toHaveTextContent(board.nextFree)
    expect(screen.queryByRole('region', { name: board.frontOfLine })).toBeNull()
  })

  it('singles: one against one', () => {
    renderWith(start('fair', 1, 5, { play: 'singles' }))
    expect(read(next())).toEqual(['Cy', 'vs', 'Dee'])
  })

  it('a locked pair and a fixed match are shown as they will play', () => {
    const { unmount } = renderWith(start('fair', 1, 8, { locks: [['Eli', 'Fay']] }))
    expect(read(next())).toEqual(['Eli', 'Fay', 'vs', 'Gus', 'Hal'])
    unmount()
    const s = start('fair', 1, 8)
    const team = (...names: string[]) => names.map((n) => s.players.find((p) => p.name === n)!.id) as Team
    renderWith(addMatch(s, team('Eli', 'Hal'), team('Fay', 'Gus')))
    expect(read(next())).toEqual(['Eli', 'Hal', 'vs', 'Fay', 'Gus'])
  })

  it.each(['fair', 'skill-groups', 'winners-losers', 'americano', 'mexicano'] as const)('%s: the game it shows is the one that goes on', async (format) => {
    const user = userEvent.setup()
    renderWith(start(format, 1, 12))
    const shown = read(next())
    expect(shown).toHaveLength(5)
    await user.click(within(court(1)).getAllByRole('button', { name: (n) => n.endsWith(board.sideWon('', 1)) })[1])
    await user.click(within(screen.getByRole('dialog', { name: board.score.title(1) })).getByRole('button', { name: board.score.points(6) }))
    const s = loadStack()!.session
    const g = s.games.find((x) => x.status === 'playing')!
    const names = (ids: readonly string[]) => ids.map((id) => s.players.find((p) => p.id === id)!.name)
    expect(shown).toEqual([...names(g.teamA), 'vs', ...names(g.teamB)])
    // And the board has moved on to the four after them.
    expect(read(next())).not.toEqual(shown)
  })
})

describe('the front of the line, when the next game isn’t settled (T10.3a)', () => {
  const expectFront = (names: string[]) => {
    expect(screen.queryByRole('region', { name: board.nextGame })).toBeNull()
    expect(read(front()), 'names in line order, and no "vs"').toEqual(names)
    expect(front()).not.toHaveTextContent(board.nextFree)
  }

  it('too few waiting: shows who is', () => {
    renderWith(start('fair', 1, 7))
    expectFront(['Eli', 'Fay', 'Gus'])
  })

  it('Winners stay: the first four of the line, with no teams', () => {
    renderWith(start('winners-split', 1, 12))
    const line = loadStack()!.session.line.map((id) => loadStack()!.session.players.find((p) => p.id === id)!.name)
    expect(line.length).toBeGreaterThan(4)
    expectFront(line.slice(0, 4))
  })

  it('singles: the first two at most', () => {
    // Skill groups, 2 courts: Ana v Ben (Advanced) and Cy v Dee (Beginner). Eli (Advanced) plays Ana if court 1 ends
    // first, or Fay if court 2 does.
    const levels: Level[] = [3, 3, 1, 1, 3, 1, 2]
    renderWith(start('skill-groups', 2, 7, { play: 'singles', names: levels.map((level, i) => ({ name: NAMES[i], level })) }))
    expect(loadStack()!.session.line).toHaveLength(3)
    expectFront(['Eli', 'Fay'])
  })

  it.each(['americano', 'mexicano'] as const)('%s, with too few waiting: who is, and nothing about rounds (T10.6c)', (format) => {
    renderWith(start(format, 1, 7))
    expectFront(['Eli', 'Fay', 'Gus'])
    expect(front()).not.toHaveTextContent(/\brounds?\b/i)
    expect(board).not.toHaveProperty('roundWait')
  })

  it('nobody waiting: says so', () => {
    renderWith(start('fair', 1, 4))
    expectFront([])
    expect(within(front()).getByText(board.lineEmpty)).toBeInTheDocument()
  })
})
