// T12.4 The live session carries all a host needs: the saved text (TASKS.md Milestone 12, T12.4). Acceptance: "`serialize`
// of the rebuilt session is the same text as the organizer's". The database keeps a board's fields in an order of its own,
// so a rebuilt session's fields come in another order than the organizer's.
//
// Plan names: `SESSION_VERSION` exported (6, unchanged); `serialize(session)`: two sessions with equal content give the
// same text, whatever order their fields were set in. The rebuilt sessions themselves are in live/snapshot.t124.test.ts.
import { describe, expect, it } from 'vitest'
import { SESSION_VERSION, addMatch, closeCourt, createSession, deserialize, fillCourts, lockPair, recordScore, replacePlayer, serialize, setLevel } from './engine'
import type { Session } from './types'
import { pushStep } from './undo'

const T = Date.parse('2026-12-31T07:00:00+08:00')
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned', 'Oli', 'Pam']

/** The same content with every object's fields the other way round. */
function reversed<T>(v: T): T {
  if (Array.isArray(v)) return v.map(reversed) as T
  if (typeof v !== 'object' || v === null) return v
  return Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, reversed(x)])) as T
}

/**
 * Two courts, start times, Court 2 closing, Oli & Pam locked with a level, and a fixed match. Ida came in for Ana in the
 * first game, which is scored in a Points session.
 */
function full(scoring: 'points' | 'winner' = 'points'): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 2, title: 'Friday Open Play', names: NAMES, scoring }), T)
  s = replacePlayer(s, 'g1', 'p1', undefined, 'out')
  if (scoring === 'points') s = fillCourts(recordScore(s, 'g1', 11, 7), T + 900_000)
  s = lockPair(setLevel(s, 'p15', 3), 'p15', 'p16')
  const [a, b, c, d] = s.line.filter((id) => id !== 'p15' && id !== 'p16')
  s = addMatch(s, [a, b], [c, d])
  return closeCourt(s, 2)
}

describe('SESSION_VERSION (T12.4)', () => {
  it('is the version saves are written in, 6 as before', () => {
    expect(SESSION_VERSION).toBe(6)
    expect(JSON.parse(serialize(full())).version).toBe(SESSION_VERSION)
  })
})

describe('serialize: equal sessions give the same text (T12.4)', () => {
  it('a level and a pair, set either way round', () => {
    const s = createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 4) })
    const one = lockPair(setLevel(s, 'p1', 2), 'p1', 'p2')
    const other = setLevel(lockPair(s, 'p1', 'p2'), 'p1', 2)
    expect(other).toEqual(one)
    expect(serialize(other)).toBe(serialize(one))
  })

  it.each(['points', 'winner'] as const)('every field of the session, its players, games and matches in another order (%s)', (scoring) => {
    const s = full(scoring)
    const other = reversed(s)
    expect(other).toEqual(s)
    expect(Object.keys(other), 'really another order').not.toEqual(Object.keys(s))
    expect(serialize(other)).toBe(serialize(s))
  })

  it('and it still loads back as the same session, all of it', () => {
    const s = full()
    for (const what of [s.matches, s.closing, s.games[0].replaced, s.games[0].startedAt, s.players[14].level, s.players[14].partner]) expect(what).toBeDefined()
    expect(deserialize(serialize(s))).toEqual(s)
    expect(deserialize(serialize(reversed(s)))).toEqual(s)
    expect(serialize(deserialize(serialize(reversed(s)))!)).toBe(serialize(s))
  })

  it('an action that leaves the session as it was is no undo step, however its fields are ordered', () => {
    const s = full()
    expect(pushStep([], s, reversed(s))).toEqual([])
    expect(pushStep([], s, setLevel(s, 'p1', 1))).toEqual([s])
  })

  it('a different session gives a different text: the order of the line, of a team, of the games and of the players counts', () => {
    const s = full()
    const text = serialize(s)
    const changed: [string, Session][] = [
      ['line', { ...s, line: [...s.line].reverse() }],
      ['team', { ...s, games: s.games.map((g, i) => (i === 0 ? { ...g, teamA: [g.teamA[1]!, g.teamA[0]] } : g)) }],
      ['games', { ...s, games: [...s.games].reverse() }],
      ['players', { ...s, players: [...s.players].reverse() }],
      ['title', { ...s, title: 'Saturday Open Play' }],
    ]
    for (const [what, other] of changed) expect(serialize(other), what).not.toBe(text)
  })
})
