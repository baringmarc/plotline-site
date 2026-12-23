// T9.4 Add or remove a court during a session: the engine (TASKS.md Milestone 9; SPEC §4 "Paddle Stack rules";
// SPEC §6 rows of 2026-12-07). Do (the user's calls): "engine `setCourts(session, n)` within 1–12 (`bad-courts`
// outside) … − Court removes only the highest-numbered court and only while no game is on it (refused with its own
// code otherwise …). A new court fills at once … (`fillCourts` after the action) … Round Robin keeps its schedule and
// simply has one more court to fill." Acceptance: "tests cover adding a court …, removing a free last court, refusing a
// busy one and refusing past 1 and 12". Since T10.6c (user, 2026-12-23) a new court fills at once in Americano and
// Mexicano too, instead of from the next round.
//
// Changed by the user on 2026-12-24 (T10.8 Acceptance; SPEC §6 row of 2026-12-24): any court can be closed. `setCourts`
// and its `court-busy` code are gone; `addCourt(session)` opens a court and `closeCourt(session, court)` closes one (a
// busy one after its game). Neither fills courts (the board runs `fillCourts` after every action). `StackError` code
// `'bad-courts'` past 12 open, for the last court that would stay, and for a court that isn't open. Closing courts
// other than the last is in engine.t108close.test.ts. Saves (`deserialize`): a finished, skipped (or cancelled) game may sit on a court above `courts`
// (that court was removed later), up to `MAX_COURTS`; a playing game must still be on a court within `courts`. No
// save version change.
//
// Team order: a team is compared as a set of players; which team is A is checked where SPEC names it (Fair rotation:
// four solos play 1 & 3 against 2 & 4, team A holding the side first in line).
import { describe, expect, it } from 'vitest'
import * as engine from './engine'
import {
  MAX_COURTS,
  MIN_COURTS,
  StackError,
  addCourt,
  closeCourt,
  createSession,
  deserialize,
  fillCourts,
  openCourts,
  recordScore,
  removePlayer,
  serialize,
  skipGame,
  standings,
} from './engine'
import type { Format, Game, Play, Session } from './types'

// ---------- helpers ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']

const names = (s: Session, list: readonly string[]) => list.map((pid) => s.players.find((p) => p.id === pid)!.name)
const team = (s: Session, t: readonly string[]) => [...names(s, t)].sort()

const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
const on = (s: Session, court: number): Game | undefined => playing(s).find((g) => g.court === court)
const onCourt = (s: Session, court: number): Game => {
  const g = on(s, court)
  if (!g) throw new Error(`nothing on court ${court}`)
  return g
}

function start(format: Format, courts: number, count: number, play: Play = 'doubles'): Session {
  return fillCourts(createSession({ format, courts, play, names: NAMES.slice(0, count) }))
}

function expectCode(fn: () => unknown, code: string) {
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

const snapshotOf = (s: Session) => JSON.parse(JSON.stringify(s)) as Session

// ---------- addCourt itself ----------

describe('addCourt opens a court and does nothing else (T9.4; `addCourt` since T10.8)', () => {
  it('replaces `setCourts` and `closeLastCourt` (T10.8)', () => {
    expect(engine).toHaveProperty('addCourt')
    expect(engine).toHaveProperty('closeCourt')
    expect(engine).not.toHaveProperty('setCourts')
    expect(engine).not.toHaveProperty('closeLastCourt')
  })

  it('the court limits are still 1 and 12', () => {
    expect(MIN_COURTS).toBe(1)
    expect(MAX_COURTS).toBe(12)
  })

  it('returns the session with one court more, the games and the line as they were, without filling the new court', () => {
    const s = deepFreeze(start('fair', 1, 8))
    const next = addCourt(s)
    expect(next.courts).toBe(2)
    expect(openCourts(next)).toEqual([1, 2])
    expect(next.games).toEqual(s.games)
    expect(next.line).toEqual(s.line)
    expect(next.players).toEqual(s.players)
    expect(on(next, 2)).toBeUndefined()
  })

  it('does not change its input', () => {
    const s = deepFreeze(start('fair', 2, 6))
    const before = snapshotOf(s)
    addCourt(s)
    expect(s).toEqual(before)
  })
})

// ---------- adding a court ----------

describe('adding a court in a continuous format fills it at once from the front of the line (T9.4)', () => {
  it('Fair rotation doubles: the four at the front of the line go on the new court 2, 1 & 3 against 2 & 4', () => {
    const s = start('fair', 1, 8)
    expect(names(s, s.line)).toEqual(['Eli', 'Fay', 'Gus', 'Hal'])
    const next = fillCourts(addCourt(s))
    const g = onCourt(next, 2)
    expect(team(next, g.teamA)).toEqual(['Eli', 'Gus'])
    expect(team(next, g.teamB)).toEqual(['Fay', 'Hal'])
    expect(next.line).toEqual([])
    // Court 1's game is untouched.
    expect(onCourt(next, 1)).toEqual(onCourt(s, 1))
  })

  it('Fair rotation: the board after adding a court is the one it would have been with two courts from the start', () => {
    const added = fillCourts(addCourt(start('fair', 1, 8)))
    expect(added.games).toEqual(start('fair', 2, 8).games)
    expect(added.line).toEqual(start('fair', 2, 8).line)
  })

  it('Fair rotation singles: the two at the front of the line go on the new court', () => {
    const s = start('fair', 1, 4, 'singles')
    expect(names(s, s.line)).toEqual(['Cy', 'Dee'])
    const next = fillCourts(addCourt(s))
    const g = onCourt(next, 2)
    expect([...names(next, g.teamA), ...names(next, g.teamB)]).toEqual(['Cy', 'Dee'])
  })

  it('with too few waiting, the new court is added but stays free', () => {
    const s = start('fair', 1, 6)
    const next = fillCourts(addCourt(s))
    expect(next.courts).toBe(2)
    expect(on(next, 2)).toBeUndefined()
    expect(names(next, next.line)).toEqual(['Eli', 'Fay'])
  })

  it('Round Robin keeps its schedule: the new court takes the next scheduled pairing, as two courts from the start would', () => {
    for (const play of ['singles', 'doubles'] as Play[]) {
      const count = play === 'singles' ? 4 : 8
      const s = start('round-robin', 1, count, play)
      const next = fillCourts(addCourt(s))
      expect(on(next, 2), play).toBeDefined()
      expect(onCourt(next, 1), play).toEqual(onCourt(s, 1))
      expect(next.games, play).toEqual(start('round-robin', 2, count, play).games)
    }
  })
})

describe('adding a court in Americano and Mexicano fills it at once (T10.6c; from the next round before)', () => {
  for (const format of ['americano', 'mexicano'] as Format[]) {
    it(`${format}: those waiting go on the new court while court 1 plays, and both courts go on refilling`, () => {
      const s = start(format, 1, 8)
      expect(playing(s)).toHaveLength(1)
      const waiting = team(s, s.line)
      let next = fillCourts(addCourt(s))
      expect(next.courts).toBe(2)
      const added = onCourt(next, 2)
      expect(team(next, [...added.teamA, ...added.teamB])).toEqual(waiting)
      expect(onCourt(next, 1)).toEqual(onCourt(s, 1))
      expect(playing(next)).toHaveLength(2)
      expect(next.line).toEqual([])

      next = fillCourts(recordScore(next, onCourt(next, 1).id, 11, 5))
      expect(on(next, 1)).toBeDefined()
      expect(onCourt(next, 2)).toEqual(added)
      expect(next.line).toEqual([])
      const players = playing(next).flatMap((g) => [...g.teamA, ...g.teamB])
      expect(new Set(players).size).toBe(8)
    })
  }
})

// ---------- removing a court ----------

describe('removing a free last court (T9.4)', () => {
  it('Fair rotation: court 3 is free, so it goes; the games on courts 1 and 2 and the line are unchanged', () => {
    const s = deepFreeze(start('fair', 3, 10))
    expect(on(s, 3)).toBeUndefined()
    const next = closeCourt(s, 3)
    expect(next.courts).toBe(2)
    expect(openCourts(next)).toEqual([1, 2])
    expect(next.games).toEqual(s.games)
    expect(next.line).toEqual(s.line)
    // Filling afterwards puts nothing on the removed court.
    const filled = fillCourts(next)
    expect(filled.games).toEqual(s.games)
  })

  it('a court whose game has just ended can go; its finished game keeps its court number and still counts', () => {
    let s = start('fair', 2, 8)
    const last = onCourt(s, 2)
    s = recordScore(s, last.id, 11, 6)
    const before = standings(s)
    const next = closeCourt(s, 2)
    expect(next.courts).toBe(1)
    const kept = next.games.find((g) => g.id === last.id)!
    expect(kept).toMatchObject({ court: 2, status: 'scored', scoreA: 11, scoreB: 6 })
    expect(standings(next)).toEqual(before)
    // The four from court 2 wait for court 1; nothing goes back on court 2.
    const filled = fillCourts(next)
    expect(playing(filled).map((g) => g.court)).toEqual([1])
    expect(filled.line).toHaveLength(4)
  })

  it('a court whose game was skipped can go', () => {
    let s = start('fair', 2, 8)
    s = skipGame(s, onCourt(s, 2).id)
    expect(closeCourt(s, 2).courts).toBe(1)
  })

  it('in Americano, a court with too few waiting to fill it can go while the other plays', () => {
    const s = start('americano', 2, 6)
    expect(on(s, 2)).toBeUndefined()
    const next = closeCourt(s, 2)
    expect(next.courts).toBe(1)
    expect(next.games).toEqual(s.games)
  })
})

describe('a busy court is never dropped with its game on (T9.4; it closes after the game, for any court since T10.8)', () => {
  it('a game playing on the last court: the court stays with its game, and the session passed in is unchanged', () => {
    const s = deepFreeze(start('fair', 2, 8))
    const before = snapshotOf(s)
    expect(on(s, 2)).toBeDefined()
    const next = closeCourt(s, 2)
    expect(next.courts).toBe(2)
    expect(openCourts(next)).toEqual([1, 2])
    expect(next.games).toEqual(s.games)
    expect(next.closing).toEqual([2])
    expect(s).toEqual(before)
  })

  it('a game playing on a court that isn’t the last: it stays too, and the free last court is left alone', () => {
    // Three courts, eight players: courts 1 and 2 busy, court 3 free.
    const s = deepFreeze(start('fair', 3, 8))
    expect(on(s, 2)).toBeDefined()
    expect(on(s, 3)).toBeUndefined()
    const next = closeCourt(s, 2)
    expect(openCourts(next)).toEqual([1, 2, 3])
    expect(next.games).toEqual(s.games)
    expect(next.closing).toEqual([2])
  })

  it('in Mexicano too, a court with a game still on stays', () => {
    const s = deepFreeze(start('mexicano', 2, 8))
    expect(on(s, 2)).toBeDefined()
    const next = closeCourt(s, 2)
    expect(openCourts(next)).toEqual([1, 2])
    expect(next.games).toEqual(s.games)
    expect(next.closing).toEqual([2])
  })
})

describe("refusing past 1 and 12: 'bad-courts' (T9.4)", () => {
  it('removing the only court is refused', () => {
    const s = deepFreeze(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 2) }))
    expectCode(() => closeCourt(s, 1), 'bad-courts')
    expect(s.courts).toBe(1)
  })

  it('adding a 13th court is refused', () => {
    const s = deepFreeze(start('fair', 12, 10))
    expectCode(() => addCourt(s), 'bad-courts')
    expect(s.courts).toBe(12)
  })

  it('11 → 12 is allowed, 2 → 1 is allowed', () => {
    expect(addCourt(start('fair', 11, 4)).courts).toBe(12)
    expect(closeCourt(createSession({ format: 'fair', courts: 2, names: NAMES.slice(0, 2) }), 2).courts).toBe(1)
  })

  it.each([[-1], [0], [1.5], [3], [Number.NaN], [Number.POSITIVE_INFINITY], [100]])('refuses to close %s, which isn’t an open court', (n) => {
    const s = deepFreeze(start('fair', 2, 4))
    expectCode(() => closeCourt(s, n), 'bad-courts')
  })
})

// ---------- saving ----------

describe('saves with a removed court (T9.4)', () => {
  function removedAfter(end: 'scored' | 'skipped' | 'cancelled'): Session {
    let s = start('fair', 2, 8)
    const g = onCourt(s, 2)
    if (end === 'scored') s = recordScore(s, g.id, 11, 4)
    else if (end === 'skipped') s = skipGame(s, g.id)
    else s = removePlayer(s, g.teamA[0])
    return fillCourts(closeCourt(s, 2))
  }

  it.each([['scored'], ['skipped'], ['cancelled']] as const)(
    'a %s game on a court above courts round-trips through serialize and deserialize',
    (end) => {
      const s = removedAfter(end)
      expect(s.courts).toBe(1)
      expect(s.games.some((g) => g.court === 2 && g.status === end)).toBe(true)
      const back = deserialize(serialize(s))
      expect(back).not.toBeNull()
      expect(back).toEqual(s)
    },
  )

  it('the save version does not change for T9.4 (6 since T10.2)', () => {
    expect(JSON.parse(serialize(removedAfter('scored'))).version).toBe(6)
  })

  it('a playing game on a court above courts still does not load', () => {
    const s = start('fair', 2, 8)
    const data = JSON.parse(serialize(s))
    data.session.courts = 1
    expect(deserialize(JSON.stringify(data))).toBeNull()
  })

  it('a finished game on a court above 12 still does not load', () => {
    const s = removedAfter('scored')
    const data = JSON.parse(serialize(s))
    const g = (data.session.games as Game[]).find((x) => x.court === 2)!
    g.court = MAX_COURTS + 1
    expect(deserialize(JSON.stringify(data))).toBeNull()
    g.court = MAX_COURTS
    expect(deserialize(JSON.stringify(data))).not.toBeNull()
  })

})
