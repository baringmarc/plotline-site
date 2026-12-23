// T9.6 Fixed matches: the organizer's board (TASKS.md Milestone 9; SPEC §6 rows of 2026-12-07).
// Do (the user's calls): "The board marks them in Up next with a Cancel. A member's time out or removal cancels the match
// (everyone keeps their place). Offered in Fair rotation, Skill groups and Winners vs Losers; Round Robin, Americano,
// Mexicano and Winners stay don't offer it". Acceptance: "cancel by hand, by a time out and by a removal, refused in the
// other four formats"; the device matrix with a fixed match in Up next is e2e (not here).
//
// Plan names: in `StackPage.tsx` `Board`, a "Fixed match" button (`board.matchButton`) in Up next, only where
// `matchesOffered(format)`; it opens `FixedMatchDialog` (dialog named `board.matchTitle`), whose `onCreate` adds the
// match. Each waiting match is one `li.stack-line-match` entry in Up next, reading `board.matchEntry(a, b)` (each team
// as "A & B"), with a "Cancel match" button (`board.matchCancel`, named `board.matchCancelLabel(a, b)`); its members
// keep Time out and Remove (named as for any side: `${board.timeOut} <side>`, `${board.remove} <side>`); no
// "Pair with…" for members. The picker labels are `board.matchPickLabel(board.matchTeamA | board.matchTeamB, n)`.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { addMatch, createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import type { Format, Play, Session, Team } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kai', 'Lu']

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

function renderWith(session: Session) {
  saveStack({ session, ended: false })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}

const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const team = (s: Session, list: string[]) => list.map((n) => idOf(s, n)) as Team
const nameList = (s: Session, list: readonly string[]) => list.map((id) => s.players.find((p) => p.id === id)!.name)
const statusOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.status
const saved = () => loadStack()!.session
const upNext = () => screen.getByRole('region', { name: board.upNext })
const entries = () => within(upNext()).getAllByRole('listitem')
const matchEntries = () => entries().filter((li) => li.classList.contains('stack-line-match'))

/** Fair rotation, 1 court, 12 players: Ana, Ben, Cy, Dee on court; Eli … Lu waiting. */
const twelve = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES }))
/** The match Eli & Fay v Ida & Jo waits at Jo's spot: Up next reads Gus, Hal, the match, Kai, Lu. */
const withMatch = () => {
  const s = twelve()
  return addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Ida', 'Jo']))
}

// ---------- copy ----------

describe('the fixed match board copy (T9.6)', () => {
  it('is in paddleStack.board, as the plan names it', () => {
    expect(board.matchButton).toBe('Fixed match')
    expect(board.matchCancel).toBe('Cancel match')
    const entry = board.matchEntry('Eli & Fay', 'Ida & Jo')
    expect(entry).toContain('Eli & Fay')
    expect(entry).toContain('Ida & Jo')
    expect(entry.indexOf('Eli & Fay')).toBeLessThan(entry.indexOf('Ida & Jo'))
    const cancel = board.matchCancelLabel('Eli & Fay', 'Ida & Jo')
    expect(cancel).toContain('Eli & Fay')
    expect(cancel).toContain('Ida & Jo')
    expect(cancel).not.toBe(board.matchCancel)
  })
})

// ---------- the button (absent elsewhere is already true today; the offered cases are the red ones) ----------

describe('the Fixed match button: only where fixed matches are offered', () => {
  it.each([
    ['fair', 'doubles'],
    ['skill-groups', 'doubles'],
    ['winners-losers', 'doubles'],
    ['fair', 'singles'],
    ['skill-groups', 'singles'],
    ['winners-losers', 'singles'],
  ] as [Format, Play][])('%s %s: in Up next', (format, play) => {
    expect(typeof board.matchButton, 'board.matchButton').toBe('string')
    renderWith(fillCourts(createSession({ format, play, courts: 1, names: NAMES })))
    expect(within(upNext()).getByRole('button', { name: board.matchButton })).toHaveTextContent(board.matchButton)
  })

  it.each([
    ['round-robin', 'doubles'],
    ['americano', 'doubles'],
    ['mexicano', 'doubles'],
    ['winners-split', 'doubles'],
    ['round-robin', 'singles'],
    ['americano', 'singles'],
    ['mexicano', 'singles'],
  ] as [Format, Play][])('%s %s: not offered', (format, play) => {
    expect(typeof board.matchButton, 'board.matchButton').toBe('string')
    renderWith(fillCourts(createSession({ format, play, courts: 1, names: NAMES })))
    // The board is up (Up next is there), with no Fixed match button anywhere.
    expect(upNext()).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: board.matchButton })).toBeNull()
  })
})

// ---------- setting one up ----------

describe('setting up a fixed match from the board', () => {
  it('Fixed match opens the dialog; Create adds the match as picked and it shows as one entry in Up next', async () => {
    const user = userEvent.setup()
    const s = twelve()
    renderWith(s)
    await user.click(within(upNext()).getByRole('button', { name: board.matchButton }))
    const dialog = screen.getByRole('dialog', { name: board.matchTitle })
    const pickIn = async (teamName: string, n: number, label: string) => {
      const select = within(dialog).getByRole('combobox', { name: board.matchPickLabel(teamName, n) })
      await user.selectOptions(select, within(select).getByRole('option', { name: label }))
    }
    await pickIn(board.matchTeamA, 1, 'Eli')
    await pickIn(board.matchTeamA, 2, 'Fay')
    await pickIn(board.matchTeamB, 1, 'Ida')
    await pickIn(board.matchTeamB, 2, 'Jo')
    await user.click(within(dialog).getByRole('button', { name: board.matchCreate }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const after = saved()
    expect(after.matches).toEqual([{ teamA: team(s, ['Eli', 'Fay']), teamB: team(s, ['Ida', 'Jo']) }])
    // Waiting at Jo's spot: Gus, Hal, the match, Kai, Lu; the court's game is untouched.
    expect(after.games).toEqual(s.games)
    expect(matchEntries()).toHaveLength(1)
    expect(matchEntries()[0]).toHaveTextContent(board.matchEntry('Eli & Fay', 'Ida & Jo'))
  })

  it('Cancel in the dialog changes nothing', async () => {
    const user = userEvent.setup()
    const s = twelve()
    renderWith(s)
    await user.click(within(upNext()).getByRole('button', { name: board.matchButton }))
    const dialog = screen.getByRole('dialog', { name: board.matchTitle })
    await user.click(within(dialog).getByRole('button', { name: board.cancel }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(saved()).toEqual(s)
    expect(matchEntries()).toHaveLength(0)
  })
})

// ---------- the entry in Up next ----------

describe('a waiting match is one entry in Up next, at its place in line', () => {
  it('Up next reads Gus, Hal, the match, Kai, Lu: one li.stack-line-match for the four members', () => {
    renderWith(withMatch())
    const list = entries()
    expect(list).toHaveLength(5)
    expect(list[0]).toHaveTextContent('Gus')
    expect(list[1]).toHaveTextContent('Hal')
    expect(list[2]).toHaveClass('stack-line-match')
    expect(list[2]).toHaveTextContent(board.matchEntry('Eli & Fay', 'Ida & Jo'))
    expect(list[3]).toHaveTextContent('Kai')
    expect(list[4]).toHaveTextContent('Lu')
    expect(matchEntries()).toHaveLength(1)
  })

  it('the entry has Cancel match, named for the match', () => {
    renderWith(withMatch())
    const cancel = within(matchEntries()[0]).getByRole('button', { name: board.matchCancelLabel('Eli & Fay', 'Ida & Jo') })
    expect(cancel).toHaveTextContent(board.matchCancel)
  })

  it('each member keeps Time out and Remove; no Pair with… for members, while other solos keep it', () => {
    renderWith(withMatch())
    const entry = matchEntries()[0]
    for (const name of ['Eli', 'Fay', 'Ida', 'Jo']) {
      expect(within(entry).getByRole('button', { name: `${board.timeOut} ${name}` })).toBeInTheDocument()
      expect(within(entry).getByRole('button', { name: `${board.remove} ${name}` })).toBeInTheDocument()
      expect(screen.queryByRole('combobox', { name: board.pairWith(name) })).toBeNull()
    }
    expect(within(entry).queryByRole('combobox')).toBeNull()
    expect(screen.getByRole('combobox', { name: board.pairWith('Gus') })).toBeInTheDocument()
  })

  it('a locked pair in a match keeps Time out and Remove as one side', () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, locks: [['Gus', 'Hal']] }))
    renderWith(addMatch(s, team(s, ['Gus', 'Hal']), team(s, ['Eli', 'Fay'])))
    const entry = matchEntries()[0]
    expect(entry).toHaveTextContent(board.matchEntry('Gus & Hal', 'Eli & Fay'))
    expect(within(entry).getByRole('button', { name: `${board.timeOut} Gus & Hal` })).toBeInTheDocument()
    expect(within(entry).getByRole('button', { name: `${board.remove} Gus & Hal` })).toBeInTheDocument()
    expect(within(entry).getByRole('button', { name: board.matchCancelLabel('Gus & Hal', 'Eli & Fay') })).toBeInTheDocument()
  })

  it('two matches waiting are two entries', () => {
    let s = twelve()
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    s = addMatch(s, team(s, ['Ida', 'Jo']), team(s, ['Kai', 'Lu']))
    renderWith(s)
    const list = entries()
    expect(list).toHaveLength(2)
    expect(list[0]).toHaveTextContent(board.matchEntry('Eli & Fay', 'Gus & Hal'))
    expect(list[1]).toHaveTextContent(board.matchEntry('Ida & Jo', 'Kai & Lu'))
    expect(matchEntries()).toHaveLength(2)
  })

  it('singles: the entry reads one name a side', () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, play: 'singles', names: NAMES.slice(0, 6) }))
    renderWith(addMatch(s, team(s, ['Fay']), team(s, ['Dee'])))
    expect(matchEntries()).toHaveLength(1)
    expect(matchEntries()[0]).toHaveTextContent(board.matchEntry('Fay', 'Dee'))
  })
})

// ---------- cancelling ----------

describe('cancelling a match from the board; everyone keeps their place', () => {
  it('Cancel match: the match is gone, the line is as it was, and the members show as ordinary entries', async () => {
    const user = userEvent.setup()
    const s = withMatch()
    renderWith(s)
    await user.click(screen.getByRole('button', { name: board.matchCancelLabel('Eli & Fay', 'Ida & Jo') }))
    const after = saved()
    expect(after.matches).toBeUndefined()
    expect(after.line).toEqual(s.line)
    expect(matchEntries()).toHaveLength(0)
    expect(entries()).toHaveLength(8)
    expect(entries().map((li) => li.querySelector('span')?.textContent)).toEqual(nameList(s, s.line))
    // A former member is an ordinary solo again: Pair with… is back.
    expect(screen.getByRole('combobox', { name: board.pairWith('Eli') })).toBeInTheDocument()
  })

  it('Time out on a member cancels the match: Jo rests, the others keep their place', async () => {
    const user = userEvent.setup()
    const s = withMatch()
    renderWith(s)
    await user.click(within(matchEntries()[0]).getByRole('button', { name: `${board.timeOut} Jo` }))
    const after = saved()
    expect(after.matches).toBeUndefined()
    expect(statusOf(after, 'Jo')).toBe('out')
    expect(after.line).toEqual(s.line.filter((id) => id !== idOf(s, 'Jo')))
    expect(matchEntries()).toHaveLength(0)
    expect(screen.getByRole('button', { name: `${board.backInLine} Jo` })).toBeInTheDocument()
  })

  it('Remove on a member cancels the match: Fay leaves, the others keep their place', async () => {
    const user = userEvent.setup()
    const s = withMatch()
    renderWith(s)
    await user.click(within(matchEntries()[0]).getByRole('button', { name: `${board.remove} Fay` }))
    const after = saved()
    expect(after.matches).toBeUndefined()
    expect(statusOf(after, 'Fay')).toBe('removed')
    expect(after.line).toEqual(s.line.filter((id) => id !== idOf(s, 'Fay')))
    expect(matchEntries()).toHaveLength(0)
  })
})

// ---------- playing it ----------

describe('when its turn comes the match goes on court as picked', () => {
  it('a match at the front: No score on court 1 frees it, and the match plays there with its teams', async () => {
    const user = userEvent.setup()
    let s = twelve()
    s = addMatch(s, team(s, ['Eli', 'Gus']), team(s, ['Fay', 'Hal']))
    renderWith(s)
    const court = screen.getByRole('region', { name: `${board.court} 1` })
    await user.click(within(court).getByRole('button', { name: board.courtOptions(1) }))
    await user.click(within(screen.getByRole('dialog', { name: board.courtMenu(1) })).getByRole('button', { name: board.score.none }))
    const after = saved()
    const g = after.games.find((x) => x.status === 'playing')!
    expect(nameList(after, g.teamA)).toEqual(['Eli', 'Gus'])
    expect(nameList(after, g.teamB)).toEqual(['Fay', 'Hal'])
    expect(after.matches).toBeUndefined()
    expect(matchEntries()).toHaveLength(0)
  })
})
