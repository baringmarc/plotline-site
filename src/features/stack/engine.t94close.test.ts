// T9.4 Add or remove a court during a session: a busy last court closes after its game (TASKS.md Milestone 9;
// SPEC §4 "Courts during a session"; SPEC §6 row of 2026-12-08). Do (the user's call, 2026-12-08, after the phone
// check): "− Court on a free last court removes it at once; on a busy last court it marks the court **closing**: the
// court shows "Closing after this game" with a **Keep court** button to undo, the game is finished as usual, and when
// its result is in (or it's skipped, or cancelled) the court goes instead of refilling. In Winners stay all four
// leave a closing court, losers first (as at the win cap)." Acceptance (user, 2026-12-08): "tests cover − Court on a
// busy last court marking it closing, Keep court undoing it, the court going when its game is scored, won, skipped or
// cancelled (nobody starts on it), Winners stay sending all four off a closing court, and saves keeping a closing
// court".
//
// Plan names, changed by the user on 2026-12-24 (T10.8 Acceptance; SPEC §6 row of 2026-12-24: any court can close, and
// Add a court no longer clears a mark): `Session.closing?: number[]`, the courts that close after their game.
// `closeCourt(session, court)`: 'bad-courts' for the only court; free → it goes; busy → marked (unchanged if already
// closing). `keepCourt(session, court)` clears its mark (unchanged if not closing). `addCourt(session)` leaves the marks.
// When the closing court's game ends (`recordScore`, `recordWinner`, `skipGame`, or `removePlayer` cancelling it) the
// court goes in that same action; the players go to the line as their format says, except Winners stay, where all four
// go to the back, losers first. In saves `closing` is a list from version 6 (`true` before, tested in
// engine.t108close.test.ts), and it's refused in v1–v3 saves. Here the last court closes; the others are in
// engine.t108close.test.ts.
import { describe, expect, it } from 'vitest'
import {
  StackError,
  addCourt,
  closeCourt,
  createSession,
  deserialize,
  fillCourts,
  keepCourt,
  openCourts,
  recordScore,
  recordWinner,
  removePlayer,
  serialize,
  skipGame,
} from './engine'
import type { Format, Game, Play, Session } from './types'

// ---------- helpers ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kim', 'Lu']

const names = (s: Session, list: readonly string[]) => list.map((pid) => s.players.find((p) => p.id === pid)!.name)
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const statusOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.status

const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
const on = (s: Session, court: number): Game | undefined => playing(s).find((g) => g.court === court)
const onCourt = (s: Session, court: number): Game => {
  const g = on(s, court)
  if (!g) throw new Error(`nothing on court ${court}`)
  return g
}

function start(format: Format, courts: number, count: number, play: Play = 'doubles', scoring?: 'winner'): Session {
  return fillCourts(createSession({ format, courts, play, scoring, names: NAMES.slice(0, count) }))
}

/** Two courts, ten players, Fair rotation: Ana & Cy v Ben & Dee on 1, Eli & Gus v Fay & Hal on 2, Ida and Jo wait. */
const twoBusy = (format: Format = 'fair', scoring?: 'winner') => start(format, 2, 10, 'doubles', scoring)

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

const copy = (s: Session) => JSON.parse(JSON.stringify(s)) as Session

// ---------- closeCourt on the last court ----------

describe('closeCourt on a free last court removes it at once (T9.4, 2026-12-08)', () => {
  it('Fair rotation, six players on two courts: court 2 is free, so courts goes to 1 with no closing mark', () => {
    const s = deepFreeze(start('fair', 2, 6))
    expect(on(s, 2)).toBeUndefined()
    const next = closeCourt(s, 2)
    expect(next.courts).toBe(1)
    expect(next.closing).toBeUndefined()
    expect(next.games).toEqual(s.games)
    expect(next.line).toEqual(s.line)
    expect(next).toEqual({ ...s, courts: 1 })
  })

  it('a court whose game has ended (and that did not refill) goes at once', () => {
    let s = start('fair', 2, 8)
    const g2 = onCourt(s, 2)
    s = recordScore(s, g2.id, 11, 7)
    expect(on(s, 2)).toBeUndefined()
    const next = closeCourt(s, 2)
    expect(next.courts).toBe(1)
    expect(next.closing).toBeUndefined()
    expect(next.games.find((g) => g.id === g2.id)).toMatchObject({ court: 2, status: 'scored' })
  })

  it("at 1 court it is refused with 'bad-courts', and the session is unchanged", () => {
    const free = deepFreeze(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 2) }))
    expectCode(() => closeCourt(free, 1), 'bad-courts')
    // Also when that one court is busy: there is no court to close.
    const busy = deepFreeze(start('fair', 1, 4))
    expect(on(busy, 1)).toBeDefined()
    expectCode(() => closeCourt(busy, 1), 'bad-courts')
    expect(busy.closing).toBeUndefined()
  })
})

describe('closeCourt on a busy last court marks it closing (T9.4, 2026-12-08)', () => {
  it('the game on court 2 plays on: courts stays 2, closing is [2], the games and the line are unchanged', () => {
    const s = deepFreeze(twoBusy())
    const next = closeCourt(s, 2)
    expect(next.closing).toEqual([2])
    expect(next.courts).toBe(2)
    expect(next.games).toEqual(s.games)
    expect(next.line).toEqual(s.line)
    expect(next.players).toEqual(s.players)
    expect(onCourt(next, 2)).toEqual(onCourt(s, 2))
  })

  it('does not change its input', () => {
    const s = deepFreeze(twoBusy())
    const before = copy(s)
    closeCourt(s, 2)
    expect(s).toEqual(before)
  })

  it('already closing: unchanged', () => {
    const closing = deepFreeze(closeCourt(twoBusy(), 2))
    expect(closeCourt(closing, 2)).toEqual(closing)
  })

  it('of three busy courts it marks the one asked for: court 3, and courts 1 and 2 are untouched', () => {
    const s = start('fair', 3, 12)
    expect(on(s, 3)).toBeDefined()
    const next = closeCourt(s, 3)
    expect(next.closing).toEqual([3])
    expect(next.courts).toBe(3)
    expect(next.games).toEqual(s.games)
  })

  it('filling the courts while closing changes nothing (the game is still on court 2)', () => {
    const closing = closeCourt(twoBusy(), 2)
    expect(fillCourts(closing)).toEqual(closing)
  })
})

// ---------- keepCourt ----------

describe('keepCourt undoes the closing mark (T9.4, 2026-12-08)', () => {
  it('clears closing; the court, its game and the line are as before', () => {
    const s = twoBusy()
    const closing = deepFreeze(closeCourt(s, 2))
    const kept = keepCourt(closing, 2)
    expect(kept.closing).toBeUndefined()
    expect(kept.courts).toBe(2)
    expect(kept).toEqual(s)
    // Its input is untouched.
    expect(closing.closing).toEqual([2])
  })

  it('not closing: unchanged', () => {
    const s = deepFreeze(twoBusy())
    expect(keepCourt(s, 2)).toEqual(s)
  })

  it('after Keep court, the court refills as usual when its game ends', () => {
    let s = keepCourt(closeCourt(twoBusy(), 2), 2)
    s = fillCourts(recordScore(s, onCourt(s, 2).id, 11, 5))
    expect(s.courts).toBe(2)
    const g = onCourt(s, 2)
    // Line was Ida, Jo, then court 2's four in the order they came on: Eli, Fay, Gus, Hal.
    expect(names(s, [...g.teamA, ...g.teamB]).sort()).toEqual(['Eli', 'Fay', 'Ida', 'Jo'])
  })
})

// ---------- addCourt and the closing mark ----------

describe('Add a court and a closing court (T9.4, 2026-12-08; the mark stays since T10.8, user 2026-12-24)', () => {
  it('Add a court leaves the closing mark alone and adds court 3; court 2 keeps its game', () => {
    const closing = closeCourt(twoBusy(), 2)
    const next = addCourt(closing)
    expect(next.courts).toBe(3)
    expect(next.closing).toEqual([2])
    expect(openCourts(next)).toEqual([1, 2, 3])
    expect(onCourt(next, 2)).toEqual(onCourt(closing, 2))
  })

  it('closing it again doesn’t drop it while its game is on: unchanged', () => {
    const closing = deepFreeze(closeCourt(twoBusy(), 2))
    const again = closeCourt(closing, 2)
    expect(again).toEqual(closing)
    expect(again.closing).toEqual([2])
    expect(again.courts).toBe(2)
  })

  it("still refuses past 12, a closing court counted as open: 'bad-courts'", () => {
    // 48 players fill all 12 courts, so court 12 is busy.
    const many = Array.from({ length: 48 }, (_, i) => `P${i + 1}`)
    const closing = deepFreeze(closeCourt(fillCourts(createSession({ format: 'fair', courts: 12, names: many })), 12))
    expect(closing.closing).toEqual([12])
    expect(closing.courts).toBe(12)
    expectCode(() => addCourt(closing), 'bad-courts')
  })
})

// ---------- the closing court's game ends ----------

describe('the closing court goes when its game ends, and nobody starts on it (T9.4, 2026-12-08)', () => {
  it('scored (Points): courts goes to 1 in that same action, closing cleared; the four go to the back in the order they came on', () => {
    const closing = closeCourt(twoBusy(), 2)
    const g2 = onCourt(closing, 2)
    const next = recordScore(closing, g2.id, 11, 5)
    expect(next.courts).toBe(1)
    expect(next.closing).toBeUndefined()
    expect(next.games.find((g) => g.id === g2.id)).toMatchObject({ court: 2, status: 'scored', scoreA: 11, scoreB: 5 })
    expect(names(next, next.line)).toEqual(['Ida', 'Jo', 'Eli', 'Fay', 'Gus', 'Hal'])
    // Filling the courts puts nobody on court 2; court 1's game is untouched.
    const filled = fillCourts(next)
    expect(on(filled, 2)).toBeUndefined()
    expect(playing(filled).map((g) => g.court)).toEqual([1])
    expect(onCourt(filled, 1)).toEqual(onCourt(closing, 1))
    expect(filled.line).toEqual(next.line)
    for (const n of ['Eli', 'Fay', 'Gus', 'Hal']) expect(statusOf(filled, n)).toBe('waiting')
  })

  it('won (Winner only): courts goes to 1, closing cleared, nobody starts on court 2', () => {
    const closing = closeCourt(twoBusy('fair', 'winner'), 2)
    const g2 = onCourt(closing, 2)
    const next = recordWinner(closing, g2.id, 'B')
    expect(next.courts).toBe(1)
    expect(next.closing).toBeUndefined()
    expect(next.games.find((g) => g.id === g2.id)).toMatchObject({ court: 2, status: 'scored', winner: 'B' })
    expect(names(next, next.line)).toEqual(['Ida', 'Jo', 'Eli', 'Fay', 'Gus', 'Hal'])
    expect(on(fillCourts(next), 2)).toBeUndefined()
  })

  it('skipped: courts goes to 1, closing cleared, the four go to the back in the order they came on', () => {
    const closing = closeCourt(twoBusy(), 2)
    const g2 = onCourt(closing, 2)
    const next = skipGame(closing, g2.id)
    expect(next.courts).toBe(1)
    expect(next.closing).toBeUndefined()
    expect(next.games.find((g) => g.id === g2.id)).toMatchObject({ court: 2, status: 'skipped' })
    expect(names(next, next.line)).toEqual(['Ida', 'Jo', 'Eli', 'Fay', 'Gus', 'Hal'])
    expect(on(fillCourts(next), 2)).toBeUndefined()
  })

  it('cancelled (a player on it removed): courts goes to 1, closing cleared, the other three go to the front of the line', () => {
    const closing = closeCourt(twoBusy(), 2)
    const g2 = onCourt(closing, 2)
    const next = removePlayer(closing, idOf(closing, 'Eli'))
    expect(next.courts).toBe(1)
    expect(next.closing).toBeUndefined()
    expect(next.games.find((g) => g.id === g2.id)).toMatchObject({ court: 2, status: 'cancelled' })
    expect(statusOf(next, 'Eli')).toBe('removed')
    expect(names(next, next.line)).toEqual(['Fay', 'Gus', 'Hal', 'Ida', 'Jo'])
    expect(on(fillCourts(next), 2)).toBeUndefined()
  })

  it('a game ending on another court does not close it: court 2 stays closing, court 1 refills', () => {
    const closing = closeCourt(twoBusy(), 2)
    const next = fillCourts(recordScore(closing, onCourt(closing, 1).id, 11, 3))
    expect(next.courts).toBe(2)
    expect(next.closing).toEqual([2])
    expect(onCourt(next, 2)).toEqual(onCourt(closing, 2))
    expect(on(next, 1)).toBeDefined()
  })

  it('removing a waiting player does not close it', () => {
    const closing = closeCourt(twoBusy(), 2)
    const next = removePlayer(closing, idOf(closing, 'Ida'))
    expect(next.courts).toBe(2)
    expect(next.closing).toEqual([2])
  })

  it('three courts with court 3 closing: court 2 refilling leaves it closing; court 3’s game ending takes courts to 2', () => {
    let s = closeCourt(start('fair', 3, 12), 3)
    s = fillCourts(recordScore(s, onCourt(s, 2).id, 11, 9))
    expect(s.courts).toBe(3)
    expect(s.closing).toEqual([3])
    expect(on(s, 2)).toBeDefined()
    s = fillCourts(skipGame(s, onCourt(s, 3).id))
    expect(s.courts).toBe(2)
    expect(s.closing).toBeUndefined()
    expect(on(s, 3)).toBeUndefined()
    expect(playing(s).map((g) => g.court).sort()).toEqual([1, 2])
  })

  it('singles: the closing court goes when its game is scored', () => {
    const s = start('fair', 2, 6, 'singles')
    const closing = closeCourt(s, 2)
    expect(closing.closing).toEqual([2])
    const next = fillCourts(recordScore(closing, onCourt(closing, 2).id, 11, 4))
    expect(next.courts).toBe(1)
    expect(next.closing).toBeUndefined()
    expect(on(next, 2)).toBeUndefined()
  })

  it.each([['fair'], ['skill-groups'], ['winners-losers'], ['round-robin'], ['winners-split']] as const)(
    '%s: the closing court goes when its game is scored, and filling the courts starts nothing on it',
    (format) => {
      const closing = closeCourt(twoBusy(format), 2)
      expect(closing.closing).toEqual([2])
      const g2 = onCourt(closing, 2)
      const next = fillCourts(recordScore(closing, g2.id, 11, 6))
      expect(next.courts).toBe(1)
      expect(next.closing).toBeUndefined()
      expect(on(next, 2)).toBeUndefined()
      expect(playing(next).map((g) => g.court)).toEqual([1])
      for (const pid of [...g2.teamA, ...g2.teamB]) expect(next.line).toContain(pid)
    },
  )
})

describe('a closing court in Americano and Mexicano (T9.4, 2026-12-08; T10.6c)', () => {
  it.each([['americano'], ['mexicano']] as const)(
    '%s: the closing court goes when its game ends, and its players go on when court 1 ends',
    (format) => {
      const closing = closeCourt(start(format, 2, 8), 2)
      expect(closing.closing).toEqual([2])
      const off = onCourt(closing, 2)
      let s = fillCourts(recordScore(closing, off.id, 11, 5))
      expect(s.courts).toBe(1)
      expect(s.closing).toBeUndefined()
      // Court 1's game is still on and court 2 is gone: nothing new starts.
      expect(playing(s)).toEqual([onCourt(closing, 1)])
      expect(s.line).toHaveLength(4)
      s = fillCourts(recordScore(s, onCourt(s, 1).id, 11, 2))
      expect(playing(s).map((g) => g.court)).toEqual([1])
      const next = onCourt(s, 1)
      expect(names(s, [...next.teamA, ...next.teamB]).sort()).toEqual(names(s, [...off.teamA, ...off.teamB]).sort())
      expect(s.line).toHaveLength(4)
    },
  )

  it.each([['americano'], ['mexicano']] as const)('%s: court 1 refills at once while court 2 is closing (T10.6c)', (format) => {
    const closing = closeCourt(start(format, 2, 12), 2)
    const s = fillCourts(recordScore(closing, onCourt(closing, 1).id, 11, 5))
    expect(names(s, [...onCourt(s, 1).teamA, ...onCourt(s, 1).teamB]).sort()).toEqual(['Ida', 'Jo', 'Kim', 'Lu'])
    expect(s.closing).toEqual([2])
    expect(onCourt(s, 2)).toEqual(onCourt(closing, 2))
  })
})

// ---------- Winners stay ----------

describe('Winners stay sends all four off a closing court, losers first (T9.4, 2026-12-08)', () => {
  it('team A wins on the closing court 2: the line gets the losers then the winners, each in the order they came on', () => {
    const s = twoBusy('winners-split')
    // Without the closing mark, the winners would stay and split with Ida and Jo.
    const usual = fillCourts(recordScore(s, onCourt(s, 2).id, 11, 5))
    const kept = onCourt(usual, 2)
    expect(names(usual, [...kept.teamA, ...kept.teamB]).sort()).toEqual(['Eli', 'Gus', 'Ida', 'Jo'])

    const closing = closeCourt(s, 2)
    const next = recordScore(closing, onCourt(closing, 2).id, 11, 5)
    expect(next.courts).toBe(1)
    expect(next.closing).toBeUndefined()
    // Eli & Gus beat Fay & Hal: losers Fay, Hal, then winners Eli, Gus.
    expect(names(next, next.line)).toEqual(['Ida', 'Jo', 'Fay', 'Hal', 'Eli', 'Gus'])
    for (const n of ['Eli', 'Fay', 'Gus', 'Hal']) expect(statusOf(next, n)).toBe('waiting')
    const filled = fillCourts(next)
    expect(on(filled, 2)).toBeUndefined()
    expect(filled.line).toEqual(next.line)
  })

  it('team B wins (Winner only): losers Eli, Gus, then winners Fay, Hal', () => {
    const closing = closeCourt(twoBusy('winners-split', 'winner'), 2)
    const next = recordWinner(closing, onCourt(closing, 2).id, 'B')
    expect(next.courts).toBe(1)
    expect(names(next, next.line)).toEqual(['Ida', 'Jo', 'Eli', 'Gus', 'Fay', 'Hal'])
    expect(on(fillCourts(next), 2)).toBeUndefined()
  })

  it('a skipped game on a closing court: all four go to the back in the order they came on', () => {
    const closing = closeCourt(twoBusy('winners-split'), 2)
    const next = skipGame(closing, onCourt(closing, 2).id)
    expect(next.courts).toBe(1)
    expect(names(next, next.line)).toEqual(['Ida', 'Jo', 'Eli', 'Fay', 'Gus', 'Hal'])
  })
})

// ---------- saves ----------

type SaveData = { version: number; session: Record<string, unknown> }
const saveOf = (s: Session): SaveData => JSON.parse(serialize(s)) as SaveData
const load = (d: SaveData) => deserialize(JSON.stringify(d))

describe('saves keep a closing court (T9.4, 2026-12-08)', () => {
  it('a closing session round-trips through serialize and deserialize, closing kept', () => {
    const closing = closeCourt(twoBusy(), 2)
    const d = saveOf(closing)
    expect(d.session.closing).toEqual([2])
    const back = deserialize(serialize(closing))
    expect(back).not.toBeNull()
    expect(back!.closing).toEqual([2])
    expect(back).toEqual(closing)
  })

  it('a Winner only closing session round-trips too', () => {
    const closing = closeCourt(twoBusy('fair', 'winner'), 2)
    expect(deserialize(serialize(closing))).toEqual(closing)
  })

  it('the save version is the current one (6 since T10.2)', () => {
    expect(saveOf(closeCourt(twoBusy(), 2)).version).toBe(6)
  })

  it('a session that is not closing saves with no closing field', () => {
    expect('closing' in saveOf(twoBusy()).session).toBe(false)
    expect('closing' in saveOf(keepCourt(closeCourt(twoBusy(), 2), 2)).session).toBe(false)
  })

  it('closing with one court does not load', () => {
    const d = saveOf(start('fair', 1, 4))
    expect(load(d)).not.toBeNull()
    d.session.closing = [1]
    expect(load(d)).toBeNull()
    d.session.closing = true
    expect(load(d)).toBeNull()
  })

  it('closing with the last court free does not load (even with a game on court 1)', () => {
    const d = saveOf(start('fair', 2, 6))
    expect(load(d)).not.toBeNull()
    d.session.closing = [2]
    expect(load(d)).toBeNull()
    d.session.closing = true
    expect(load(d)).toBeNull()
  })

  it('closing when the last court’s game has ended does not load', () => {
    let s = start('fair', 2, 8)
    s = recordScore(s, onCourt(s, 2).id, 11, 4)
    const d = saveOf(s)
    expect(load(d)).not.toBeNull()
    d.session.closing = [2]
    expect(load(d)).toBeNull()
    d.session.closing = true
    expect(load(d)).toBeNull()
  })

  it.each([[false], ['true'], [2], [null], [{}], [['2']], [[2.5]], [[[2]]], [[true]]])('closing: %j does not load', (value) => {
    const d = saveOf(closeCourt(twoBusy(), 2))
    expect(load(d)).not.toBeNull()
    d.session.closing = value
    expect(load(d)).toBeNull()
  })

  it('a version 3 save with closing does not load (without it, it does)', () => {
    const d = saveOf(closeCourt(twoBusy(), 2))
    d.version = 3
    expect(load(d)).toBeNull()
    d.session.closing = true
    expect(load(d)).toBeNull()
    delete d.session.closing
    expect(load(d)).not.toBeNull()
  })

  it('a version 2 save with closing does not load (without it, it does)', () => {
    const d = saveOf(closeCourt(twoBusy(), 2))
    d.version = 2
    d.session.teams = 'open'
    expect(load(d)).toBeNull()
    d.session.closing = true
    expect(load(d)).toBeNull()
    delete d.session.closing
    expect(load(d)).not.toBeNull()
  })

  it('a version 1 save with closing does not load (without it, it does)', () => {
    const d = saveOf(closeCourt(twoBusy(), 2))
    d.version = 1
    delete d.session.title
    delete d.session.play
    expect(load(d)).toBeNull()
    d.session.closing = true
    expect(load(d)).toBeNull()
    delete d.session.closing
    expect(load(d)).not.toBeNull()
  })
})
