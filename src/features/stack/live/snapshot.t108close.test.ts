// T10.8 Close any court: the live snapshot (TASKS.md Milestone 10, T10.8, Acceptance (user, 2026-12-24)): "the … player
// link … after Court 1 closes; … live boards from before still load". Plan: "`closed` when there is one, no new `v` …;
// `readSnapshot` refuses the bad lists above [not under `courts`, repeated or out of order, or with a game playing on
// it]; `sessionFromSnapshot` keeps it. `courts` stays the highest number". Since T12.4 (user, 2026-12-30) the closing marks
// are in it for another host, and `sessionFromSnapshot`, the players' board, leaves them out.
import { describe, expect, it } from 'vitest'
import { closeCourt, createSession, fillCourts, keepCourt, openCourts, recordScore, recordWinner } from '../engine'
import type { Session } from '../types'
import { buildSnapshot, readSnapshot, sessionFromSnapshot } from './snapshot'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned']

const three = (scoring?: 'winner') => fillCourts(createSession({ format: 'fair', courts: 3, names: NAMES, title: 'Friday Open Play', scoring }))
const playingOn = (s: Session, court: number) => s.games.find((g) => g.court === court && g.status === 'playing')!
/** Court 1 closed after its game. */
function closedOne(scoring?: 'winner'): Session {
  const s = closeCourt(three(scoring), 1)
  const { id } = playingOn(s, 1)
  return fillCourts(scoring ? recordWinner(s, id, 'A') : recordScore(s, id, 11, 5))
}
/** Five courts with 2 and 4 closed; ten players, so courts 1 and 3 are busy and court 5 is free. */
const gapped = () => fillCourts(closeCourt(closeCourt(createSession({ format: 'fair', courts: 5, names: NAMES.slice(0, 10) }), 2), 4))

/** As it comes from the database. */
const wire = (s: Session) => JSON.parse(JSON.stringify(buildSnapshot(s))) as Record<string, unknown>

describe('the snapshot holds the closed courts (T10.8)', () => {
  it('Court 1 of 3 closed: `closed` is [1], `courts` stays 3, and it’s still version 1', () => {
    const snap = wire(closedOne())
    expect(snap).toMatchObject({ v: 1, courts: 3, closed: [1] })
    expect(readSnapshot(snap)).toEqual(buildSnapshot(closedOne()))
  })

  it('Winner only stays version 2', () => {
    const snap = wire(closedOne('winner'))
    expect(snap).toMatchObject({ v: 2, courts: 3, closed: [1] })
    expect(readSnapshot(snap)).toEqual(buildSnapshot(closedOne('winner')))
  })

  it('has no `closed` when every court is open, also after the last one closed', () => {
    expect('closed' in wire(three())).toBe(false)
    const s = closeCourt(three(), 3)
    const last = fillCourts(recordScore(s, playingOn(s, 3).id, 11, 5))
    expect('closed' in wire(last)).toBe(false)
    expect(wire(last).courts).toBe(2)
  })

  it('the closing marks are all in it, for another host, and none on the players’ board (T12.4)', () => {
    const closing = closeCourt(closeCourt(three(), 1), 3)
    expect(closing.closing).toEqual([1, 3])
    const kept = buildSnapshot(keepCourt(keepCourt(closing, 1), 3))
    expect(wire(closing).closing).toEqual([1, 3])
    expect(buildSnapshot(closing)).toEqual({ ...kept, closing: [1, 3] })
    const players = sessionFromSnapshot(readSnapshot(wire(closing))!)
    expect('closing' in players).toBe(false)
    expect(players).toEqual(sessionFromSnapshot(kept))
  })

  it('the player’s page rebuilds a session with the same open courts, and the closed court’s game still there', () => {
    const back = sessionFromSnapshot(readSnapshot(wire(closedOne()))!)
    expect(back).toMatchObject({ courts: 3, closed: [1] })
    expect(openCourts(back)).toEqual([2, 3])
    expect(back.games.find((g) => g.court === 1)).toMatchObject({ status: 'scored', scoreA: 11, scoreB: 5 })
    const all = sessionFromSnapshot(readSnapshot(wire(three()))!)
    expect(all.closed).toBeUndefined()
    expect(openCourts(all)).toEqual([1, 2, 3])
  })

  it('the lists are copies: changing one changes nothing else', () => {
    const session = gapped()
    const snap = buildSnapshot(session)
    const read = readSnapshot(snap)!
    const back = sessionFromSnapshot(read)
    back.closed!.push(99)
    expect(read.closed).toEqual([2, 4])
    read.closed!.push(99)
    expect(snap.closed).toEqual([2, 4])
    snap.closed!.push(99)
    expect(session.closed).toEqual([2, 4])
  })
})

describe('readSnapshot (T10.8)', () => {
  it('a board from before, with no closed courts, still reads', () => {
    const old = wire(gapped())
    delete old.closed
    const back = readSnapshot(old)
    expect(back).not.toBeNull()
    expect(openCourts(sessionFromSnapshot(back!))).toEqual([1, 2, 3, 4, 5])
  })

  it.each<[string, unknown]>([
    ['the highest court', [5]],
    ['the highest court too', [2, 5]],
    ['a court above it', [2, 6]],
    ['a number twice', [2, 2]],
    ['out of order', [4, 2]],
    ['a court with a game playing on it', [1]],
    ['one of them with a game playing on it', [2, 3]],
    ['court 0', [0]],
    ['not a whole number', [2.5]],
    ['a string', ['2']],
    ['a number, not a list', 2],
    ['true', true],
    ['null', null],
  ])('refuses closed with %s', (_label, closed) => {
    expect(readSnapshot(wire(gapped()))?.closed, 'as built, it reads').toEqual([2, 4])
    expect(readSnapshot({ ...wire(gapped()), closed: [4] })?.closed, 'another good list reads').toEqual([4])
    expect(readSnapshot({ ...wire(gapped()), closed })).toBeNull()
  })
})
