// T12.2 Win % in the standings: the number (TASKS.md Milestone 12, the user's calls, 2026-12-30; SPEC §4 "Standings").
// Do: "Win %, wins out of scored games as a whole percent". My choices: "the ranking doesn't change (wins, then win rate,
// then +/−)"; "One function works the percentage out for the table, the player card and the standings card."
// Acceptance: "0, 1, 2 and 3 of 3 wins (67% rounded), no games, a tie, Points and Winner only".
//
// Plan name: `winPercent(row: Pick<StandingRow, 'wins' | 'games'>): number | null`, null with no scored games. How it
// reads ("83%", "—") is `standings.percent` (src/config/paddleStack.t122.test.ts).
import { describe, expect, it } from 'vitest'
import * as engine from './engine'
import { standings } from './engine'
import type { Game, Session } from './types'

/** Read lazily so a missing function fails the test that uses it, not the whole file. */
const winPercent = (row: { wins: number; games: number }) => engine.winPercent(row)

type Result = 'A' | 'B' | 'skipped' | 'cancelled' | 'playing'

/** Singles games between named players; in a Points session the winner's score is 11, the loser's 5. */
function sessionOf(names: string[], results: [a: string, b: string, result: Result][], scoring?: 'winner'): Session {
  const games = results.map(([a, b, result], i): Game => {
    const game = { id: `g${i + 1}`, court: 1, teamA: [a] as [string], teamB: [b] as [string] }
    if (result !== 'A' && result !== 'B') return { ...game, status: result }
    if (scoring) return { ...game, status: 'scored', winner: result }
    return { ...game, status: 'scored', scoreA: result === 'A' ? 11 : 5, scoreB: result === 'A' ? 5 : 11 }
  })
  const players = names.map((name) => ({ id: name, name, status: 'waiting' as const }))
  return { title: '', play: 'singles', format: 'fair', courts: 1, players, line: [...names], games, ...(scoring ? { scoring } : {}) }
}
const percents = (s: Session) => standings(s).map((r) => [r.place, r.name, winPercent(r)])

/** Everyone plays everyone once: Ana wins 3 of 3, Ben 2, Cy 1 and Dee none. Eve hasn't played. */
const ROUND: [string, string, Result][] = [
  ['Ana', 'Ben', 'A'],
  ['Cy', 'Ana', 'B'],
  ['Ana', 'Dee', 'A'],
  ['Ben', 'Cy', 'A'],
  ['Dee', 'Ben', 'B'],
  ['Cy', 'Dee', 'A'],
]
const FIVE = ['Ana', 'Ben', 'Cy', 'Dee', 'Eve']

describe('winPercent (T12.2)', () => {
  it.each([
    [0, 3, 0],
    [1, 3, 33],
    [2, 3, 67],
    [3, 3, 100],
    [5, 6, 83],
    [10, 22, 45],
  ])('%i of %i won is %i, a whole percent', (wins, games, percent) => {
    expect(winPercent({ wins, games })).toBe(percent)
  })

  it('is null with no scored games, not 0', () => {
    expect(winPercent({ wins: 0, games: 0 })).toBeNull()
  })

  it.each([
    ['Points', undefined],
    ['Winner only', 'winner'],
  ] as const)('of each row in the standings: 3, 2, 1 and 0 of 3, and a player with no game (%s)', (_, scoring) => {
    const table = percents(sessionOf(FIVE, ROUND, scoring))
    expect(Object.fromEntries(table.map(([, name, percent]) => [name, percent]))).toEqual({ Ana: 100, Ben: 67, Cy: 33, Dee: 0, Eve: null })
  })

  it('players who tie have the same', () => {
    // Ana and Ben each beat Cy 11–5.
    expect(percents(sessionOf(['Ana', 'Ben', 'Cy'], [['Ana', 'Cy', 'A'], ['Cy', 'Ben', 'B']]))).toEqual([
      [1, 'Ana', 100],
      [1, 'Ben', 100],
      [3, 'Cy', 0],
    ])
  })

  it('counts scored games only: not a skipped, a cancelled or an unfinished one', () => {
    const s = sessionOf(['Ana', 'Ben', 'Cy'], [
      ['Ana', 'Ben', 'A'],
      ['Ana', 'Ben', 'skipped'],
      ['Ana', 'Ben', 'cancelled'],
      ['Ana', 'Ben', 'B'],
      ['Cy', 'Ana', 'skipped'],
      ['Ana', 'Ben', 'A'],
      ['Ana', 'Cy', 'playing'],
    ])
    expect(Object.fromEntries(percents(s).map(([, name, percent]) => [name, percent]))).toEqual({ Ana: 67, Ben: 33, Cy: null })
  })

  it('doesn’t change the ranking: 6–4 stands above 5–0', () => {
    const s = sessionOf(['Ana', 'Ben', 'Cy', 'Dee'], [
      ...Array.from({ length: 10 }, (_, i): [string, string, Result] => ['Ana', 'Cy', i < 6 ? 'A' : 'B']),
      ...Array.from({ length: 5 }, (): [string, string, Result] => ['Ben', 'Dee', 'A']),
    ])
    expect(percents(s)).toEqual([
      [1, 'Ana', 60],
      [2, 'Ben', 100],
      [3, 'Cy', 40],
      [4, 'Dee', 0],
    ])
  })
})
