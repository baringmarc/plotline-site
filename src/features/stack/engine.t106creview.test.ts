// T10.6c review: the courts Americano fills together have the fewest repeat partners, then the fewest repeat opponents,
// checked against every way to fill them. (`addCourt` opens a court since T10.8.)
import { describe, expect, it } from 'vitest'
import { addCourt, addPlayers, createSession, fillCourts, removePlayer, skipGame } from './engine'
import type { Session, Team } from './types'

const NAMES = Array.from({ length: 48 }, (_, i) => `P${i + 1}`)

/** Counts [repeat partners, repeat opponents] of some games, from the finished games in `s`. */
function counter(s: Session) {
  const at = new Map(s.players.map((p, i) => [p.id, i]))
  const table = () => s.players.map(() => s.players.map(() => 0))
  const [withIt, against] = [table(), table()]
  const add = (t: number[][], a: string, b: string) => {
    t[at.get(a)!][at.get(b)!]++
    t[at.get(b)!][at.get(a)!]++
  }
  for (const g of s.games) {
    if (g.status !== 'scored' && g.status !== 'skipped') continue
    for (const t of [g.teamA, g.teamB]) add(withIt, t[0], t[1]!)
    for (const a of g.teamA) for (const b of g.teamB) add(against, a, b)
  }
  return (games: [Team, Team][]): [number, number] => {
    let partners = 0
    let opponents = 0
    for (const [t, u] of games) {
      const [a, b, c, d] = [t[0], t[1]!, u[0], u[1]!].map((id) => at.get(id)!)
      partners += withIt[a][b] + withIt[c][d]
      opponents += against[a][c] + against[a][d] + against[b][c] + against[b][d]
    }
    return [partners, opponents]
  }
}

/** Every way to split these players into games. */
function ways(ids: string[]): [Team, Team][][] {
  if (ids.length === 0) return [[]]
  const [a, ...rest] = ids
  const out: [Team, Team][][] = []
  for (let i = 0; i < rest.length; i++)
    for (let j = i + 1; j < rest.length; j++)
      for (let k = j + 1; k < rest.length; k++) {
        const [b, c, d] = [rest[i], rest[j], rest[k]]
        const others = ways(rest.filter((x) => x !== b && x !== c && x !== d))
        for (const game of [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]] as [Team, Team][]) for (const o of others) out.push([game, ...o])
      }
  return out
}

const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
const endAll = (s: Session) => playing(s).reduce((acc, g) => skipGame(acc, g.id), s)

describe('Americano: courts filled together (T10.6c review)', () => {
  it('two courts free at once, as when a player leaves and five join: no opponent met before', () => {
    let s = fillCourts(createSession({ format: 'americano', courts: 2, names: ['A', 'B', 'C', 'D'] }))
    s = fillCourts(skipGame(s, playing(s)[0].id))
    s = fillCourts(removePlayer(s, s.players[3].id))
    expect(playing(s)).toHaveLength(0)
    const next = fillCourts(addPlayers(s, ['N1', 'N2', 'N3', 'N4', 'N5']))
    expect(playing(next)).toHaveLength(2)
    expect(counter(next)(playing(next).map((g) => [g.teamA, g.teamB]))).toEqual([0, 0])
  })

  // Three courts have 155,925 ways, so only a late turn is checked there.
  it.each([
    { courts: 2, players: 9, from: 0, to: 25 },
    { courts: 3, players: 13, from: 9, to: 10 },
  ])('$courts courts, many games: never more repeats than the best way there is', ({ courts, players, from, to }) => {
    let s = fillCourts(createSession({ format: 'americano', courts, names: NAMES.slice(0, players) }))
    for (let turn = 0; turn < to; turn++) {
      const before = endAll(s)
      s = fillCourts(before)
      if (turn < from) continue
      const repeats = counter(before)
      const games = playing(s).map((g): [Team, Team] => [g.teamA, g.teamB])
      expect(games).toHaveLength(courts)
      const best = ways(games.flat(2) as string[])
        .map(repeats)
        .reduce((x, y) => (y[0] < x[0] || (y[0] === x[0] && y[1] < x[1]) ? y : x))
      expect(repeats(games), `turn ${turn}`).toEqual(best)
      if (courts === 3) expect(best[1], 'late enough that some repeat can’t be avoided').toBeGreaterThan(0)
    }
  })

  it('answers quickly with 12 courts opened late in a long night', () => {
    let s = fillCourts(createSession({ format: 'americano', courts: 11, names: NAMES }))
    for (let turn = 0; turn < 12; turn++) s = fillCourts(endAll(s))
    s = addCourt(s)
    const before = endAll(s)
    const from = performance.now()
    s = fillCourts(before)
    const ms = performance.now() - from
    expect(playing(s)).toHaveLength(12)
    expect(new Set(playing(s).flatMap((g) => [...g.teamA, ...g.teamB])).size).toBe(48)
    expect(ms).toBeLessThan(3000)
  })
})
