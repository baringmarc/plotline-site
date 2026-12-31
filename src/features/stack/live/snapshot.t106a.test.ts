// T10.6a Players' live view: the games ahead in the snapshot (TASKS.md Milestone 10, T10.6a; SPEC §4 "Snapshot").
// The players' board has no pairs or fixed matches (the snapshot carries them for another host since T12.4, and
// `sessionFromSnapshot` leaves them out), so a phone doesn't work out who goes on whole. Plan: `buildSnapshot` adds
// `ahead` (`gamesAhead`, one number per place in the line) in Fair rotation only, and only when it differs from counting
// the line by the courtful; no new `v`, and a snapshot without it (an older organizer page) reads as before. SPEC: null is
// "a player the line doesn't settle: a lone solo among pairs, who waits until another solo is free"; "a list of another
// length, or with anything but null and whole numbers from 0 to the line's length plus the courts, is refused".
import { describe, expect, it } from 'vitest'
import { addMatch, createSession, fillCourts, gamesAhead } from '../engine'
import type { Format, Session, Team } from '../types'
import { buildSnapshot, readSnapshot, sessionFromSnapshot } from './snapshot'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']
const PAIRS: [string, string][] = [
  ['Eli', 'Fay'],
  ['Hal', 'Ida'],
]

const start = (count: number, more: Partial<Parameters<typeof createSession>[0]> = {}) =>
  fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, count), ...more }))
/** In line: the pair Eli & Fay, Gus, the pair Hal & Ida, Jo. Jo goes on before Hal & Ida. */
const paired = (more: Partial<Parameters<typeof createSession>[0]> = {}) => start(10, { locks: PAIRS, ...more })
type Loose = Record<string, unknown> & { line: string[] }
const loose = (s: Session): Loose => JSON.parse(JSON.stringify(buildSnapshot(s))) as Loose

describe('buildSnapshot: ahead (T10.6a)', () => {
  it('is there when pairs change who goes on when, one number per place in the line, and v stays 1', () => {
    const s = paired()
    const snap = buildSnapshot(s)
    expect(snap.ahead).toEqual([0, 0, 0, 1, 1, 0])
    expect(snap.ahead).toEqual(gamesAhead(s))
    expect(snap.v).toBe(1)
  })

  it('is there for a fixed match, which goes on whole', () => {
    const base = start(12)
    const team = (names: string[]) => names.map((n) => base.players.find((p) => p.name === n)!.id) as Team
    const snap = buildSnapshot(addMatch(base, team(['Hal', 'Ida']), team(['Jo', 'Kit'])))
    expect(snap.ahead).toEqual([0, 0, 0, 1, 1, 1, 1, 0])
  })

  it('a Winner only stack has it too, and v stays 2', () => {
    expect(buildSnapshot(paired({ scoring: 'winner' }))).toMatchObject({ v: 2, ahead: [0, 0, 0, 1, 1, 0] })
  })

  it.each<[string, () => Session]>([
    ['solos', () => start(12)],
    ['singles', () => start(7, { play: 'singles' })],
    ['pairs that fill each court in line order', () => start(12, { locks: [['Eli', 'Fay'], ['Gus', 'Hal']] })],
    ['an empty line', () => start(4)],
  ])('is left out when counting by the courtful gives the same: %s', (_label, make) => {
    // The same board with pairs that don't fit has it, so leaving it out here is a choice.
    expect(buildSnapshot(paired())).toHaveProperty('ahead')
    expect(buildSnapshot(make())).not.toHaveProperty('ahead')
  })

  it.each<Format>(['winners-split', 'skill-groups', 'winners-losers'])('is left out in %s, where results or levels decide', (format) => {
    expect(buildSnapshot(paired())).toHaveProperty('ahead')
    expect(buildSnapshot(paired({ format }))).not.toHaveProperty('ahead')
  })

  it('is still there beside the pairs, which are for another host: the players’ board has none (T12.4)', () => {
    const snap = buildSnapshot(paired())
    expect(snap).toHaveProperty('ahead')
    expect(snap.players.filter((p) => p.partner).map((p) => p.name)).toEqual(['Eli', 'Fay', 'Hal', 'Ida'])
    expect(JSON.stringify(sessionFromSnapshot(snap))).not.toContain('partner')
  })
})

describe('readSnapshot: ahead (T10.6a)', () => {
  it.each(['points', 'winner'] as const)('reads it back exactly (%s)', (scoring) => {
    const snap = buildSnapshot(paired({ scoring }))
    const read = readSnapshot(JSON.parse(JSON.stringify(snap)))
    expect(read).toEqual(snap)
    expect(read!.ahead).toEqual([0, 0, 0, 1, 1, 0])
  })

  it('reads a snapshot without it (an older organizer page), and adds none', () => {
    const d = loose(paired())
    expect(d).toHaveProperty('ahead')
    delete d.ahead
    const read = readSnapshot(d)
    expect(read).toEqual(d)
    expect(read).not.toHaveProperty('ahead')
  })

  it.each<[string, unknown]>([
    ['shorter than the line', [0, 0, 0, 1, 1]],
    ['longer than the line', [0, 0, 0, 1, 1, 0, 0]],
    ['empty', []],
    ['with a negative number', [0, 0, 0, 1, 1, -1]],
    ['with a fraction', [0, 0, 0, 1, 1, 0.5]],
    ['with a number as text', [0, 0, 0, 1, 1, '0']],
    ['with a number over the line’s length plus the courts', [0, 0, 0, 1, 1, 8]],
    ['with true for a number', [0, 0, 0, 1, 1, true]],
    ['with a null, but shorter than the line', [0, 0, 0, 1, null]],
    ['that is a number', 1],
    ['that is null', null],
    ['that is text', '000110'],
    ['that is an object', { 0: 0, length: 6 }],
  ])('refuses a list %s', (_label, bad) => {
    const d = loose(paired())
    expect(readSnapshot(d), 'the untouched snapshot reads').not.toBeNull()
    expect(d.line).toHaveLength(6)
    d.ahead = bad
    expect(readSnapshot(d)).toBeNull()
  })

  it('takes numbers up to the line’s length plus the courts, and null for a player the line doesn’t settle', () => {
    const d = loose(paired())
    expect([d.line.length, d.courts]).toEqual([6, 1])
    d.ahead = [0, 0, 0, 1, 7, null]
    expect(readSnapshot(d)!.ahead).toEqual([0, 0, 0, 1, 7, null])
  })

  it.each(['points', 'winner'] as const)('a lone solo among pairs is sent as null, and the board reads back whole (%s)', (scoring) => {
    // On court: Ana & Ben against Cy & Dee. In line: Eli, then the pair Fay & Gus, who go on without her.
    const s = start(7, { scoring, locks: [['Ana', 'Ben'], ['Cy', 'Dee'], ['Fay', 'Gus']] })
    const snap = buildSnapshot(s)
    expect(snap.ahead).toEqual([null, 0, 0])
    const read = readSnapshot(JSON.parse(JSON.stringify(snap)))
    expect(read).toEqual(snap)
    expect(read!.ahead).toEqual([null, 0, 0])
  })

  it('the rebuilt session has no such field: it belongs to the snapshot', () => {
    const snap = buildSnapshot(paired())
    expect(snap).toHaveProperty('ahead')
    expect(sessionFromSnapshot(snap)).not.toHaveProperty('ahead')
  })
})
