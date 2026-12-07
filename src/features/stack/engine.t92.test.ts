// T9.2 The winner needs at least 11 (TASKS.md Milestone 9; SPEC §4 "Results"; SPEC §6 rows of 2026-12-07).
// Names from the approved plan: `MIN_WINNING_SCORE` (11) and the `StackErrorCode` `'low-score'` in engine.ts.
// `recordScore` refuses a result whose higher score is under 11, after the existing `bad-score` (whole numbers
// 0–99) and `tie` checks, and leaves the session unchanged. No win-by-2 rule. Saves (`deserialize`) that already
// hold a lower score still load: the rule is for new results only.
import { describe, expect, it } from 'vitest'
import { MIN_WINNING_SCORE, StackError, createSession, deserialize, fillCourts, recordScore, serialize, standings } from './engine'
import type { Session } from './types'

// ---------- helpers ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay']

function id(s: Session, name: string): string {
  const p = s.players.find((x) => x.name === name)
  if (!p) throw new Error(`no player ${name}`)
  return p.id
}

const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')

/** One court of Fair rotation doubles, six players, the first game on court. */
const started = (): Session => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES }))

function expectCode(fn: () => unknown, code: StackError['code']) {
  let caught: unknown
  try {
    fn()
  } catch (e) {
    caught = e
  }
  expect(caught).toBeInstanceOf(StackError)
  expect((caught as StackError).code).toBe(code)
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o as object)) deepFreeze(v)
  }
  return o
}

// ---------- the constant ----------

describe('MIN_WINNING_SCORE (T9.2)', () => {
  it('is 11', () => {
    expect(MIN_WINNING_SCORE).toBe(11)
  })
})

// ---------- accepted ----------

describe('recordScore accepts a winner on 11 or more (T9.2)', () => {
  it.each([
    [11, 0],
    [11, 9],
    [15, 13],
    [21, 19],
    [0, 11],
    [9, 11],
    [13, 15],
    [19, 21],
  ])('accepts %i–%i and records exactly those scores', (a, b) => {
    const s0 = started()
    const g0 = playing(s0)[0]
    const s = recordScore(s0, g0.id, a, b)
    const g = s.games.find((x) => x.id === g0.id)!
    expect(g.status).toBe('scored')
    expect(g.scoreA).toBe(a)
    expect(g.scoreB).toBe(b)
    const winners = a > b ? g0.teamA : g0.teamB
    const losers = a > b ? g0.teamB : g0.teamA
    const rows = new Map(standings(s).map((r) => [r.playerId, r]))
    for (const p of winners) expect(rows.get(p)?.wins, `winner ${p}`).toBe(1)
    for (const p of losers) expect(rows.get(p)?.losses, `loser ${p}`).toBe(1)
  })

  it('has no win-by-2 rule: 11–10 and 12–11 are accepted', () => {
    for (const [a, b] of [
      [11, 10],
      [10, 11],
      [12, 11],
    ]) {
      const s0 = started()
      const gid = playing(s0)[0].id
      const g = recordScore(s0, gid, a, b).games.find((x) => x.id === gid)!
      expect(g.status, `${a}–${b}`).toBe('scored')
      expect([g.scoreA, g.scoreB]).toEqual([a, b])
    }
  })

  it('still accepts the top of the range, 99–0', () => {
    const s0 = started()
    const gid = playing(s0)[0].id
    const g = recordScore(s0, gid, 99, 0).games.find((x) => x.id === gid)!
    expect([g.status, g.scoreA, g.scoreB]).toEqual(['scored', 99, 0])
  })
})

// ---------- refused ----------

describe('recordScore refuses a winner under 11 with low-score and changes nothing (T9.2)', () => {
  it.each([
    [1, 0],
    [10, 8],
    [9, 7],
    [0, 1],
    [8, 10],
    [7, 9],
    [10, 9],
    [10, 0],
  ])('refuses %i–%i with code low-score', (a, b) => {
    const s = deepFreeze(started())
    const before = JSON.parse(JSON.stringify(s)) as Session
    const gid = playing(s)[0].id
    expectCode(() => recordScore(s, gid, a, b), 'low-score')
    // Nothing changed: the session is equal to what it was, the game is still on court with no score.
    expect(s).toEqual(before)
    const g = s.games.find((x) => x.id === gid)!
    expect(g.status).toBe('playing')
    expect(g.scoreA).toBeUndefined()
    expect(g.scoreB).toBeUndefined()
    expect(standings(s).every((r) => r.wins === 0 && r.losses === 0)).toBe(true)
  })

  it('after a refusal the same game still takes a valid score', () => {
    const s = started()
    const gid = playing(s)[0].id
    expectCode(() => recordScore(s, gid, 10, 8), 'low-score')
    const g = recordScore(s, gid, 11, 8).games.find((x) => x.id === gid)!
    expect([g.status, g.scoreA, g.scoreB]).toEqual(['scored', 11, 8])
  })

  it('checks bad-score (0–99 whole numbers) before low-score', () => {
    const s = started()
    const gid = playing(s)[0].id
    expectCode(() => recordScore(s, gid, 5.5, 3), 'bad-score')
    expectCode(() => recordScore(s, gid, -1, 3), 'bad-score')
    expectCode(() => recordScore(s, gid, 3, Number.NaN), 'bad-score')
    expectCode(() => recordScore(s, gid, 100, 5), 'bad-score')
  })

  it('checks tie before low-score', () => {
    const s = started()
    const gid = playing(s)[0].id
    expectCode(() => recordScore(s, gid, 7, 7), 'tie')
    expectCode(() => recordScore(s, gid, 0, 0), 'tie')
    expectCode(() => recordScore(s, gid, 10, 10), 'tie')
  })

  it('the error is a StackError carrying the code (an Error, named StackError)', () => {
    const s = started()
    let caught: unknown
    try {
      recordScore(s, playing(s)[0].id, 9, 7)
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(Error)
    expect((caught as StackError).name).toBe('StackError')
    expect((caught as StackError).code).toBe('low-score')
  })
})

// ---------- older saves still load ----------

type SaveData = { version: number; session: Record<string, unknown> }

/**
 * A version 3 save written before T9.2: g1 ended 7–5 (Ana & Cy beat Ben & Dee), then all four went to the back
 * in the order they came on, and Eli, Fay, Ana and Ben are on court in g2.
 */
function v3WithLowScore(): SaveData {
  return {
    version: 3,
    session: {
      title: 'Tuesday Open Play',
      play: 'doubles',
      format: 'fair',
      courts: 1,
      players: [
        { id: 'p1', name: 'Ana', status: 'playing' },
        { id: 'p2', name: 'Ben', status: 'playing' },
        { id: 'p3', name: 'Cy', status: 'waiting' },
        { id: 'p4', name: 'Dee', status: 'waiting' },
        { id: 'p5', name: 'Eli', status: 'playing' },
        { id: 'p6', name: 'Fay', status: 'playing' },
      ],
      line: ['p3', 'p4'],
      games: [
        { id: 'g1', court: 1, teamA: ['p1', 'p3'], teamB: ['p2', 'p4'], status: 'scored', scoreA: 7, scoreB: 5 },
        { id: 'g2', court: 1, teamA: ['p5', 'p1'], teamB: ['p6', 'p2'], status: 'playing' },
      ],
    },
  }
}

describe('saves with a winner under 11 still load (T9.2: the rule is for new results only)', () => {
  it('a version 3 save holding a 7–5 game loads with that game as stored', () => {
    const s = deserialize(JSON.stringify(v3WithLowScore()))
    expect(s).not.toBeNull()
    expect(s).toEqual(v3WithLowScore().session)
    const g1 = s!.games.find((g) => g.id === 'g1')!
    expect([g1.status, g1.scoreA, g1.scoreB]).toEqual(['scored', 7, 5])
  })

  it('the loaded 7–5 game counts in the standings (Ana & Cy 1–0, 7 for 5; Ben & Dee 0–1, 5 for 7)', () => {
    const s = deserialize(JSON.stringify(v3WithLowScore()))!
    const rows = new Map(standings(s).map((r) => [r.playerId, r]))
    for (const p of ['p1', 'p3']) {
      expect(rows.get(p)?.wins, p).toBe(1)
      expect(rows.get(p)?.losses, p).toBe(0)
      expect([rows.get(p)?.pointsFor, rows.get(p)?.pointsAgainst], p).toEqual([7, 5])
    }
    for (const p of ['p2', 'p4']) {
      expect(rows.get(p)?.wins, p).toBe(0)
      expect(rows.get(p)?.losses, p).toBe(1)
      expect([rows.get(p)?.pointsFor, rows.get(p)?.pointsAgainst], p).toEqual([5, 7])
    }
  })

  it('the loaded session plays on: the next game takes 11–4, and a new 9–7 is still refused', () => {
    const s = deserialize(JSON.stringify(v3WithLowScore()))!
    expectCode(() => recordScore(s, 'g2', 9, 7), 'low-score')
    const next = fillCourts(recordScore(s, 'g2', 11, 4))
    const g2 = next.games.find((g) => g.id === 'g2')!
    expect([g2.status, g2.scoreA, g2.scoreB]).toEqual(['scored', 11, 4])
    expect(playing(next)).toHaveLength(1)
  })

  it('a loaded 7–5 game survives a save and load again unchanged', () => {
    const s = deserialize(JSON.stringify(v3WithLowScore()))!
    const again = deserialize(serialize(s))
    expect(again).toEqual(s)
    expect(again!.games.find((g) => g.id === 'g1')).toMatchObject({ scoreA: 7, scoreB: 5 })
  })

  it('a save edited to a 1–0 game (the typo T9.2 stops) still loads, since the rule is for new results only', () => {
    const d = v3WithLowScore()
    const games = d.session.games as Record<string, unknown>[]
    games[0].scoreA = 1
    games[0].scoreB = 0
    const s = deserialize(JSON.stringify(d))
    expect(s).not.toBeNull()
    expect(s!.games[0]).toMatchObject({ status: 'scored', scoreA: 1, scoreB: 0 })
    // Players' names resolve as before.
    expect(id(s!, 'Ana')).toBe('p1')
  })
})
