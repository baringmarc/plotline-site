// T12.5: an open dialog follows its player when another host's board gives their id to somebody else (SPEC §4 "Several
// hosts": "An open dialog stays open unless the board took away what it was for").
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { addPlayers, createSession, fillCourts, lockPair, recordScore, serialize } from './engine'
import { FixedMatchDialog } from './FixedMatchDialog'
import { ShareableStandings } from './StandingsPanel'
import type { Session } from './types'

const { board, share } = paddleStack
vi.mock('./shareCards/ShareCardDialog', () => ({
  ShareCardDialog: ({ session, playerId }: { session: Session; playerId?: string }) => (
    <p data-testid="card">{playerId ? session.players.find((p) => p.id === playerId)!.name : 'everyone'}</p>
  ),
}))

const T0 = Date.parse('2026-12-30T20:00:00+08:00')
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida']
const start = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES }), T0)
/** The same board with these two players' ids the other way round, as two devices can give them out. */
const swapped = (s: Session, a: string, b: string): Session => {
  const id = (name: string) => s.players.find((p) => p.name === name)!.id
  const other = new Map([[id(a), id(b)], [id(b), id(a)]])
  return (JSON.parse(serialize(s), (key, v: unknown) => (typeof v === 'string' && key !== 'name' ? (other.get(v) ?? v) : v)) as { session: Session }).session
}

describe('a fixed match half picked, when another host locks a pair (T12.5)', () => {
  /** Waiting: Eli, Fay, Gus, Hal, Ida, Jo, Kit. */
  const seven = () => fillCourts(createSession({ format: 'fair', courts: 1, names: [...NAMES, 'Jo', 'Kit'] }), T0)
  const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
  const pickers = () => screen.getAllByRole<HTMLSelectElement>('combobox')
  const shows = () => pickers().map((p) => p.selectedOptions[0].textContent)
  /** The four picks, in order: team A, then team B. An empty name leaves one. */
  function picked(names: string[], then: (s: Session) => Session) {
    const created = vi.fn()
    const s = seven()
    const view = render(<FixedMatchDialog session={s} onCreate={created} onClose={() => {}} />)
    names.forEach((name, i) => {
      if (name) fireEvent.change(pickers()[i], { target: { value: idOf(s, name) } })
    })
    const next = then(s)
    view.rerender(<FixedMatchDialog session={next} onCreate={created} onClose={() => {}} />)
    return { created, next }
  }
  const pick = (i: number, option: string) =>
    fireEvent.change(pickers()[i], { target: { value: within(pickers()[i]).getByRole<HTMLOptionElement>('option', { name: option }).value } })
  const create = () => screen.getByRole('button', { name: board.matchCreate })
  const teams = (s: Session, created: ReturnType<typeof vi.fn>) =>
    (created.mock.calls[0] as string[][]).map((t) => t.map((id) => s.players.find((p) => p.id === id)!.name))

  it('the first picked is in a pair now: the pair is the team, and the other pick is free again', () => {
    const { created, next } = picked(['Eli', 'Fay', 'Gus', 'Hal'], (s) => lockPair(s, idOf(s, 'Eli'), idOf(s, 'Ida')))
    expect(shows()).toEqual(['Eli & Ida', 'Gus', 'Hal'])
    expect(within(pickers()[1]).getByRole('option', { name: 'Fay' })).toBeInTheDocument()
    fireEvent.click(create())
    expect(teams(next, created)).toEqual([['Eli', 'Ida'], ['Gus', 'Hal']])
  })

  it('the second picked is: that place is to be filled again', () => {
    const { created, next } = picked(['Eli', 'Fay', 'Gus', 'Hal'], (s) => lockPair(s, idOf(s, 'Ida'), idOf(s, 'Fay')))
    expect(shows()).toEqual(['Eli', board.matchPick, 'Gus', 'Hal'])
    expect(create()).toBeDisabled()
    pick(1, 'Jo')
    fireEvent.click(create())
    expect(teams(next, created)).toEqual([['Eli', 'Jo'], ['Gus', 'Hal']])
  })

  it('two picked for one team are the pair: they are the team', () => {
    const { created, next } = picked(['Eli', 'Fay', 'Gus', 'Hal'], (s) => lockPair(s, idOf(s, 'Eli'), idOf(s, 'Fay')))
    expect(shows()).toEqual(['Eli & Fay', 'Gus', 'Hal'])
    fireEvent.click(create())
    expect(teams(next, created)).toEqual([['Eli', 'Fay'], ['Gus', 'Hal']])
  })

  it('one picked for each team are the pair: they play for the first, never for both', () => {
    const { created, next } = picked(['Eli', 'Fay', 'Gus', 'Hal'], (s) => lockPair(s, idOf(s, 'Eli'), idOf(s, 'Gus')))
    expect(shows()).toEqual(['Eli & Gus', board.matchPick, 'Hal'])
    expect(create()).toBeDisabled()
    pick(1, 'Fay')
    fireEvent.click(create())
    expect(teams(next, created)).toEqual([['Eli', 'Gus'], ['Fay', 'Hal']])
  })
})

describe('an open dialog when an id changes hands (T12.5)', () => {
  it('a fixed match keeps the players picked, and empties the pick of someone who left', () => {
    const created = vi.fn()
    const s = start()
    const view = render(<FixedMatchDialog session={s} onCreate={created} onClose={() => {}} />)
    const pickers = () => screen.getAllByRole<HTMLSelectElement>('combobox')
    const shows = () => pickers().map((p) => p.selectedOptions[0].textContent)
    ;['Eli', 'Fay', 'Gus', 'Hal'].forEach((name, i) => {
      const option = within(pickers()[i]).getByRole<HTMLOptionElement>('option', { name })
      fireEvent.change(pickers()[i], { target: { value: option.value } })
    })
    view.rerender(<FixedMatchDialog session={swapped(s, 'Eli', 'Hal')} onCreate={created} onClose={() => {}} />)
    expect(shows()).toEqual(['Eli', 'Fay', 'Gus', 'Hal'])

    const left = { ...s, players: s.players.map((p) => (p.name === 'Fay' ? { ...p, status: 'removed' as const } : p)), line: s.line.filter((id) => id !== s.players[5].id) }
    view.rerender(<FixedMatchDialog session={left} onCreate={created} onClose={() => {}} />)
    expect(shows()).toEqual(['Eli', board.matchPick, 'Gus', 'Hal'])
    expect(screen.getByRole('button', { name: board.matchCreate })).toBeDisabled()
  })

  it('a player’s card stays theirs, also for one who left; the group’s card stays the group’s', () => {
    const s = fillCourts(recordScore(start(), 'g1', 11, 7, T0), T0)
    const view = render(<ShareableStandings session={s} label="Standings" />)
    fireEvent.click(screen.getByRole('button', { name: share.cardButtonFor('Ana') }))
    const left = { ...s, players: s.players.map((p) => (p.name === 'Ana' ? { ...p, status: 'removed' as const } : p)) }
    view.rerender(<ShareableStandings session={left} label="Standings" />)
    expect(screen.getByTestId('card')).toHaveTextContent('Ana')
    view.rerender(<ShareableStandings session={s} label="Standings" />)
    view.rerender(<ShareableStandings session={swapped(s, 'Ana', 'Eli')} label="Standings" />)
    expect(screen.getByTestId('card')).toHaveTextContent('Ana')
    fireEvent.click(screen.getByRole('button', { name: share.button }))
    view.rerender(<ShareableStandings session={addPlayers(left, ['Mo'])} label="Standings" />)
    expect(screen.getByTestId('card')).toHaveTextContent('everyone')
  })
})
