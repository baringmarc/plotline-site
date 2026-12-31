// T9.2 The winner needs at least 11 (TASKS.md Milestone 9; SPEC §4 "Results", "Live stacks"): live snapshots that
// already hold a game won under 11 still load. `readSnapshot` (src/features/stack/live/snapshot.ts) keeps accepting
// scores 0–99 on stored games; the 11 rule is `recordScore`'s, for new results only.
import { describe, expect, it } from 'vitest'
import { standings } from '../engine'
import { buildSnapshot, readSnapshot, sessionFromSnapshot } from './snapshot'

/** A v1 snapshot as a board published before T9.2: g1 ended 7–5 (Ana & Cy beat Ben & Dee), g2 on court. */
function v1WithLowScore() {
  return {
    v: 1,
    title: 'Tuesday Open Play',
    play: 'doubles',
    format: 'fair',
    courts: 1,
    players: [
      { id: 'p1', name: 'Ana', status: 'playing' },
      { id: 'p2', name: 'Ben', status: 'playing' },
      { id: 'p3', name: 'Cy', status: 'waiting' },
      { id: 'p4', name: 'Dee', status: 'waiting' },
      { id: 'p5', name: 'Eli', status: 'playing' },
      { id: 'p6', name: 'Fay', status: 'playing' },
    ],
    line: ['p3', 'p4'],
    games: [
      { id: 'g1', court: 1, teamA: ['p1', 'p3'], teamB: ['p2', 'p4'], status: 'scored', scoreA: 7, scoreB: 5 },
      { id: 'g2', court: 1, teamA: ['p5', 'p1'], teamB: ['p6', 'p2'], status: 'playing' },
    ],
  }
}

describe('readSnapshot with a game won under 11 (T9.2)', () => {
  it('reads a snapshot holding a 7–5 game back exactly', () => {
    const snap = readSnapshot(v1WithLowScore())
    expect(snap).not.toBeNull()
    expect(snap).toEqual(v1WithLowScore())
    expect(snap!.games[0]).toMatchObject({ status: 'scored', scoreA: 7, scoreB: 5 })
  })

  it('reads a snapshot holding a 1–0 game', () => {
    const raw = v1WithLowScore()
    raw.games[0] = { ...raw.games[0], scoreA: 1, scoreB: 0 }
    expect(readSnapshot(raw)?.games[0]).toMatchObject({ scoreA: 1, scoreB: 0 })
  })

  it('the player view counts the 7–5 game in the standings (Ana & Cy 1–0, Ben & Dee 0–1)', () => {
    const session = sessionFromSnapshot(readSnapshot(v1WithLowScore())!)
    const rows = new Map(standings(session).map((r) => [r.playerId, r]))
    for (const p of ['p1', 'p3']) expect([rows.get(p)?.wins, rows.get(p)?.pointsFor, rows.get(p)?.pointsAgainst], p).toEqual([1, 7, 5])
    for (const p of ['p2', 'p4']) expect([rows.get(p)?.losses, rows.get(p)?.pointsFor, rows.get(p)?.pointsAgainst], p).toEqual([1, 5, 7])
  })

  it('a session rebuilt from it builds the same snapshot again, now with `save` (T12.4)', () => {
    const snap = readSnapshot(v1WithLowScore())!
    expect(buildSnapshot(sessionFromSnapshot(snap))).toEqual({ ...snap, save: 6 })
  })
})
