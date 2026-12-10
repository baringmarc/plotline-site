// T9.6 Fixed matches: the dialog that sets one up (TASKS.md Milestone 9). Do (the user's calls): "the organizer picks
// the players of a match (4 in doubles, 2 in singles) and their teams, from players waiting (a locked pair counts as one
// team). The match waits at the place in line of its furthest-back player". Acceptance: "the device matrix passes with
// a fixed match in Up next" (e2e, not here); the by-eye check of setting up a fixed match on a phone.
//
// Plan names: `FixedMatchDialog({ session, onCreate(teamA: Team, teamB: Team), onClose })` in
// `src/features/stack/FixedMatchDialog.tsx`; copy in `paddleStack.board`: `matchTitle` (the dialog's name),
// `matchTeamA`, `matchTeamB`, `matchPickLabel(team, n)` (each picker's label: `matchPickLabel(board.matchTeamA, 1)` …),
// `matchPick` (a picker's empty first option), `matchCreate`, `matchWaits`, `matchShort(n)`; Cancel is `board.cancel`
// (as in the Replace dialog). The pickers offer `matchCandidates(session)`: a solo by name, a locked pair as "A & B".
// My reading where the plan names a key but not its use: `matchShort(n)` is shown when the waiting sides can't make a
// match, with n the players a match needs (4 in doubles, 2 in singles), and then nothing can be created.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { addMatch, createSession, fillCourts, timeOut } from './engine'
import { FixedMatchDialog } from './FixedMatchDialog'
import type { Session, Team } from './types'

const { board } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kai', 'Lu']

afterEach(() => {
  vi.restoreAllMocks()
})

const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const ids = (s: Session, list: string[]) => list.map((n) => idOf(s, n))
const sorted = (list: readonly string[]) => [...list].sort()

/**
 * Fair rotation doubles, 1 court: Ana, Ben, Cy, Dee on court; Eli, Fay, Gus & Hal (locked), Ida, Jo, Kai waiting; Lu on
 * a time out.
 */
function doubles(): Session {
  const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, locks: [['Gus', 'Hal']] }))
  return timeOut(s, idOf(s, 'Lu'))
}

/** Singles, 1 court: Ana v Ben on court; Cy, Dee, Eli waiting. */
const singles = () => fillCourts(createSession({ format: 'fair', courts: 1, play: 'singles', names: NAMES.slice(0, 5) }))

function open(session: Session) {
  const onCreate = vi.fn<(teamA: Team, teamB: Team) => void>()
  const onClose = vi.fn<() => void>()
  render(<FixedMatchDialog session={session} onCreate={onCreate} onClose={onClose} />)
  const dialog = screen.getByRole('dialog', { name: board.matchTitle })
  return { dialog, onCreate, onClose }
}

const picker = (dialog: HTMLElement, teamName: string, n: number) =>
  within(dialog).getByRole('combobox', { name: board.matchPickLabel(teamName, n) })
const options = (select: HTMLElement) => within(select).getAllByRole('option').map((o) => o.textContent?.trim())

async function pick(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, teamName: string, n: number, label: string) {
  const select = picker(dialog, teamName, n)
  await user.selectOptions(select, within(select).getByRole('option', { name: label }))
}

describe('the fixed match copy (T9.6)', () => {
  it('is in paddleStack.board', () => {
    for (const key of ['matchTitle', 'matchTeamA', 'matchTeamB', 'matchPick', 'matchCreate', 'matchWaits'] as const) {
      expect(typeof board[key], key).toBe('string')
      expect((board[key] as string).length, key).toBeGreaterThan(0)
    }
    expect(board.matchTeamA).not.toBe(board.matchTeamB)
    expect(board.matchPickLabel(board.matchTeamA, 2)).toContain(board.matchTeamA)
    expect(board.matchPickLabel(board.matchTeamA, 2)).toContain('2')
    expect(board.matchPickLabel(board.matchTeamA, 1)).not.toBe(board.matchPickLabel(board.matchTeamA, 2))
    expect(board.matchPickLabel(board.matchTeamA, 1)).not.toBe(board.matchPickLabel(board.matchTeamB, 1))
    expect(board.matchShort(4)).toContain('4')
    expect(board.matchShort(2)).toContain('2')
  })
})

describe('FixedMatchDialog (T9.6)', () => {
  it('is a modal dialog named by matchTitle, with focus inside', () => {
    const { dialog } = open(doubles())
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
  })

  it('says how the match waits its turn (matchWaits)', () => {
    const { dialog } = open(doubles())
    expect(within(dialog).getByText(board.matchWaits)).toBeInTheDocument()
  })

  it('doubles: two pickers per team, each offering the waiting sides in line order (a pair as one), after matchPick', () => {
    const { dialog } = open(doubles())
    const expected = [board.matchPick, 'Eli', 'Fay', 'Gus & Hal', 'Ida', 'Jo', 'Kai']
    for (const [teamName, n] of [
      [board.matchTeamA, 1],
      [board.matchTeamA, 2],
      [board.matchTeamB, 1],
      [board.matchTeamB, 2],
    ] as const) {
      const select = picker(dialog, teamName, n)
      // Players on court (Ana–Dee) and on a time out (Lu) aren't offered.
      expect(options(select), `${teamName} ${n}`).toEqual(expected)
      expect((select as HTMLSelectElement).selectedIndex).toBe(0)
    }
  })

  it('players already in a fixed match are not offered', () => {
    let s = doubles()
    s = addMatch(s, ids(s, ['Eli', 'Fay']) as Team, ids(s, ['Ida', 'Jo']) as Team)
    const { dialog } = open(s)
    expect(options(picker(dialog, board.matchTeamA, 1))).toEqual([board.matchPick, 'Gus & Hal', 'Kai'])
  })

  it('singles: one picker per team, offering the waiting players', () => {
    const { dialog } = open(singles())
    expect(options(picker(dialog, board.matchTeamA, 1))).toEqual([board.matchPick, 'Cy', 'Dee', 'Eli'])
    expect(options(picker(dialog, board.matchTeamB, 1))).toEqual([board.matchPick, 'Cy', 'Dee', 'Eli'])
    expect(within(dialog).queryByRole('combobox', { name: board.matchPickLabel(board.matchTeamA, 2) })).toBeNull()
    expect(within(dialog).queryByRole('combobox', { name: board.matchPickLabel(board.matchTeamB, 2) })).toBeNull()
    expect(within(dialog).getAllByRole('combobox')).toHaveLength(2)
  })

  it('Create hands over the teams as picked: team A Eli & Fay, team B Ida & Jo', async () => {
    const user = userEvent.setup()
    const s = doubles()
    const { dialog, onCreate, onClose } = open(s)
    await pick(user, dialog, board.matchTeamA, 1, 'Eli')
    await pick(user, dialog, board.matchTeamA, 2, 'Fay')
    await pick(user, dialog, board.matchTeamB, 1, 'Ida')
    await pick(user, dialog, board.matchTeamB, 2, 'Jo')
    await user.click(within(dialog).getByRole('button', { name: board.matchCreate }))
    expect(onCreate).toHaveBeenCalledTimes(1)
    expect(onCreate).toHaveBeenCalledWith(ids(s, ['Eli', 'Fay']), ids(s, ['Ida', 'Jo']))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('a locked pair picked for a team is that whole team', async () => {
    const user = userEvent.setup()
    const s = doubles()
    const { dialog, onCreate } = open(s)
    await pick(user, dialog, board.matchTeamA, 1, 'Gus & Hal')
    await pick(user, dialog, board.matchTeamB, 1, 'Kai')
    await pick(user, dialog, board.matchTeamB, 2, 'Eli')
    await user.click(within(dialog).getByRole('button', { name: board.matchCreate }))
    expect(onCreate).toHaveBeenCalledTimes(1)
    const [teamA, teamB] = onCreate.mock.calls[0]
    expect(sorted(teamA)).toEqual(sorted(ids(s, ['Gus', 'Hal'])))
    expect(teamB).toEqual(ids(s, ['Kai', 'Eli']))
  })

  it('singles: Create hands over one player a side', async () => {
    const user = userEvent.setup()
    const s = singles()
    const { dialog, onCreate } = open(s)
    await pick(user, dialog, board.matchTeamA, 1, 'Eli')
    await pick(user, dialog, board.matchTeamB, 1, 'Cy')
    await user.click(within(dialog).getByRole('button', { name: board.matchCreate }))
    expect(onCreate).toHaveBeenCalledWith(ids(s, ['Eli']), ids(s, ['Cy']))
  })

  it('with a spot still empty, nothing is created', async () => {
    const user = userEvent.setup()
    const { dialog, onCreate } = open(doubles())
    await pick(user, dialog, board.matchTeamA, 1, 'Eli')
    await pick(user, dialog, board.matchTeamA, 2, 'Fay')
    await pick(user, dialog, board.matchTeamB, 1, 'Ida')
    await user.click(within(dialog).getByRole('button', { name: board.matchCreate }))
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('Cancel closes it without creating anything', async () => {
    const user = userEvent.setup()
    const { dialog, onCreate, onClose } = open(doubles())
    await user.click(within(dialog).getByRole('button', { name: board.cancel }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('Escape closes it without creating anything', async () => {
    const user = userEvent.setup()
    const { onCreate, onClose } = open(doubles())
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
    expect(onCreate).not.toHaveBeenCalled()
  })

  it('doubles with too few waiting to make a match: matchShort(4), and nothing can be created', async () => {
    const user = userEvent.setup()
    // Ana–Dee on court; only Eli, Fay, Gus waiting.
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 7) }))
    const { dialog, onCreate } = open(s)
    expect(within(dialog).getByText(board.matchShort(4))).toBeInTheDocument()
    const create = within(dialog).queryByRole('button', { name: board.matchCreate })
    if (create) {
      expect(create).toBeDisabled()
      await user.click(create)
    }
    expect(onCreate).not.toHaveBeenCalled()
    expect(within(dialog).getByRole('button', { name: board.cancel })).toBeInTheDocument()
  })

  it('singles with one player waiting: matchShort(2)', () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, play: 'singles', names: NAMES.slice(0, 3) }))
    const { dialog } = open(s)
    expect(within(dialog).getByText(board.matchShort(2))).toBeInTheDocument()
  })
})
