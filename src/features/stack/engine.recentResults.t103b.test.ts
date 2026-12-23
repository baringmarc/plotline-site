// T10.3b `recentResults` (TASKS.md Milestone 10): the dots in the standings' "Last games" column.
// Plan: "`recentResults(session, playerId, n = 5): ('W' | 'L')[]` in `engine.ts`: the player's last n games with a
// winner, oldest first." A game counts for its teams as they stand (SPEC §4 "Standings" and T9.5), as in the W–L column.
import { describe, expect, it } from 'vitest'
import { createSession, fillCourts, recentResults, recordScore, recordWinner, replacePlayer, skipGame, standings } from './engine'
import type { Session } from './types'

const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const of = (s: Session, name: string, n?: number) => (n === undefined ? recentResults(s, idOf(s, name)) : recentResults(s, idOf(s, name), n))

/** Ends the game on court 1: this player's side wins, or no score for null. The court refills. */
function play(s: Session, winner: string | null): Session {
  const g = s.games.find((x) => x.status === 'playing' && x.court === 1)!
  if (winner === null) return fillCourts(skipGame(s, g.id))
  const a = g.teamA.includes(idOf(s, winner))
  if (s.scoring === 'winner') return fillCourts(recordWinner(s, g.id, a ? 'A' : 'B'))
  return fillCourts(recordScore(s, g.id, a ? 11 : 7, a ? 7 : 11))
}

/** Singles, two players on one court, who play each other every game. */
const two = (scoring?: 'winner') => fillCourts(createSession({ format: 'fair', play: 'singles', courts: 1, names: ['Ana', 'Ben'], scoring }))
const after = (s: Session, winners: (string | null)[]) => winners.reduce(play, s)

describe('recentResults (T10.3b)', () => {
  it('nothing before a player’s first game with a winner, the one on court included', () => {
    const s = two()
    expect(s.games).toHaveLength(1)
    expect(of(s, 'Ana')).toEqual([])
  })

  it('each game as won or lost, oldest first', () => {
    const s = after(two(), ['Ana', 'Ben', 'Ben'])
    expect(of(s, 'Ana')).toEqual(['W', 'L', 'L'])
    expect(of(s, 'Ben')).toEqual(['L', 'W', 'W'])
  })

  it('the last five when there are more; exactly five are all of them', () => {
    const five = after(two(), ['Ana', 'Ben', 'Ana', 'Ana', 'Ben'])
    expect(of(five, 'Ana')).toEqual(['W', 'L', 'W', 'W', 'L'])
    const seven = after(five, ['Ben', 'Ana'])
    expect(of(seven, 'Ana')).toEqual(['W', 'W', 'L', 'L', 'W'])
    expect(of(seven, 'Ben')).toEqual(['L', 'L', 'W', 'W', 'L'])
  })

  it('as many as asked for', () => {
    const s = after(two(), ['Ana', 'Ben', 'Ben', 'Ana'])
    expect(of(s, 'Ana', 1)).toEqual(['W'])
    expect(of(s, 'Ana', 2)).toEqual(['L', 'W'])
    expect(of(s, 'Ana', 10)).toEqual(['W', 'L', 'L', 'W'])
  })

  it('a game with no score isn’t one of them, and doesn’t use up a place', () => {
    const s = after(two(), ['Ana', 'Ben', 'Ana', null, 'Ana', null, 'Ben'])
    expect(of(s, 'Ana')).toEqual(['W', 'L', 'W', 'W', 'L'])
  })

  it('Winner only games count too', () => {
    const s = after(two('winner'), ['Ben', 'Ana'])
    expect(of(s, 'Ana')).toEqual(['L', 'W'])
    expect(of(s, 'Ben')).toEqual(['W', 'L'])
  })

  it('doubles: both partners get the team’s result, and only the games they were in', () => {
    let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'] }))
    s = after(s, ['Ana', 'Fay'])
    // Ana & Cy beat Ben & Dee; then Fay & Hal beat Eli & Gus.
    for (const name of ['Ana', 'Cy', 'Fay', 'Hal']) expect(of(s, name), name).toEqual(['W'])
    for (const name of ['Ben', 'Dee', 'Eli', 'Gus']) expect(of(s, name), name).toEqual(['L'])
  })

  it('a player replaced mid-game has no result from it; who came in has', () => {
    let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'] }))
    s = replacePlayer(s, s.games[0].id, idOf(s, 'Cy'), idOf(s, 'Eli'), 'out')
    s = play(s, 'Ana')
    expect(of(s, 'Cy')).toEqual([])
    expect(of(s, 'Eli')).toEqual(['W'])
  })

  it('agrees with the W–L of the standings, and leaves the session as it was', () => {
    const s = after(two(), ['Ana', 'Ben', null, 'Ana'])
    const before = structuredClone(s)
    for (const r of standings(s)) {
      const results = recentResults(s, r.playerId, 100)
      expect([results.filter((x) => x === 'W').length, results.filter((x) => x === 'L').length], r.name).toEqual([r.wins, r.losses])
    }
    expect(s).toEqual(before)
  })
})
