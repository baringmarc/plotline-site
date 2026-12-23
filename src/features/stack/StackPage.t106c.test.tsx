// T10.6c Americano and Mexicano refill a court at once: the organizer's board (TASKS.md Milestone 10; the user,
// 2026-12-23: "why are we waiting for all courts to finish … we should immediately fill it in"). Acceptance: "both
// formats in singles and doubles: a court refills at once while others play, … a skipped game, … and undo; no text still
// says rounds wait". Who goes on, and in which teams, is the engine's (engine.t106c.test.ts); adding a court is in
// StackPage.t94, the next game in StackPage.next.t103a and StackPage.line.t103b.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import type { Format, Play, Session } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']
const BOTH: [Format, Play][] = [
  ['americano', 'doubles'],
  ['americano', 'singles'],
  ['mexicano', 'doubles'],
  ['mexicano', 'singles'],
]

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

/** 2 courts and one court's worth waiting. */
const start = (format: Format, play: Play) =>
  fillCourts(createSession({ format, play, courts: 2, names: NAMES.slice(0, play === 'singles' ? 6 : 12) }))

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
const on = (s: Session, n: number) => s.games.find((g) => g.status === 'playing' && g.court === n)
const names = (s: Session, ids: readonly string[]) => ids.map((id) => s.players.find((p) => p.id === id)!.name)

/** Taps the first side on court `n`: it won 11–6 (T10.3a). */
async function score(user: User, n: number) {
  await user.click(within(court(n)).getAllByRole('button', { name: (name) => name.endsWith(board.sideWon('', n)) })[0])
  await user.click(within(screen.getByRole('dialog', { name: board.score.title(n) })).getByRole('button', { name: board.score.points(6) }))
}
/** Court options → No score. */
async function noScore(user: User, n: number) {
  await user.click(within(court(n)).getByRole('button', { name: board.courtOptions(n) }))
  await user.click(within(screen.getByRole('dialog', { name: board.courtMenu(n) })).getByRole('button', { name: board.score.none }))
}

/** Court `n` holds a new game of those who were waiting; the other court is as it was. */
function expectRefilled(before: Session, n: number) {
  const s = saved()
  const next = on(s, n)
  expect(next, `a game on court ${n}`).toBeDefined()
  expect(names(s, [...next!.teamA, ...next!.teamB]).sort()).toEqual(names(before, before.line).sort())
  for (const name of names(before, before.line)) expect(court(n)).toHaveTextContent(name)
  expect(within(court(n)).queryByText(before.play === 'singles' ? board.waitingSingles : board.waiting)).toBeNull()
  const other = n === 1 ? 2 : 1
  expect(on(s, other)).toEqual(on(before, other))
}

// ---------- the board ----------

describe.each(BOTH)('%s %s: a court refills at once on the board (T10.6c)', (format, play) => {
  it('a score puts those waiting on that court while the other plays on; Undo gives back exactly the earlier session', async () => {
    const user = userEvent.setup()
    const before = start(format, play)
    renderWith(before)
    await score(user, 1)
    expect(saved().games[0]).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 6 })
    expectRefilled(before, 1)

    await user.click(screen.getByRole('button', { name: board.undo }))
    expect(saved()).toEqual(before)
    const back = on(before, 1)!
    for (const name of names(before, [...back.teamA, ...back.teamB])) expect(court(1)).toHaveTextContent(name)
  })

  it('no score does too, on the last court', async () => {
    const user = userEvent.setup()
    const before = start(format, play)
    renderWith(before)
    await noScore(user, 2)
    expect(saved().games[1].status).toBe('skipped')
    expectRefilled(before, 2)
  })

  it('nothing on the board speaks of rounds, before or after a game ends', async () => {
    const user = userEvent.setup()
    const { container } = renderWith(start(format, play))
    const rounds = /\brounds?\b(?![\s-]*robin)/i
    expect(container.textContent).not.toMatch(rounds)
    await score(user, 1)
    expect(container.textContent).not.toMatch(rounds)
  })
})
