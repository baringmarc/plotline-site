// T9.6 Fixed matches and the live snapshot (TASKS.md Milestone 9). Do: "the players show in the line as usual." Plan
// names: `addMatch(session, teamA, teamB)`, `cancelMatch(session, playerId)`; no snapshot version change. Since T10.6a the
// snapshot may say how many games go on before each waiting player's (`ahead`, `gamesAhead`; snapshot.t106a.test.ts). Since
// T12.4 (user, 2026-12-30) `buildSnapshot` carries `Session.matches` for another host, and `sessionFromSnapshot`, the
// players' board, leaves them out (replaces "The snapshot is unchanged").
import { describe, expect, it } from 'vitest'
import { addMatch, cancelMatch, createSession, fillCourts, gamesAhead } from '../engine'
import type { Session, Team } from '../types'
import { buildSnapshot, readSnapshot, sessionFromSnapshot } from './snapshot'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const team = (s: Session, list: string[]) => list.map((n) => idOf(s, n)) as Team

describe('a fixed match goes to another host, not to the players (T9.6; T12.4)', () => {
  it('a board with a waiting match publishes the players in the line as usual, the match beside it, and the same version', () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, title: 'Friday Open Play' }))
    const withMatch = addMatch(s, team(s, ['Eli', 'Ida']), team(s, ['Fay', 'Jo']))
    expect(withMatch.matches).toHaveLength(1)
    const snap = JSON.parse(JSON.stringify(buildSnapshot(withMatch))) as Record<string, unknown>
    expect(snap.matches).toEqual([{ teamA: team(s, ['Eli', 'Ida']), teamB: team(s, ['Fay', 'Jo']) }])
    expect('matches' in sessionFromSnapshot(buildSnapshot(withMatch))).toBe(false)
    expect(snap.v).toBe(1)
    // The line is the session's line (the members standing together), waiting players only.
    expect(snap.line).toEqual(withMatch.line)
    expect(snap.line).toHaveLength(6)
    // The same board without the match publishes the same snapshot, but for the match and the games ahead (T10.6a), which
    // a player's page doesn't count for itself.
    const { ahead, matches, ...rest } = buildSnapshot(withMatch)
    expect(matches).toHaveLength(1)
    expect(rest).toEqual(buildSnapshot(cancelMatch(withMatch, idOf(s, 'Eli'))))
    expect(ahead).toEqual(gamesAhead(withMatch))
    expect(readSnapshot(snap)).toEqual(buildSnapshot(withMatch))
  })
})
