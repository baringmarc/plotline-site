// T9.6 Fixed matches and the live snapshot (TASKS.md Milestone 9). Do: "The snapshot is unchanged: the players show in
// the line as usual." Plan names: `addMatch(session, teamA, teamB)`, `cancelMatch(session, playerId)`;
// `Session.matches` is not carried by `buildSnapshot`; no snapshot version change.
import { describe, expect, it } from 'vitest'
import { addMatch, cancelMatch, createSession, fillCourts } from '../engine'
import type { Session, Team } from '../types'
import { buildSnapshot, readSnapshot } from './snapshot'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const team = (s: Session, list: string[]) => list.map((n) => idOf(s, n)) as Team

describe('the snapshot does not carry fixed matches (T9.6)', () => {
  it('a board with a waiting match publishes the players in the line as usual, with no matches field and the same version', () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, title: 'Friday Open Play' }))
    const withMatch = addMatch(s, team(s, ['Eli', 'Ida']), team(s, ['Fay', 'Jo']))
    expect(withMatch.matches).toHaveLength(1)
    const snap = JSON.parse(JSON.stringify(buildSnapshot(withMatch))) as Record<string, unknown>
    expect('matches' in snap).toBe(false)
    expect(snap.v).toBe(1)
    // The line is the session's line (the members standing together), waiting players only.
    expect(snap.line).toEqual(withMatch.line)
    expect(snap.line).toHaveLength(6)
    // The same board without the match publishes the same snapshot.
    expect(buildSnapshot(withMatch)).toEqual(buildSnapshot(cancelMatch(withMatch, idOf(s, 'Eli'))))
    expect(readSnapshot(snap)).toEqual(buildSnapshot(withMatch))
  })
})
