// T10.2 Start times in the live snapshot (TASKS.md Milestone 10, T10.2; SPEC §4 "Snapshot"; SPEC §6 rows of 2026-12-23).
// Do: "The snapshot carries `startedAt` on playing games only, with no new `v`". Acceptance: "a snapshot with and without
// times, a bad `startedAt` refused".
// Plan: `SnapshotGame.startedAt?: number`; `readSnapshot` refuses one that isn't a non-negative whole number, and one on a
// game that isn't playing; `sessionFromSnapshot` keeps it. Since T12.4 an ended game's start time travels as `wentOnAt`, for
// another host only (snapshot.t124.test.ts); `startedAt` stays on playing games.
import { describe, expect, it } from 'vitest'
import { createSession, fillCourts, recordScore, recordWinner, removePlayer, skipGame } from '../engine'
import type { Scoring, Session } from '../types'
import { buildSnapshot, hostSession, readSnapshot, sessionFromSnapshot } from './snapshot'

const T1 = Date.parse('2026-12-23T23:40:00+08:00')
const T2 = Date.parse('2026-12-23T23:55:00+08:00')
const T3 = Date.parse('2026-12-24T00:10:00+08:00')
const NAMES = Array.from({ length: 20 }, (_, i) => `P${i + 1}`)

const on = (s: Session, court: number) => s.games.find((g) => g.status === 'playing' && g.court === court)!

/** Three courts: a scored, a skipped and a cancelled game, then three on court, started at T2 (court 1) and T3. */
function mixed(scoring: Scoring = 'points', times = true): Session {
  const at = (t: number) => (times ? t : undefined)
  let s = fillCourts(createSession({ format: 'fair', courts: 3, names: NAMES, scoring }), at(T1))
  s = scoring === 'winner' ? recordWinner(s, on(s, 1).id, 'A', at(T2)) : recordScore(s, on(s, 1).id, 11, 7, at(T2))
  s = fillCourts(s, at(T2))
  s = skipGame(s, on(s, 2).id)
  s = removePlayer(s, on(s, 3).teamA[0])
  s = fillCourts(s, at(T3))
  expect(s.games.map((g) => g.status)).toEqual(['scored', 'skipped', 'cancelled', 'playing', 'playing', 'playing'])
  return s
}

type Loose = Record<string, unknown> & { games: Record<string, unknown>[] }
const loose = (s: Session): Loose => JSON.parse(JSON.stringify(buildSnapshot(s))) as Loose
const withStatus = (d: Loose, status: string) => d.games.find((g) => g.status === status)!

describe('buildSnapshot: start times (T10.2)', () => {
  it.each<[Scoring, number]>([
    ['points', 1],
    ['winner', 2],
  ])('a %s board: each playing game has its own start time, ended games have none, and v stays %i', (scoring, v) => {
    const snap = buildSnapshot(mixed(scoring))
    expect(snap.v).toBe(v)
    expect(snap.games.filter((g) => g.status === 'playing').map((g) => g.startedAt)).toEqual([T2, T3, T3])
    const ended = snap.games.filter((g) => g.status !== 'playing')
    expect(ended).toHaveLength(3)
    for (const g of ended) expect('startedAt' in g, `${g.id} (${g.status})`).toBe(false)
  })

  it('a session without times builds a snapshot without them', () => {
    const snap = buildSnapshot(mixed('points', false))
    for (const g of snap.games) expect('startedAt' in g, g.id).toBe(false)
  })
})

describe('readSnapshot: start times (T10.2)', () => {
  it.each(['points', 'winner'] as const)('reads a %s snapshot with times back equal', (scoring) => {
    const snap = buildSnapshot(mixed(scoring))
    const read = readSnapshot(JSON.parse(JSON.stringify(snap)))
    expect(read).toEqual(snap)
    expect(read!.games.filter((g) => g.status === 'playing').map((g) => g.startedAt)).toEqual([T2, T3, T3])
  })

  it('reads a snapshot without times (an older organizer page), and one where only some games have one', () => {
    const none = loose(mixed('points', false))
    const read = readSnapshot(none)
    expect(read).toEqual(none)
    expect(read!.games.some((g) => 'startedAt' in g)).toBe(false)
    const some = loose(mixed())
    delete withStatus(some, 'playing').startedAt
    expect(readSnapshot(some)!.games.map((g) => g.startedAt)).toEqual([undefined, undefined, undefined, undefined, T3, T3])
  })

  it('accepts 0', () => {
    const d = loose(mixed())
    withStatus(d, 'playing').startedAt = 0
    expect(readSnapshot(d)!.games.find((g) => g.status === 'playing')!.startedAt).toBe(0)
  })

  it.each<[string, unknown]>([
    ['a negative number', -1],
    ['a fraction', T1 + 0.5],
    ['a string', String(T1)],
    ['a date string', '2026-12-23T15:40:00Z'],
    ['null', null],
    ['true', true],
    ['a list', [T1]],
    ['an object', {}],
  ])('refuses a start time that is %s', (_label, bad) => {
    const d = loose(mixed())
    expect(readSnapshot(d), 'the untouched snapshot reads').not.toBeNull()
    withStatus(d, 'playing').startedAt = bad
    expect(readSnapshot(d)).toBeNull()
  })

  it.each(['scored', 'skipped', 'cancelled'])('refuses a start time on a %s game', (status) => {
    const d = loose(mixed())
    withStatus(d, status).startedAt = T1
    expect(readSnapshot(d)).toBeNull()
  })
})

describe('sessionFromSnapshot: start times (T10.2)', () => {
  it('keeps each playing game’s start time, and gives none to the others', () => {
    const snap = buildSnapshot(mixed())
    const s = sessionFromSnapshot(snap)
    expect(s.games.map((g) => g.startedAt)).toEqual([undefined, undefined, undefined, T2, T3, T3])
    expect(s.games.filter((g) => 'startedAt' in g)).toHaveLength(3)
    // The ended games' times are on the board for another host only (T12.4), who builds the same board from it.
    expect(snap.games.map((g) => g.wentOnAt)).toEqual([T1, T1, T1, undefined, undefined, undefined])
    const games = snap.games.map((g) => {
      const rest = { ...g }
      delete rest.wentOnAt
      return rest
    })
    expect(buildSnapshot(s)).toEqual({ ...snap, games })
    expect(buildSnapshot(hostSession(snap)!)).toEqual(snap)
  })

  it('a snapshot without times gives games without them', () => {
    const s = sessionFromSnapshot(buildSnapshot(mixed('points', false)))
    expect(s.games.some((g) => 'startedAt' in g)).toBe(false)
  })
})
