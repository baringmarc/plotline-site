// T9.3 Winner-only scoring: the live snapshot (TASKS.md Milestone 9; SPEC §4 "Live stacks"; SPEC §6 rows of 2026-12-07).
// Do: "The live snapshot goes to `v: 2` (adds the mode and `winner`); `readSnapshot` reads `v: 1` and `v: 2`, so a
// phone on an old tab ignores v2 boards until it reloads". Acceptance: "snapshot v1 and v2 read back, v2 rebuilt on
// the player view with the right winners".
// Plan names (live/snapshot.ts): `buildSnapshot` writes `v: 1` exactly as today for a Points session, and `v: 2` for a
// Winner only session, adding `scoring: 'winner'` and each scored game's `winner`; `readSnapshot` accepts v1 and v2
// (v2 must have `scoring: 'winner'`; its scored games have `winner` and no scores); `sessionFromSnapshot` restores
// `scoring`. `SNAPSHOT_VERSION` is the latest (2).
import { describe, expect, it } from 'vitest'
import { createSession, fillCourts, recordScore, recordWinner, scoringOf, skipGame, standings, timeOut } from '../engine'
import type { Session } from '../types'
import { SNAPSHOT_VERSION, buildSnapshot, hostSession, readSnapshot, sessionFromSnapshot } from './snapshot'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']

const playingOn = (s: Session, court: number) => s.games.find((g) => g.court === court && g.status === 'playing')!

/** A Winner only session mid-play: court 1 won by A, court 2 won by B, a skip, someone on a time out. */
function winnerMid(): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 2, title: 'Friday Open Play', names: NAMES, scoring: 'winner' }))
  s = fillCourts(recordWinner(s, playingOn(s, 1).id, 'A'))
  s = fillCourts(recordWinner(s, playingOn(s, 2).id, 'B'))
  s = fillCourts(skipGame(s, playingOn(s, 1).id))
  const waiting = s.players.find((p) => p.status === 'waiting')!
  return timeOut(s, waiting.id)
}

function pointsMid(): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 2, title: 'Friday Open Play', names: NAMES }))
  s = fillCourts(recordScore(s, playingOn(s, 1).id, 11, 7))
  s = fillCourts(recordScore(s, playingOn(s, 2).id, 4, 11))
  return s
}

type Loose = Record<string, unknown> & { games: Record<string, unknown>[] }
const loose = (s: Session): Loose => JSON.parse(JSON.stringify(buildSnapshot(s))) as Loose
const firstScored = (d: Loose) => d.games.find((g) => g.status === 'scored')!

describe('SNAPSHOT_VERSION (T9.3)', () => {
  it('is 2, the latest format', () => {
    expect(SNAPSHOT_VERSION).toBe(2)
  })
})

describe('buildSnapshot (T9.3)', () => {
  it('a Points session still builds v: 1 exactly as before: no scoring field, no winner on any game', () => {
    const snap = loose(pointsMid())
    expect(snap.v).toBe(1)
    expect('scoring' in snap).toBe(false)
    for (const g of snap.games) expect('winner' in g, String(g.id)).toBe(false)
    expect(snap.games.filter((g) => g.status === 'scored').map((g) => [g.scoreA, g.scoreB])).toEqual([
      [11, 7],
      [4, 11],
    ])
  })

  it("a Winner only session builds v: 2 with scoring: 'winner' and each scored game's winner, and no scores", () => {
    const s = winnerMid()
    const snap = loose(s)
    expect(snap.v).toBe(2)
    expect(snap.scoring).toBe('winner')
    const scored = snap.games.filter((g) => g.status === 'scored')
    expect(scored.map((g) => g.winner)).toEqual(['A', 'B'])
    for (const g of snap.games) {
      expect('scoreA' in g, String(g.id)).toBe(false)
      expect('scoreB' in g, String(g.id)).toBe(false)
      if (g.status !== 'scored') expect('winner' in g, String(g.id)).toBe(false)
    }
    // The rest is the same projection as a v1 board: title, play, format, courts, players, line.
    expect(snap.title).toBe('Friday Open Play')
    expect(snap.courts).toBe(2)
    expect(snap.line).toEqual(s.line)
    expect((snap.players as unknown[]).length).toBe(s.players.length)
  })

  it('does not change the session', () => {
    const s = winnerMid()
    const before = JSON.parse(JSON.stringify(s))
    buildSnapshot(s)
    expect(s).toEqual(before)
  })
})

describe('readSnapshot reads v1 and v2 back (T9.3)', () => {
  it('reads a v1 (Points) snapshot back exactly', () => {
    const snap = buildSnapshot(pointsMid())
    expect(readSnapshot(JSON.parse(JSON.stringify(snap)))).toEqual(snap)
  })

  it('reads a v2 (Winner only) snapshot back exactly', () => {
    const snap = buildSnapshot(winnerMid())
    const back = readSnapshot(JSON.parse(JSON.stringify(snap)))
    expect(back).toEqual(snap)
    expect(back).toMatchObject({ v: 2, scoring: 'winner' })
  })

  it("refuses a v2 snapshot without scoring: 'winner'", () => {
    const none = loose(winnerMid())
    delete none.scoring
    expect(readSnapshot(none)).toBeNull()
    for (const scoring of ['points', 'Winner', '', 2, null]) {
      const d = loose(winnerMid())
      d.scoring = scoring
      expect(readSnapshot(d), String(scoring)).toBeNull()
    }
  })

  it('refuses a v2 scored game with no winner or a winner other than A or B', () => {
    const none = loose(winnerMid())
    delete firstScored(none).winner
    expect(readSnapshot(none)).toBeNull()
    for (const winner of ['C', 'a', '', 1, null]) {
      const d = loose(winnerMid())
      firstScored(d).winner = winner
      expect(readSnapshot(d), String(winner)).toBeNull()
    }
  })

  it('refuses a v2 scored game that holds scores', () => {
    const d = loose(winnerMid())
    Object.assign(firstScored(d), { scoreA: 11, scoreB: 5 })
    expect(readSnapshot(d)).toBeNull()
  })

  it('a Points board marked v: 2 is refused (v2 is only a Winner only board)', () => {
    const d = loose(pointsMid())
    d.v = 2
    expect(readSnapshot(d)).toBeNull()
  })
})

describe('sessionFromSnapshot (T9.3): the player view rebuilds a v2 board with the right winners', () => {
  it('restores the mode and each scored game’s winner', () => {
    const s = winnerMid()
    const back = sessionFromSnapshot(readSnapshot(JSON.parse(JSON.stringify(buildSnapshot(s))))!)
    expect(scoringOf(back)).toBe('winner')
    expect(back.games.map((g) => [g.id, g.status, g.winner])).toEqual(s.games.map((g) => [g.id, g.status, g.winner]))
  })

  it('the rebuilt board’s standings match the organizer’s: same wins and losses, points 0', () => {
    const s = winnerMid()
    const back = sessionFromSnapshot(readSnapshot(JSON.parse(JSON.stringify(buildSnapshot(s))))!)
    const rows = (x: Session) => standings(x).map((r) => [r.name, r.place, r.wins, r.losses, r.games, r.pointsFor, r.pointsAgainst])
    expect(rows(back)).toEqual(rows(s))
    const g1 = s.games[0]
    const winners = g1.winner === 'A' ? g1.teamA : g1.teamB
    for (const pid of winners) expect(standings(back).find((r) => r.playerId === pid)!.wins, pid).toBeGreaterThanOrEqual(1)
    expect(standings(back).every((r) => r.pointsFor === 0 && r.pointsAgainst === 0)).toBe(true)
  })

  it('a v1 board rebuilds as Points', () => {
    const back = sessionFromSnapshot(readSnapshot(JSON.parse(JSON.stringify(buildSnapshot(pointsMid()))))!)
    expect(scoringOf(back)).toBe('points')
    expect(back.scoring).toBeUndefined()
  })

  it('a rebuilt v2 board builds the same snapshot again: a host’s all of it, a player’s all but the order four solos stood in (T12.4)', () => {
    const snap = readSnapshot(JSON.parse(JSON.stringify(buildSnapshot(winnerMid()))))!
    expect(buildSnapshot(hostSession(snap)!)).toEqual(snap)
    const games = snap.games.map((g) => {
      const rest = { ...g }
      delete rest.order
      return rest
    })
    expect(buildSnapshot(sessionFromSnapshot(snap))).toEqual({ ...snap, games })
  })
})
