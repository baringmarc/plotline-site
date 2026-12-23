// T10.6a Players' live view: where a player stands, and their games (TASKS.md Milestone 10, T10.6a).
// Do: "on court now (which court, with and against whom), '5th in line' with how many games go on first, or on a break …
// Where the format doesn't play in line order (rounds, Round Robin), the view says they're waiting, with no place or
// number of games." Acceptance: "each state above, … singles, pairs, a Winner only stack".
// Plan names, in src/features/stack/live/whereIs.ts: `whereIs(session, playerId, ahead?)` gives
// `{ kind: 'court', court, with, against }` (lists of names, none in `with` in singles), `{ kind: 'line', place, ahead }`
// (`ahead` null in Winners stay, Skill groups and Winners vs Losers), `{ kind: 'waiting' }`, `{ kind: 'break' }`, or null
// for an unknown or removed player; `ahead` is the snapshot's list, and without it the line is counted by the courtful.
// `gamesOf(session, playerId)`: `{ id, won, score: [own, other] | null, with, against }[]`, newest first.
import { describe, expect, it } from 'vitest'
import { createSession, fillCourts, recordScore, recordWinner, removePlayer, skipGame, timeOut } from '../engine'
import type { Format, Session } from '../types'
import { buildSnapshot, sessionFromSnapshot } from './snapshot'
import { gamesOf, whereIs } from './whereIs'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']

/** Fair rotation on one court: Ana & Cy against Ben & Dee, Eli first in line. */
const start = (count: number, more: Partial<Parameters<typeof createSession>[0]> = {}) =>
  fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, count), ...more }))
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const on = (s: Session, court = 1) => s.games.find((g) => g.status === 'playing' && g.court === court)!
const where = (s: Session, name: string, ahead?: (number | null)[]) => whereIs(s, idOf(s, name), ahead)

describe('whereIs: on court (T10.6a)', () => {
  it('doubles: the court, the partner and both opponents', () => {
    const s = start(12, { courts: 2 })
    expect(where(s, 'Ana')).toEqual({ kind: 'court', court: 1, with: ['Cy'], against: ['Ben', 'Dee'] })
    expect(where(s, 'Dee')).toEqual({ kind: 'court', court: 1, with: ['Ben'], against: ['Ana', 'Cy'] })
    expect(where(s, 'Hal')).toEqual({ kind: 'court', court: 2, with: ['Fay'], against: ['Eli', 'Gus'] })
  })

  it('singles: nobody beside them, one opponent', () => {
    const s = start(5, { play: 'singles' })
    expect(where(s, 'Ana')).toEqual({ kind: 'court', court: 1, with: [], against: ['Ben'] })
    expect(where(s, 'Ben')).toEqual({ kind: 'court', court: 1, with: [], against: ['Ana'] })
  })

  it('goes by the game on now, not one that ended on the same court', () => {
    let s = start(8)
    s = fillCourts(recordScore(s, on(s).id, 11, 7))
    expect(where(s, 'Eli')).toEqual({ kind: 'court', court: 1, with: ['Gus'], against: ['Fay', 'Hal'] })
    expect(where(s, 'Ana')).toMatchObject({ kind: 'line' })
  })

  it.each<Format>(['americano', 'mexicano', 'round-robin', 'winners-split', 'skill-groups', 'winners-losers'])('in %s too', (format) => {
    const s = start(8, { format })
    const g = on(s)
    const nameOf = (id: string) => s.players.find((p) => p.id === id)!.name
    expect(whereIs(s, g.teamA[0])).toEqual({ kind: 'court', court: 1, with: [nameOf(g.teamA[1]!)], against: g.teamB.map(nameOf) })
  })
})

describe('whereIs: in line (T10.6a)', () => {
  it('Fair rotation, doubles: the place, and one game ahead for every four before them', () => {
    const s = start(12, { courts: 1 })
    expect(['Eli', 'Hal', 'Ida', 'Lu'].map((n) => where(s, n))).toEqual([
      { kind: 'line', place: 1, ahead: 0 },
      { kind: 'line', place: 4, ahead: 0 },
      { kind: 'line', place: 5, ahead: 1 },
      { kind: 'line', place: 8, ahead: 1 },
    ])
  })

  it('singles: one game ahead for every two before them', () => {
    const s = start(7, { play: 'singles' })
    expect(['Cy', 'Dee', 'Eli', 'Gus'].map((n) => where(s, n))).toEqual([
      { kind: 'line', place: 1, ahead: 0 },
      { kind: 'line', place: 2, ahead: 0 },
      { kind: 'line', place: 3, ahead: 1 },
      { kind: 'line', place: 5, ahead: 2 },
    ])
  })

  it('a Winner only stack, and one rebuilt from a snapshot, the same', () => {
    const s = start(10, { scoring: 'winner' })
    expect(where(s, 'Ida')).toEqual({ kind: 'line', place: 5, ahead: 1 })
    expect(where(sessionFromSnapshot(buildSnapshot(s)), 'Ida')).toEqual({ kind: 'line', place: 5, ahead: 1 })
  })

  it('takes the number of games from the list it is given (pairs), and the place from the line', () => {
    const s = start(10)
    const list: (number | null)[] = [0, 0, 0, 1, 1, 0]
    expect(where(s, 'Hal', list)).toEqual({ kind: 'line', place: 4, ahead: 1 })
    expect(where(s, 'Jo', list)).toEqual({ kind: 'line', place: 6, ahead: 0 })
  })

  it('a lone solo among locked pairs: their place, with no number, and the pair behind keeps its own', () => {
    // On court: Ana & Ben against Cy & Dee. In line: Eli, then the pair Fay & Gus.
    const s = start(7, { locks: [['Ana', 'Ben'], ['Cy', 'Dee'], ['Fay', 'Gus']] })
    const { ahead } = buildSnapshot(s)
    const phone = sessionFromSnapshot(buildSnapshot(s))
    expect(where(phone, 'Eli', ahead)).toEqual({ kind: 'line', place: 1, ahead: null })
    expect(where(phone, 'Gus', ahead)).toEqual({ kind: 'line', place: 3, ahead: 0 })
  })

  it.each<Format>(['winners-split', 'skill-groups', 'winners-losers'])('%s: the place only, since results or levels decide who plays', (format) => {
    const s = start(10, { format })
    expect(where(s, 'Eli')).toEqual({ kind: 'line', place: 1, ahead: null })
    expect(where(s, 'Jo')).toEqual({ kind: 'line', place: 6, ahead: null })
  })
})

describe('whereIs: waiting, on a break, gone (T10.6a)', () => {
  it.each<Format>(['americano', 'mexicano', 'round-robin'])('%s: waiting, with no place and no number of games', (format) => {
    const s = start(6, { format })
    expect(s.line).toHaveLength(2)
    for (const id of s.line) expect(whereIs(s, id)).toEqual({ kind: 'waiting' })
  })

  it.each<Format>(['fair', 'winners-split', 'americano'])('on a break in %s', (format) => {
    const s = start(8, { format })
    const id = s.line[1]
    expect(whereIs(timeOut(s, id), id)).toEqual({ kind: 'break' })
  })

  it('a removed player and an unknown id are nowhere', () => {
    const s = start(8)
    expect(where(removePlayer(s, idOf(s, 'Fay')), 'Fay')).toBeNull()
    expect(whereIs(s, 'nobody')).toBeNull()
    expect(whereIs(s, '')).toBeNull()
  })
})

describe('gamesOf: a player’s own games (T10.6a)', () => {
  it('doubles: the partner, the opponents, and their own points first', () => {
    let s = start(8)
    s = fillCourts(recordScore(s, on(s).id, 11, 7))
    expect(gamesOf(s, idOf(s, 'Ana'))).toEqual([{ id: 'g1', won: true, score: [11, 7], with: ['Cy'], against: ['Ben', 'Dee'] }])
    expect(gamesOf(s, idOf(s, 'Dee'))).toEqual([{ id: 'g1', won: false, score: [7, 11], with: ['Ben'], against: ['Ana', 'Cy'] }])
  })

  it('newest first, without the game on court or one that ended with no score', () => {
    let s = start(2, { play: 'singles' })
    s = fillCourts(recordScore(s, on(s).id, 11, 5))
    s = fillCourts(skipGame(s, on(s).id))
    s = fillCourts(recordScore(s, on(s).id, 9, 11))
    expect(s.games.map((g) => g.status)).toEqual(['scored', 'skipped', 'scored', 'playing'])
    expect(gamesOf(s, idOf(s, 'Ana'))).toEqual([
      { id: 'g3', won: false, score: [9, 11], with: [], against: ['Ben'] },
      { id: 'g1', won: true, score: [11, 5], with: [], against: ['Ben'] },
    ])
    expect(gamesOf(s, idOf(s, 'Ben')).map((g) => [g.id, g.won, g.score])).toEqual([
      ['g3', true, [11, 9]],
      ['g1', false, [5, 11]],
    ])
  })

  it('a Winner only stack: won or lost, with no score', () => {
    let s = start(8, { scoring: 'winner' })
    s = fillCourts(recordWinner(s, on(s).id, 'B'))
    expect(gamesOf(s, idOf(s, 'Ben'))).toEqual([{ id: 'g1', won: true, score: null, with: ['Dee'], against: ['Ana', 'Cy'] }])
    expect(gamesOf(s, idOf(s, 'Cy'))).toEqual([{ id: 'g1', won: false, score: null, with: ['Ana'], against: ['Ben', 'Dee'] }])
  })

  it('still names someone who left since', () => {
    let s = start(8)
    s = fillCourts(recordScore(s, on(s).id, 11, 7))
    s = removePlayer(s, idOf(s, 'Ben'))
    expect(gamesOf(s, idOf(s, 'Ana'))[0].against).toEqual(['Ben', 'Dee'])
  })

  it('is empty for a player with no game yet, and for an unknown id', () => {
    let s = start(8)
    s = fillCourts(recordScore(s, on(s).id, 11, 7))
    expect(gamesOf(s, idOf(s, 'Eli'))).toEqual([])
    expect(gamesOf(s, 'nobody')).toEqual([])
  })
})
