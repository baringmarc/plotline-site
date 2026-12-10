// T9.3 Winner-only scoring: the TV's court info (TASKS.md Milestone 9; SPEC §6 rows of 2026-12-07).
// Do: "the points columns are hidden on the board, the TV, the player view and both share cards in a Winner only
// session". Plan names (tvInfo.ts): `lastResult(session, court)` returns null for a winner-only game (the TV shows
// no last score); `teamStreak(session, team)` counts winner-only wins through the engine's `gameWinner`.
// TvBoard renders `paddleStack.tv.lastGame(high, low)` from `lastResult`, so a Winner only board shows no "Last game".
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore, recordWinner } from './engine'
import { lastResult, teamStreak } from './tvInfo'
import { TvBoard } from './TvBoard'
import type { Game, Player, Session, Team } from './types'

const { tv } = paddleStack

const player = (id: string): Player => ({ id, name: id.toUpperCase(), status: 'waiting' })

let n = 0
const won = (court: number, teamA: Team, teamB: Team, winner: 'A' | 'B'): Game => ({ id: `g${++n}`, court, teamA, teamB, status: 'scored', winner })
const other = (court: number, teamA: Team, teamB: Team, status: 'skipped' | 'cancelled' | 'playing'): Game => ({ id: `g${++n}`, court, teamA, teamB, status })

function session(games: Game[]): Session {
  return {
    title: '',
    play: 'doubles',
    format: 'fair',
    courts: 2,
    scoring: 'winner',
    players: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(player),
    line: [],
    games,
  }
}

describe('lastResult in a Winner only session (T9.3): no last score', () => {
  it('is null for a court whose last game was won with no score', () => {
    const s = session([won(1, ['a', 'b'], ['c', 'd'], 'A'), won(1, ['a', 'b'], ['e', 'f'], 'B')])
    expect(lastResult(s, 1)).toBeNull()
    expect(lastResult(s, 2)).toBeNull()
  })
})

describe('teamStreak in a Winner only session (T9.3): wins come from the winner', () => {
  it('counts two wins in a row for team A', () => {
    const s = session([won(1, ['a', 'b'], ['c', 'd'], 'A'), won(1, ['a', 'b'], ['e', 'f'], 'A')])
    expect(teamStreak(s, ['a', 'b'])).toBe(2)
    expect(teamStreak(s, ['e', 'f'])).toBe(0)
  })

  it('counts wins as team B too, and in either order', () => {
    const s = session([won(1, ['c', 'd'], ['a', 'b'], 'B'), won(2, ['a', 'b'], ['g', 'h'], 'A'), won(1, ['e', 'f'], ['a', 'b'], 'B')])
    expect(teamStreak(s, ['a', 'b'])).toBe(3)
    expect(teamStreak(s, ['b', 'a'])).toBe(3)
  })

  it('a loss ends the streak; skipped, cancelled and playing games don’t count', () => {
    const s = session([
      won(1, ['a', 'b'], ['c', 'd'], 'B'),
      won(1, ['a', 'b'], ['e', 'f'], 'A'),
      other(1, ['a', 'b'], ['g', 'h'], 'skipped'),
      other(2, ['a', 'b'], ['c', 'd'], 'cancelled'),
      won(1, ['a', 'b'], ['g', 'h'], 'A'),
      other(1, ['a', 'b'], ['c', 'd'], 'playing'),
    ])
    expect(teamStreak(s, ['a', 'b'])).toBe(2)
    expect(teamStreak(s, ['c', 'd'])).toBe(1) // their one scored game, the first, they won as team B
  })

  it('works on a session played with recordWinner (the side that won has a streak of 1)', () => {
    let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee'], scoring: 'winner' }))
    const g = s.games[0]
    s = recordWinner(s, g.id, 'B')
    expect(teamStreak(s, g.teamB)).toBe(1)
    expect(teamStreak(s, g.teamA)).toBe(0)
  })
})

describe('TvBoard in a Winner only session (T9.3): no last score on any court', () => {
  it('shows no "Last game" text after winner-only results, where a Points board does', () => {
    const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay']
    let w = fillCourts(createSession({ format: 'fair', courts: 1, names, scoring: 'winner' }))
    w = fillCourts(recordWinner(w, w.games[0].id, 'A'))
    const { unmount } = render(<TvBoard session={w} nowOn={null} onExit={vi.fn()} />)
    // No court shows a last-game line (whatever numbers it would hold).
    const label = tv.lastGame(1, 0).replace(/1–0$/, '').trim()
    expect(label.length).toBeGreaterThan(0)
    expect(screen.queryByText((text) => text.startsWith(label))).toBeNull()
    unmount()

    // The Points board shows its last score (the label comes from config).
    let p = fillCourts(createSession({ format: 'fair', courts: 1, names }))
    p = fillCourts(recordScore(p, p.games[0].id, 11, 4))
    render(<TvBoard session={p} nowOn={null} onExit={vi.fn()} />)
    expect(screen.getByText(tv.lastGame(11, 4))).toBeInTheDocument()
  })
})
