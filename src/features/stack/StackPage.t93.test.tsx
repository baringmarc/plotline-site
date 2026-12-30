// T9.3 Winner-only scoring: the organizer's board (TASKS.md Milestone 9; SPEC §4 "Paddle Stack rules"; SPEC §6 rows
// of 2026-12-07). Do: "In Winner only a court's result is two buttons, "Team A won" / "Team B won" (with the team
// names), plus Skip; a game then holds `winner: 'A' | 'B'` and no scores … the points columns are hidden on the board".
// Plan names, since T10.3a: every court shows one button per side, named `paddleStack.board.sideWon(team, n)`
// ("Ana & Ben won, court 1"); in a Winner only session tapping one calls `recordWinner` at once, with no score sheet,
// and in a Points session it opens the sheet. No score is in the court menu (`board.courtOptions(n)`). The message
// after a result says `board.teamWon(team)` ("Ana & Ben won"). The
// standings table has no +/− column (`paddleStack.standings.diff` header) in a Winner only session.
// Accessible structure as in StackPage.test.tsx: each court a region "Court N".
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore, recordWinner } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import type { Session } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board } = paddleStack
const st = paddleStack.standings
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay']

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

/** One court of Fair rotation doubles: Ana & Cy v Ben & Dee on court 1, Eli and Fay waiting. */
const winnerBoard = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, scoring: 'winner' }))
const pointsBoard = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES }))

function renderWith(session: Session, ended = false) {
  saveStack({ session, ended })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}

const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
const side = (team: string) => within(court(1)).getByRole('button', { name: board.sideWon(team, 1) })
async function courtMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(within(court(1)).getByRole('button', { name: board.courtOptions(1) }))
  return within(screen.getByRole('dialog', { name: board.courtMenu(1) }))
}
const saved = () => loadStack()!.session
const standingsTable = () => screen.getByRole('table', { name: st.title })
/** A cell's text without the Win % under W–L (T12.2; StackPage.standings.t122.test.tsx has it). */
function own(cell: Element): string {
  const clone = cell.cloneNode(true) as Element
  clone.querySelectorAll('.st-rate-under').forEach((el) => el.remove())
  return clone.textContent!.trim()
}
const headers = (table: HTMLElement) => within(table).getAllByRole('columnheader').map(own)

describe('the team-won copy (T9.3)', () => {
  it('board.teamWon puts the team name first: "Ana & Ben won"', () => {
    expect(board.teamWon('Ana & Ben')).toBe('Ana & Ben won')
    expect(board.teamWon('Cy')).toBe('Cy won')
  })
})

describe('a court in a Winner only session (T9.3)', () => {
  it('shows a won button for each team (team A first), No score in the court menu, and no way to type a score', async () => {
    const user = userEvent.setup()
    renderWith(winnerBoard())
    const a = side('Ana & Cy')
    const b = side('Ben & Dee')
    expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const menu = await courtMenu(user)
    expect(menu.getByRole('button', { name: board.score.none })).toBeInTheDocument()
    expect(menu.queryByRole('button', { name: board.score.other })).toBeNull()
  })

  it("tapping team B's button records B as the winner with no scores, and the court refills", async () => {
    const user = userEvent.setup()
    renderWith(winnerBoard())
    await user.click(side('Ben & Dee'))
    const g1 = saved().games.find((g) => g.id === 'g1')!
    expect(g1.status).toBe('scored')
    expect(g1.winner).toBe('B')
    expect(g1.scoreA).toBeUndefined()
    expect(g1.scoreB).toBeUndefined()
    // Fair rotation: Eli, Fay, then the four in the order they came on → Eli & Ana v Fay & Ben.
    expect(screen.queryByRole('dialog'), 'no score sheet').toBeNull()
    expect(side('Eli & Ana')).toBeInTheDocument()
    expect(side('Fay & Ben')).toBeInTheDocument()
  })

  it("tapping team A's button records A as the winner", async () => {
    const user = userEvent.setup()
    renderWith(winnerBoard())
    await user.click(side('Ana & Cy'))
    expect(saved().games.find((g) => g.id === 'g1')).toMatchObject({ status: 'scored', winner: 'A' })
  })

  it('No score still skips the game (no winner)', async () => {
    const user = userEvent.setup()
    renderWith(winnerBoard())
    await user.click((await courtMenu(user)).getByRole('button', { name: board.score.none }))
    const g1 = saved().games.find((g) => g.id === 'g1')!
    expect(g1.status).toBe('skipped')
    expect(g1.winner).toBeUndefined()
  })

  it('in a Points session a side opens the score sheet and records nothing by itself', async () => {
    const user = userEvent.setup()
    const s = pointsBoard()
    renderWith(s)
    await user.click(side('Ana & Cy'))
    const sheet = within(screen.getByRole('dialog', { name: board.score.title(1) }))
    expect(sheet.getByRole('button', { name: board.score.points(7) })).toBeInTheDocument()
    expect(sheet.getByRole('button', { name: board.score.other })).toBeInTheDocument()
    expect(saved()).toEqual(s)
  })
})

describe('the board’s standings in a Winner only session (T9.3)', () => {
  it('has no +/− column, and shows the wins from the winner', async () => {
    const user = userEvent.setup()
    renderWith(winnerBoard())
    await user.click(side('Ben & Dee'))
    const table = standingsTable()
    expect(headers(table)).not.toContain(st.diff)
    expect(within(table).queryByRole('columnheader', { name: st.diff })).toBeNull()
    // T10.3b: the last games as dots, and one W–L column. T12.2: Win % after it.
    expect(headers(table)).toEqual([st.place, st.player, st.last, st.record, st.winRate])
    const cells = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((r) => [...r.querySelectorAll('td, th')].map(own))
    expect(cells.map(([place, name, , record, rate]) => [place, name, record, rate])).toEqual([
      ['1', 'Ben', '1–0', '100%'],
      ['1', 'Dee', '1–0', '100%'],
      ['3', 'Ana', '0–1', '0%'],
      ['3', 'Cy', '0–1', '0%'],
      ['3', 'Eli', '0–0', '—'],
      ['3', 'Fay', '0–0', '—'],
    ])
    // No cell holds a signed point difference.
    for (const cell of cells.flat()) expect(cell).not.toMatch(/^[+−]\d+$/)
  })

  it('the final standings of an ended Winner only session have no +/− column (in the recap’s sheet since T10.6b)', async () => {
    const user = userEvent.setup()
    let s = winnerBoard()
    s = fillCourts(recordWinner(s, 'g1', 'A'))
    renderWith(s, true)
    const name = paddleStack.recap.standings
    await user.click(within(screen.getByRole('region', { name: paddleStack.ended.title })).getByRole('button', { name }))
    const table = within(screen.getByRole('dialog', { name })).getByRole('table')
    expect(headers(table)).toEqual([st.place, st.player, st.last, st.record, st.winRate])
    expect(headers(table)).not.toContain(st.diff)
  })

  it('a Points session keeps its +/− column', () => {
    let s = pointsBoard()
    s = fillCourts(recordScore(s, 'g1', 11, 6))
    renderWith(s)
    expect(headers(standingsTable())).toContain(st.diff)
  })
})
