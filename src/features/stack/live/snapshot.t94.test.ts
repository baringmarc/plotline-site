// T9.4 Add or remove a court during a session: the live snapshot (TASKS.md Milestone 9; SPEC §4 "Live stacks";
// SPEC §6 rows of 2026-12-07). Do: "The TV board and the live snapshot follow (`courts` is already in the snapshot;
// the stored `courts` on the server stays as it was at Go live, which the player view doesn't read)". Acceptance:
// "tests cover … the TV and the snapshot showing the new count".
// Plan names: `buildSnapshot` needs no change (it already copies `session.courts`); `readSnapshot` lets a finished,
// skipped (or cancelled) game sit on a court above `courts` (that court was removed later), up to `MAX_COURTS`; a
// playing game must still be on a court within `courts`. No snapshot version change (v1 Points, v2 Winner only).
// `addCourt` and `closeCourt` since T10.8; closing a court other than the last is in snapshot.t108close.test.ts.
import { describe, expect, it } from 'vitest'
import { MAX_COURTS, addCourt, closeCourt, createSession, fillCourts, recordScore, recordWinner, removePlayer, skipGame } from '../engine'
import type { Session } from '../types'
import { buildSnapshot, readSnapshot, sessionFromSnapshot } from './snapshot'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']

const playingOn = (s: Session, court: number) => s.games.find((g) => g.court === court && g.status === 'playing')!
const start = (courts: number, count = 8, scoring?: 'winner') =>
  fillCourts(createSession({ format: 'fair', courts, names: NAMES.slice(0, count), title: 'Friday Open Play', scoring }))
const roundTrip = (s: Session) => readSnapshot(JSON.parse(JSON.stringify(buildSnapshot(s))))

type Loose = Record<string, unknown> & { games: Record<string, unknown>[] }
const loose = (s: Session): Loose => JSON.parse(JSON.stringify(buildSnapshot(s))) as Loose

/** Two courts, then court 2's game ends (scored, skipped or cancelled) and court 2 is removed. */
function removedAfter(end: 'scored' | 'skipped' | 'cancelled', scoring?: 'winner'): Session {
  let s = start(2, 8, scoring)
  const g = playingOn(s, 2)
  if (end === 'scored') s = scoring === 'winner' ? recordWinner(s, g.id, 'B') : recordScore(s, g.id, 11, 4)
  else if (end === 'skipped') s = skipGame(s, g.id)
  else s = removePlayer(s, g.teamA[0])
  return fillCourts(closeCourt(s, 2))
}

describe('the snapshot shows the new court count (T9.4)', () => {
  it('after adding a court, the snapshot has courts 3 and the new court’s game', () => {
    const s = fillCourts(addCourt(start(2, 10)))
    const snap = buildSnapshot(s)
    expect(snap.courts).toBe(3)
    expect(snap.games.filter((g) => g.status === 'playing').map((g) => g.court)).toEqual([1, 2])
    // Ten players: courts 1 and 2 filled, two wait; court 3 stays free until two more are waiting.
    expect(snap.line).toHaveLength(2)
  })

  it('after adding a court that fills, its game is in the snapshot on court 2', () => {
    const s = fillCourts(addCourt(start(1, 8)))
    const snap = buildSnapshot(s)
    expect(snap.courts).toBe(2)
    const g = snap.games.find((x) => x.court === 2)!
    expect(g.status).toBe('playing')
    expect(snap.line).toEqual([])
  })

  it('after removing a court, the snapshot has courts 1', () => {
    expect(buildSnapshot(removedAfter('scored')).courts).toBe(1)
  })

  it('12 courts read back', () => {
    const s = fillCourts(addCourt(start(11, 10)))
    expect(roundTrip(s)).toMatchObject({ courts: 12 })
  })
})

describe('readSnapshot reads a board whose removed court holds finished games (T9.4)', () => {
  it.each([['scored'], ['skipped'], ['cancelled']] as const)('a %s game on the removed court 2 reads back exactly', (end) => {
    const s = removedAfter(end)
    const snap = buildSnapshot(s)
    expect(snap.courts).toBe(1)
    expect(snap.games.some((g) => g.court === 2 && g.status === end)).toBe(true)
    expect(roundTrip(s)).toEqual(snap)
  })

  it('a Winner only (v2) board with a removed court reads back exactly', () => {
    const s = removedAfter('scored', 'winner')
    const snap = buildSnapshot(s)
    expect(snap.v).toBe(2)
    expect(roundTrip(s)).toEqual(snap)
  })

  it('the version stays as before: v1 for a Points board with a removed court', () => {
    expect(buildSnapshot(removedAfter('scored')).v).toBe(1)
  })

  it('the player view rebuilds it: courts 1, and the finished game on court 2 still counts', () => {
    const s = removedAfter('scored')
    const back = sessionFromSnapshot(roundTrip(s)!)
    expect(back.courts).toBe(1)
    expect(back.games.find((g) => g.court === 2)).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 4 })
  })

  it('a finished game on a court up to 12 reads; above 12 it does not', () => {
    const d = loose(removedAfter('scored'))
    const g = d.games.find((x) => x.court === 2)!
    g.court = MAX_COURTS
    expect(readSnapshot(d)).not.toBeNull()
    g.court = MAX_COURTS + 1
    expect(readSnapshot(d)).toBeNull()
  })

  it('a playing game on a court above courts is still refused', () => {
    const d = loose(start(2))
    d.courts = 1
    expect(readSnapshot(d)).toBeNull()
  })
})
