// T10.8 Close any court: the TV board (TASKS.md Milestone 10, T10.8, Acceptance (user, 2026-12-24)): "the others keep
// their numbers, games and colours; … the … TV … after Court 1 closes". Plan: "Board, TV and the player link draw a court
// for each of `openCourts`; the TV's columns … use how many there are."
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { paddleStack } from '../../config/site'
import { closeCourt, createSession, fillCourts, recordScore } from './engine'
import { TvBoard } from './TvBoard'
import type { Session } from './types'

const { board, tv } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned']

const start = (courts: number) => fillCourts(createSession({ format: 'fair', courts, names: NAMES }))
/** This court closed after its game, scored 11–5. */
const closed = (courts: number, n: number) => {
  const s = closeCourt(start(courts), n)
  return fillCourts(recordScore(s, s.games.find((g) => g.court === n && g.status === 'playing')!.id, 11, 5))
}

const renderTv = (session: Session) => render(<TvBoard session={session} nowOn={null} onExit={() => {}} />)
const shown = () => screen.queryAllByRole('region', { name: new RegExp(`^${tv.court} \\d+$`) }).map((r) => r.getAttribute('aria-label'))
const tvCourt = (n: number) => screen.getByRole('region', { name: `${tv.court} ${n}` })
/** The courts per row the TV is set to, on a wide and a tall screen. */
const columns = (n: number) => {
  const { style } = tvCourt(n).parentElement!
  return [style.getPropertyValue('--wide'), style.getPropertyValue('--tall')]
}

describe('the TV after a court closes (T10.8)', () => {
  it.each([
    [1, [2, 3]],
    [2, [1, 3]],
    [3, [1, 2]],
  ])('Court %i of three: the others are drawn, with their numbers, games and colours', (n, others) => {
    const s = closed(3, n)
    renderTv(s)
    expect(shown()).toEqual(others.map((c) => `${tv.court} ${c}`))
    for (const c of others) {
      const g = s.games.find((x) => x.court === c && x.status === 'playing')!
      for (const id of [...g.teamA, ...g.teamB]) expect(tvCourt(c)).toHaveTextContent(s.players.find((p) => p.id === id)!.name)
      expect(tvCourt(c)).toHaveClass(`tone-${c}`)
    }
  })

  it('Court 1 of four: the three left fill the screen as three courts do, not four', () => {
    const { unmount } = renderTv(start(3))
    const ofThree = columns(3)
    unmount()
    const { unmount: next } = renderTv(start(4))
    expect(columns(3), 'four stand differently').not.toEqual(ofThree)
    next()
    renderTv(closed(4, 1))
    expect(shown()).toEqual([2, 3, 4].map((c) => `${tv.court} ${c}`))
    expect(columns(3)).toEqual(ofThree)
  })

  it('courts that are closing are drawn as usual, with nothing about closing', () => {
    const s = closeCourt(closeCourt(start(3), 1), 3)
    expect(s.closing).toEqual([1, 3])
    renderTv(s)
    expect(shown()).toEqual([1, 2, 3].map((c) => `${tv.court} ${c}`))
    expect(within(tvCourt(1)).getByText(`Ana & Cy ${tv.vs} Ben & Dee`)).toBeInTheDocument()
    for (const words of [board.courtClosing, board.closeCourtHint, board.keepCourt]) expect(screen.queryByText(words)).toBeNull()
  })

  it('the next game is still known', () => {
    renderTv(closed(3, 1))
    const next = screen.getByRole('region', { name: tv.upNext })
    expect(within(next).getByRole('heading', { name: board.nextGame })).toBeInTheDocument()
    for (const name of ['Mo', 'Ned', 'Ana', 'Ben']) expect(next).toHaveTextContent(name)
  })
})
