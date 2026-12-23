// T9.4 Add or remove a court during a session: a closing court and the live snapshot (TASKS.md Milestone 9; SPEC §4
// "Courts during a session": "The TV board and the snapshot follow `courts` (neither shows the closing mark)"; SPEC §6
// row of 2026-12-08: "the snapshot doesn't carry the mark").
// Plan names (T10.8, user 2026-12-24): `closeCourt(session, court)` puts a busy court in `Session.closing`;
// `buildSnapshot` still doesn't carry `closing`; no snapshot version change.
import { describe, expect, it } from 'vitest'
import { closeCourt, createSession, fillCourts, keepCourt, recordScore } from '../engine'
import type { Session } from '../types'
import { buildSnapshot, readSnapshot } from './snapshot'

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']
const start = () => fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES, title: 'Friday Open Play' }))
const playingOn = (s: Session, court: number) => s.games.find((g) => g.court === court && g.status === 'playing')!

describe('the snapshot does not carry the closing mark (T9.4, 2026-12-08)', () => {
  it('a closing board builds the same snapshot as the board without the mark, with no closing field', () => {
    const closing = closeCourt(start(), 2)
    expect(closing.closing).toEqual([2])
    const snap = JSON.parse(JSON.stringify(buildSnapshot(closing))) as Record<string, unknown>
    expect('closing' in snap).toBe(false)
    expect(buildSnapshot(closing)).toEqual(buildSnapshot(keepCourt(closing, 2)))
    expect(snap.courts).toBe(2)
    expect(snap.v).toBe(1)
    expect(readSnapshot(snap)).toEqual(buildSnapshot(closing))
  })

  it('once the closing court’s game ends, the snapshot shows courts 1', () => {
    const closing = closeCourt(start(), 2)
    const after = fillCourts(recordScore(closing, playingOn(closing, 2).id, 11, 6))
    const snap = buildSnapshot(after)
    expect(snap.courts).toBe(1)
    expect(snap.games.filter((g) => g.status === 'playing').map((g) => g.court)).toEqual([1])
    expect(readSnapshot(JSON.parse(JSON.stringify(snap)))).toEqual(snap)
  })
})
