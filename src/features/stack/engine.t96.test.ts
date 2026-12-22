// T9.6 Fixed matches: the engine (TASKS.md Milestone 9; SPEC §6 rows of 2026-12-07 (Milestone 9, and "T9.6: fixed
// matches only in Fair rotation, Skill groups and Winners vs Losers (confirmed)")).
// Do (the user's calls): "the organizer picks the players of a match (4 in doubles, 2 in singles) and their teams, from
// players waiting (a locked pair counts as one team). The match waits at the place in line of its furthest-back player
// and goes on the first free court once that turn comes (nobody jumps the line, as with pair locks); several fixed
// matches can wait at once … A member's time out or removal cancels the match (everyone keeps their place). Offered in
// Fair rotation, Skill groups and Winners vs Losers; Round Robin, Americano, Mexicano and Winners stay don't offer it …
// Saves go to version 5 (older saves load with no fixed matches)."
// Acceptance: "tests cover where a match waits and when it goes on (players ahead of it play first), teams kept as
// picked, a pair inside a match, two matches waiting, cancel by hand, by a time out and by a removal, refused in the
// other four formats and for players on court, version 4 → 5 loading and version 5 round trips, many-games sweeps in
// each offered format with a match waiting (nobody waits forever)".
//
// Plan names: `FixedMatch { teamA: Team; teamB: Team }`; `Session.matches?: FixedMatch[]` (absent when there are none);
// `matchesOffered(format)`; `matchCandidates(session): string[][]` (waiting sides not already in a fixed match, in line
// order); `addMatch(session, teamA, teamB)`; `cancelMatch(session, playerId)` (any member's id); codes `bad-match`
// (wrong team size, a player twice, a locked pair split or teamed with someone else) and `in-match` (a player already in
// a fixed match: `addMatch`, `lockPair`, a `replacePlayer` pick); reused `bad-combo`, `on-court`, `not-waiting`,
// `not-found`. Members stand together at the spot of the furthest-back member; `fillCourts` starts the match with its
// teams as picked; `timeOut` / `removePlayer` of a member cancels it; `serialize` writes version 5; `deserialize` reads
// version 4 with no matches.
//
// Not fixed by the plan, so not asserted: the order of the members inside their block in the line, and the order of a
// locked pair's partners inside a team (compared as sets). Also left open (SPEC doesn't settle it): a match with fewer
// than a court's worth of players ahead of it; every "ahead play first" case here has exactly a court's worth ahead.
// Since T10.2 saves are written as version 6 (5 is still read, matches included), and "unknown version" cases use 7.
import { describe, expect, it } from 'vitest'
import {
  StackError,
  addMatch,
  backInLine,
  cancelMatch,
  createSession,
  deserialize,
  fillCourts,
  lockPair,
  matchCandidates,
  matchesOffered,
  nextIn,
  recordScore,
  removePlayer,
  replaceCandidates,
  replacePlayer,
  serialize,
  skipGame,
  timeOut,
} from './engine'
import type { Format, Game, Level, Play, Session, Team } from './types'

// ---------- helpers ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kai', 'Lu', 'Max', 'Ned', 'Ole', 'Pia']

const idOf = (s: Session, name: string) => {
  const p = s.players.find((x) => x.name === name)
  if (!p) throw new Error(`no player ${name}`)
  return p.id
}
const ids = (s: Session, list: readonly string[]) => list.map((n) => idOf(s, n))
const nameOf = (s: Session, id: string) => s.players.find((p) => p.id === id)!.name
const names = (s: Session, list: readonly string[]) => list.map((id) => nameOf(s, id))
const statusOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.status
const sorted = (list: readonly string[]) => [...list].sort()
const team = (s: Session, list: string[]) => ids(s, list) as Team

const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
const onCourt = (s: Session, court: number): Game => {
  const g = playing(s).find((x) => x.court === court)
  if (!g) throw new Error(`nothing on court ${court}`)
  return g
}
/** A game's teams by name, each sorted: [team A, team B]. */
const teamsOf = (s: Session, g: Game) => [sorted(names(s, g.teamA)), sorted(names(s, g.teamB))]

function expectCode(fn: () => unknown, code: string) {
  let caught: unknown
  try {
    fn()
  } catch (e) {
    caught = e
  }
  expect(caught, `expected a StackError ${code}`).toBeInstanceOf(StackError)
  expect((caught as StackError).code).toBe(code)
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o as object)) deepFreeze(v)
  }
  return o
}

const copyOf = (s: Session) => JSON.parse(JSON.stringify(s)) as Session

/** Refused with `code`, and the (frozen) input is left exactly as it was. */
function expectRefused(s: Session, fn: (s: Session) => unknown, code: string) {
  const before = copyOf(s)
  deepFreeze(s)
  expectCode(() => fn(s), code)
  expect(s).toEqual(before)
}

/** Whether the session's JSON carries a `matches` key (absent when there are none). */
const hasMatchesKey = (s: Session) => 'matches' in (JSON.parse(serialize(s)).session as object)

/**
 * SPEC "nobody jumps the line": the members now stand together at the spot of the one furthest back. The others keep
 * their order; those ahead of that spot stay ahead, those behind it stay behind.
 */
function expectAtSpot(before: Session, after: Session, members: string[]) {
  const spot = Math.max(...members.map((id) => before.line.indexOf(id)))
  const ahead = before.line.slice(0, spot).filter((id) => !members.includes(id))
  const behind = before.line.slice(spot + 1)
  expect(names(after, after.line.slice(0, ahead.length)), 'those ahead stay ahead, in order').toEqual(names(before, ahead))
  expect(sorted(after.line.slice(ahead.length, ahead.length + members.length)), 'the members stand together').toEqual(sorted(members))
  expect(names(after, after.line.slice(ahead.length + members.length)), 'those behind stay behind, in order').toEqual(names(before, behind))
}

/**
 * Fair rotation doubles, 1 court, 14 players: Ana & Cy vs Ben & Dee on court 1; Eli, Fay, Gus, Hal, Ida, Jo, Kai, Lu,
 * Max, Ned waiting in that order.
 */
function fourteen(format: Format = 'fair'): Session {
  const s = fillCourts(createSession({ format, courts: 1, names: NAMES.slice(0, 14) }))
  expect(teamsOf(s, onCourt(s, 1))).toEqual([
    ['Ana', 'Cy'],
    ['Ben', 'Dee'],
  ])
  expect(names(s, s.line)).toEqual(['Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kai', 'Lu', 'Max', 'Ned'])
  return s
}

/** Scores the game on `court` 11–5 (team A wins) and fills the courts. */
const scoreAndFill = (s: Session, court = 1) => fillCourts(recordScore(s, onCourt(s, court).id, 11, 5))

// ---------- where it's offered ----------

describe('matchesOffered: Fair rotation, Skill groups and Winners vs Losers only (user, 2026-12-07)', () => {
  it.each([
    ['fair', true],
    ['skill-groups', true],
    ['winners-losers', true],
    ['round-robin', false],
    ['americano', false],
    ['mexicano', false],
    ['winners-split', false],
  ] as [Format, boolean][])('%s → %s', (format, offered) => {
    expect(matchesOffered(format)).toBe(offered)
  })
})

describe('addMatch is refused with bad-combo in the other four formats, changing nothing', () => {
  it.each(['round-robin', 'americano', 'mexicano', 'winners-split'] as Format[])('%s', (format) => {
    // Everyone waiting: no game started, so nothing else could be the reason.
    const s = createSession({ format, courts: 1, names: NAMES.slice(0, 8) })
    expectRefused(s, (x) => addMatch(x, team(x, ['Ana', 'Ben']), team(x, ['Cy', 'Dee'])), 'bad-combo')
  })

  it('singles Round Robin, Americano and Mexicano refuse it too', () => {
    for (const format of ['round-robin', 'americano', 'mexicano'] as Format[]) {
      const s = createSession({ format, courts: 1, play: 'singles', names: NAMES.slice(0, 4) })
      expectRefused(s, (x) => addMatch(x, team(x, ['Ana']), team(x, ['Ben'])), 'bad-combo')
    }
  })
})

// ---------- making a match: where it waits ----------

describe('a new match waits at the place in line of its furthest-back player (nobody jumps the line)', () => {
  it('stores the match with its teams as picked, and the members stand together at the furthest-back spot', () => {
    const s = fourteen()
    // Eli (1st), Jo (6th), Kai (7th), Lu (8th): Lu is furthest back.
    const next = addMatch(s, team(s, ['Eli', 'Lu']), team(s, ['Jo', 'Kai']))
    expect(next.matches).toEqual([{ teamA: ids(s, ['Eli', 'Lu']), teamB: ids(s, ['Jo', 'Kai']) }])
    expectAtSpot(s, next, ids(s, ['Eli', 'Lu', 'Jo', 'Kai']))
    expect(names(next, next.line.slice(0, 4))).toEqual(['Fay', 'Gus', 'Hal', 'Ida'])
    expect(names(next, next.line.slice(8))).toEqual(['Max', 'Ned'])
    // Everyone stays waiting; nothing goes on court yet (the court is busy).
    for (const n of ['Eli', 'Lu', 'Jo', 'Kai']) expect(statusOf(next, n)).toBe('waiting')
    expect(next.games).toEqual(s.games)
  })

  it('a match picked from the front of the line stays at the front', () => {
    const s = fourteen()
    const next = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    expect(sorted(next.line.slice(0, 4))).toEqual(sorted(ids(s, ['Eli', 'Fay', 'Gus', 'Hal'])))
    expect(names(next, next.line.slice(4))).toEqual(['Ida', 'Jo', 'Kai', 'Lu', 'Max', 'Ned'])
  })

  it('never mutates its input', () => {
    const s = deepFreeze(fourteen())
    const before = copyOf(s)
    addMatch(s, team(s, ['Eli', 'Lu']), team(s, ['Jo', 'Kai']))
    expect(s).toEqual(before)
  })

  it('a session with no fixed match has no matches field (absent, not empty)', () => {
    const s = fourteen()
    expect(s.matches).toBeUndefined()
    expect(hasMatchesKey(s)).toBe(false)
    expect(hasMatchesKey(addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal'])))).toBe(true)
  })
})

// ---------- when it goes on ----------

describe('the match goes on the first free court once its turn comes, with its teams as picked', () => {
  it('the four players ahead of it play first; on the next free court the match goes on as picked', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Lu']), team(s, ['Jo', 'Kai']))
    // Court 1 frees up: Fay, Gus, Hal and Ida (ahead of the match) play first.
    s = scoreAndFill(s)
    expect(sorted(names(s, [...onCourt(s, 1).teamA, ...onCourt(s, 1).teamB]))).toEqual(['Fay', 'Gus', 'Hal', 'Ida'])
    expect(s.matches).toHaveLength(1)
    for (const n of ['Eli', 'Lu', 'Jo', 'Kai']) expect(statusOf(s, n)).toBe('waiting')
    // Next free court: the match, team A Eli & Lu against team B Jo & Kai, as picked (not Fair's 1 & 3 v 2 & 4).
    s = scoreAndFill(s)
    expect(teamsOf(s, onCourt(s, 1))).toEqual([
      ['Eli', 'Lu'],
      ['Jo', 'Kai'],
    ])
    // Once it's on court it no longer waits: the field is gone.
    expect(s.matches).toBeUndefined()
    expect(hasMatchesKey(s)).toBe(false)
    expect(names(s, s.line.slice(0, 2))).toEqual(['Max', 'Ned'])
  })

  it('a match at the front goes on as soon as a court frees, and after the game they go to the back as usual (A1, B1, A2, B2)', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    s = scoreAndFill(s)
    const g = onCourt(s, 1)
    expect(names(s, g.teamA)).toEqual(['Eli', 'Fay'])
    expect(names(s, g.teamB)).toEqual(['Gus', 'Hal'])
    const queue = [...s.line]
    s = recordScore(s, g.id, 11, 9)
    expect(names(s, s.line)).toEqual([...names(s, queue), 'Eli', 'Gus', 'Fay', 'Hal'])
  })

  it('two free courts at once: the four ahead take court 1, the match court 2', () => {
    // Courts 1 and 2 busy with Ana–Hal; Ida, Jo, Kai, Lu, Max, Ned, Ole, Pia waiting.
    let s = fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES }))
    expect(names(s, s.line)).toEqual(['Ida', 'Jo', 'Kai', 'Lu', 'Max', 'Ned', 'Ole', 'Pia'])
    s = addMatch(s, team(s, ['Ida', 'Pia']), team(s, ['Ned', 'Ole']))
    expect(names(s, s.line.slice(0, 4))).toEqual(['Jo', 'Kai', 'Lu', 'Max'])
    s = recordScore(s, onCourt(s, 1).id, 11, 4)
    s = recordScore(s, onCourt(s, 2).id, 11, 4)
    s = fillCourts(s)
    expect(sorted(names(s, [...onCourt(s, 1).teamA, ...onCourt(s, 1).teamB]))).toEqual(['Jo', 'Kai', 'Lu', 'Max'])
    expect(teamsOf(s, onCourt(s, 2))).toEqual([
      ['Ida', 'Pia'],
      ['Ned', 'Ole'],
    ])
    expect(s.matches).toBeUndefined()
  })

  it('singles: a match of two waits its turn and goes on one against one as picked', () => {
    // Ana v Ben on court 1; Cy, Dee, Eli, Fay waiting.
    let s = fillCourts(createSession({ format: 'fair', courts: 1, play: 'singles', names: NAMES.slice(0, 6) }))
    expect(names(s, s.line)).toEqual(['Cy', 'Dee', 'Eli', 'Fay'])
    // Dee and Fay: Fay is further back, so Eli (ahead) plays first with Cy.
    s = addMatch(s, team(s, ['Fay']), team(s, ['Dee']))
    expect(names(s, s.line.slice(0, 2))).toEqual(['Cy', 'Eli'])
    expect(sorted(names(s, s.line.slice(2, 4)))).toEqual(['Dee', 'Fay'])
    s = scoreAndFill(s)
    expect(sorted(names(s, [...onCourt(s, 1).teamA, ...onCourt(s, 1).teamB]))).toEqual(['Cy', 'Eli'])
    s = scoreAndFill(s)
    const g = onCourt(s, 1)
    expect(names(s, g.teamA)).toEqual(['Fay'])
    expect(names(s, g.teamB)).toEqual(['Dee'])
    expect(s.matches).toBeUndefined()
  })

  it('Skill groups: a match of mixed levels goes on as picked, not regrouped by level', () => {
    const levels: [string, Level][] = [
      ['Ana', 3],
      ['Ben', 3],
      ['Cy', 3],
      ['Dee', 3],
      ['Eli', 1],
      ['Fay', 3],
      ['Gus', 1],
      ['Hal', 3],
      ['Ida', 1],
      ['Jo', 1],
    ]
    let s = fillCourts(createSession({ format: 'skill-groups', courts: 1, names: levels.map(([name, level]) => ({ name, level })) }))
    expect(names(s, s.line)).toEqual(['Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo'])
    // Without the match, the next group would be the level 1s: Eli, Gus, Ida, Jo.
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    s = scoreAndFill(s)
    expect(teamsOf(s, onCourt(s, 1))).toEqual([
      ['Eli', 'Fay'],
      ['Gus', 'Hal'],
    ])
    expect(s.matches).toBeUndefined()
  })

  it('Winners vs Losers: a match mixing the pools goes on as picked', () => {
    // Ana & Cy beat Ben & Dee; Eli, Fay, Gus, Hal go on; then Ana, Ben, Cy, Dee wait at the front.
    let s = fillCourts(createSession({ format: 'winners-losers', courts: 1, names: NAMES.slice(0, 8) }))
    s = scoreAndFill(s)
    expect(sorted(names(s, [...onCourt(s, 1).teamA, ...onCourt(s, 1).teamB]))).toEqual(['Eli', 'Fay', 'Gus', 'Hal'])
    expect(names(s, s.line)).toEqual(['Ana', 'Ben', 'Cy', 'Dee'])
    // A winner and a loser on each team.
    s = addMatch(s, team(s, ['Ana', 'Ben']), team(s, ['Cy', 'Dee']))
    s = scoreAndFill(s)
    expect(teamsOf(s, onCourt(s, 1))).toEqual([
      ['Ana', 'Ben'],
      ['Cy', 'Dee'],
    ])
  })
})

// ---------- a locked pair inside a match ----------

describe('a locked pair inside a match is one team', () => {
  /** Fair, 1 court: Ana & Cy vs Ben & Dee; Eli & Fay locked at the front, then Gus, Hal, Ida, Jo, Kai, Lu. */
  const withPair = () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 12), locks: [['Eli', 'Fay']] }))
    expect(names(s, s.line)).toEqual(['Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kai', 'Lu'])
    return s
  }

  it('the pair moves back with the match to the furthest-back spot, the partners still next to each other', () => {
    const s = withPair()
    const next = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Kai', 'Lu']))
    expectAtSpot(s, next, ids(s, ['Eli', 'Fay', 'Kai', 'Lu']))
    expect(names(next, next.line.slice(0, 4))).toEqual(['Gus', 'Hal', 'Ida', 'Jo'])
    expect(Math.abs(next.line.indexOf(idOf(s, 'Eli')) - next.line.indexOf(idOf(s, 'Fay')))).toBe(1)
    // Still locked.
    expect(next.players.find((p) => p.name === 'Eli')!.partner).toBe(idOf(s, 'Fay'))
  })

  it('goes on with the pair as team A, as picked (Fair alone would put the solos first), after the four ahead', () => {
    let s = withPair()
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Kai', 'Lu']))
    s = scoreAndFill(s)
    expect(sorted(names(s, [...onCourt(s, 1).teamA, ...onCourt(s, 1).teamB]))).toEqual(['Gus', 'Hal', 'Ida', 'Jo'])
    s = scoreAndFill(s)
    expect(teamsOf(s, onCourt(s, 1))).toEqual([
      ['Eli', 'Fay'],
      ['Kai', 'Lu'],
    ])
  })

  it('a pair as team B with two solos as team A, in the front block', () => {
    let s = withPair()
    s = addMatch(s, team(s, ['Gus', 'Hal']), team(s, ['Eli', 'Fay']))
    s = scoreAndFill(s)
    const g = onCourt(s, 1)
    expect(names(s, g.teamA)).toEqual(['Gus', 'Hal'])
    expect(sorted(names(s, g.teamB))).toEqual(['Eli', 'Fay'])
  })

  it('two pairs against each other', () => {
    let s = fillCourts(
      createSession({
        format: 'fair',
        courts: 1,
        names: NAMES.slice(0, 12),
        locks: [
          ['Eli', 'Fay'],
          ['Kai', 'Lu'],
        ],
      }),
    )
    s = addMatch(s, team(s, ['Kai', 'Lu']), team(s, ['Eli', 'Fay']))
    expect(s.matches).toHaveLength(1)
    s = scoreAndFill(s)
    s = scoreAndFill(s)
    expect(teamsOf(s, onCourt(s, 1))).toEqual([
      ['Kai', 'Lu'],
      ['Eli', 'Fay'],
    ])
  })
})

// ---------- two matches ----------

describe('several fixed matches can wait at once', () => {
  it('two matches wait; each goes on when its turn comes, the one further forward first', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    s = addMatch(s, team(s, ['Ida', 'Lu']), team(s, ['Jo', 'Kai']))
    expect(s.matches).toHaveLength(2)
    expect(s.matches).toEqual(
      expect.arrayContaining([
        { teamA: ids(s, ['Eli', 'Fay']), teamB: ids(s, ['Gus', 'Hal']) },
        { teamA: ids(s, ['Ida', 'Lu']), teamB: ids(s, ['Jo', 'Kai']) },
      ]),
    )
    s = scoreAndFill(s)
    expect(teamsOf(s, onCourt(s, 1))).toEqual([
      ['Eli', 'Fay'],
      ['Gus', 'Hal'],
    ])
    expect(s.matches).toEqual([{ teamA: ids(s, ['Ida', 'Lu']), teamB: ids(s, ['Jo', 'Kai']) }])
    s = scoreAndFill(s)
    expect(teamsOf(s, onCourt(s, 1))).toEqual([
      ['Ida', 'Lu'],
      ['Jo', 'Kai'],
    ])
    expect(s.matches).toBeUndefined()
  })

  it('a match made later but standing further forward goes on first', () => {
    let s = fourteen()
    // First: Ida, Jo, Kai, Lu (block after Eli, Fay, Gus, Hal). Then: Eli, Fay, Gus, Hal (the front).
    s = addMatch(s, team(s, ['Ida', 'Jo']), team(s, ['Kai', 'Lu']))
    s = addMatch(s, team(s, ['Eli', 'Gus']), team(s, ['Fay', 'Hal']))
    s = scoreAndFill(s)
    expect(teamsOf(s, onCourt(s, 1))).toEqual([
      ['Eli', 'Gus'],
      ['Fay', 'Hal'],
    ])
    s = scoreAndFill(s)
    expect(teamsOf(s, onCourt(s, 1))).toEqual([
      ['Ida', 'Jo'],
      ['Kai', 'Lu'],
    ])
  })

  it('a new match standing behind another moves to its own furthest-back spot and leaves the other block whole', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Gus', 'Hal']), team(s, ['Ida', 'Jo']))
    const before = s
    // Eli (front) and Kai, Lu, Max: Max is furthest back.
    s = addMatch(s, team(s, ['Eli', 'Max']), team(s, ['Kai', 'Lu']))
    expectAtSpot(before, s, ids(s, ['Eli', 'Max', 'Kai', 'Lu']))
    const first = ids(s, ['Gus', 'Hal', 'Ida', 'Jo']).map((id) => s.line.indexOf(id)).sort((a, b) => a - b)
    expect(first[3] - first[0]).toBe(3)
  })
})

// ---------- refusals ----------

describe('addMatch refusals change nothing', () => {
  it('a player on court is on-court', () => {
    const s = fourteen()
    expectRefused(s, (x) => addMatch(x, team(x, ['Ana', 'Eli']), team(x, ['Fay', 'Gus'])), 'on-court')
    expectRefused(fourteen(), (x) => addMatch(x, team(x, ['Eli', 'Fay']), team(x, ['Gus', 'Dee'])), 'on-court')
  })

  it('a player on a time out is not-waiting', () => {
    const s = timeOut(fourteen(), idOf(fourteen(), 'Gus'))
    expectRefused(s, (x) => addMatch(x, team(x, ['Eli', 'Fay']), team(x, ['Gus', 'Hal'])), 'not-waiting')
  })

  it('an unknown or removed player is not-found', () => {
    const s = fourteen()
    expectRefused(s, (x) => addMatch(x, [idOf(x, 'Eli'), 'p99'], team(x, ['Gus', 'Hal'])), 'not-found')
    const removed = removePlayer(fourteen(), idOf(fourteen(), 'Hal'))
    expectRefused(removed, (x) => addMatch(x, team(x, ['Eli', 'Fay']), team(x, ['Gus', 'Hal'])), 'not-found')
  })

  it('a wrong team size is bad-match (doubles needs two a side, singles one)', () => {
    expectRefused(fourteen(), (x) => addMatch(x, team(x, ['Eli']), team(x, ['Fay', 'Gus'])), 'bad-match')
    expectRefused(fourteen(), (x) => addMatch(x, team(x, ['Eli', 'Fay']), team(x, ['Gus'])), 'bad-match')
    const singles = fillCourts(createSession({ format: 'fair', courts: 1, play: 'singles', names: NAMES.slice(0, 8) }))
    expectRefused(singles, (x) => addMatch(x, team(x, ['Cy', 'Dee']), team(x, ['Eli', 'Fay'])), 'bad-match')
    expectRefused(singles, (x) => addMatch(x, team(x, ['Cy']), team(x, ['Eli', 'Fay'])), 'bad-match')
  })

  it('the same player twice is bad-match', () => {
    expectRefused(fourteen(), (x) => addMatch(x, team(x, ['Eli', 'Fay']), team(x, ['Fay', 'Gus'])), 'bad-match')
    expectRefused(fourteen(), (x) => addMatch(x, team(x, ['Eli', 'Eli']), team(x, ['Fay', 'Gus'])), 'bad-match')
  })

  it('a locked pair split across the teams, or a partner teamed with someone else, is bad-match', () => {
    const locked = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 12), locks: [['Eli', 'Fay']] }))
    expectRefused(locked(), (x) => addMatch(x, team(x, ['Eli', 'Gus']), team(x, ['Fay', 'Hal'])), 'bad-match')
    expectRefused(locked(), (x) => addMatch(x, team(x, ['Eli', 'Gus']), team(x, ['Hal', 'Ida'])), 'bad-match')
  })

  it('a player already in a fixed match is in-match', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    expectRefused(s, (x) => addMatch(x, team(x, ['Hal', 'Ida']), team(x, ['Jo', 'Kai'])), 'in-match')
  })
})

describe('matchCandidates: waiting sides not already in a fixed match, in line order', () => {
  it('solos and a locked pair as one side; players on court, on a time out or in a match are left out', () => {
    let s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 12), locks: [['Ida', 'Jo']] }))
    s = timeOut(s, idOf(s, 'Lu'))
    const all = matchCandidates(s).map((side) => sorted(names(s, side)))
    expect(all).toEqual([['Eli'], ['Fay'], ['Gus'], ['Hal'], ['Ida', 'Jo'], ['Kai']])
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    expect(matchCandidates(s).map((side) => sorted(names(s, side)))).toEqual([['Ida', 'Jo'], ['Kai']])
  })

  it('singles: the waiting players one by one', () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, play: 'singles', names: NAMES.slice(0, 5) }))
    expect(matchCandidates(s).map((side) => names(s, side))).toEqual([['Cy'], ['Dee'], ['Eli']])
  })
})

// ---------- cancelling ----------

describe('cancel by hand: cancelMatch with any member’s id; everyone keeps their place', () => {
  it.each(['Eli', 'Lu', 'Jo', 'Kai'])('cancelling through %s', (who) => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Lu']), team(s, ['Jo', 'Kai']))
    const next = cancelMatch(s, idOf(s, who))
    expect(next.matches).toBeUndefined()
    expect(hasMatchesKey(next)).toBe(false)
    expect(next.line).toEqual(s.line)
    expect(next.players).toEqual(s.players)
    expect(next.games).toEqual(s.games)
  })

  it('with two matches waiting, only the one holding that player is cancelled', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    s = addMatch(s, team(s, ['Ida', 'Jo']), team(s, ['Kai', 'Lu']))
    const next = cancelMatch(s, idOf(s, 'Gus'))
    expect(next.matches).toEqual([{ teamA: ids(s, ['Ida', 'Jo']), teamB: ids(s, ['Kai', 'Lu']) }])
    expect(next.line).toEqual(s.line)
  })

  it('once cancelled, the former members queue as usual from where they stand', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    s = cancelMatch(s, idOf(s, 'Eli'))
    const front = s.line.slice(0, 4)
    s = scoreAndFill(s)
    // Fair rotation: the four at the front, 1 & 3 against 2 & 4.
    const g = onCourt(s, 1)
    expect(g.teamA).toEqual([front[0], front[2]])
    expect(g.teamB).toEqual([front[1], front[3]])
  })

  it('a player in no match, or an unknown player, is not-found, changing nothing', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    expectRefused(s, (x) => cancelMatch(x, idOf(x, 'Ida')), 'not-found')
    expectRefused(s, (x) => cancelMatch(x, 'p99'), 'not-found')
  })

  it('never mutates its input', () => {
    let s = fourteen()
    s = deepFreeze(addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal'])))
    const before = copyOf(s)
    cancelMatch(s, idOf(s, 'Fay'))
    expect(s).toEqual(before)
  })
})

describe('a member’s time out cancels the match; the others keep their place', () => {
  it('Jo takes a time out: the match is gone, Jo is out, everyone else stands where they stood', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Lu']), team(s, ['Jo', 'Kai']))
    const next = timeOut(s, idOf(s, 'Jo'))
    expect(next.matches).toBeUndefined()
    expect(statusOf(next, 'Jo')).toBe('out')
    expect(next.line).toEqual(s.line.filter((id) => id !== idOf(s, 'Jo')))
    // Back in line: Jo joins the back as a solo; no match comes back.
    const back = backInLine(next, idOf(s, 'Jo'))
    expect(back.matches).toBeUndefined()
    expect(names(back, back.line).at(-1)).toBe('Jo')
  })

  it('a time out on a partner of a pair in the match: both rest, the match is gone, the other two keep their place', () => {
    let s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 12), locks: [['Eli', 'Fay']] }))
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Kai', 'Lu']))
    const next = timeOut(s, idOf(s, 'Fay'))
    expect(next.matches).toBeUndefined()
    expect(statusOf(next, 'Eli')).toBe('out')
    expect(statusOf(next, 'Fay')).toBe('out')
    expect(next.line).toEqual(s.line.filter((id) => !ids(s, ['Eli', 'Fay']).includes(id)))
  })

  it('a time out on a player outside the match leaves the match as it is', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Lu']), team(s, ['Jo', 'Kai']))
    const next = timeOut(s, idOf(s, 'Max'))
    expect(next.matches).toEqual(s.matches)
  })
})

describe('a member’s removal cancels the match; the others keep their place', () => {
  it('Kai is removed: the match is gone, the line is the same without Kai', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Lu']), team(s, ['Jo', 'Kai']))
    const next = removePlayer(s, idOf(s, 'Kai'))
    expect(next.matches).toBeUndefined()
    expect(statusOf(next, 'Kai')).toBe('removed')
    expect(next.line).toEqual(s.line.filter((id) => id !== idOf(s, 'Kai')))
  })

  it('removing a player outside the match leaves it as it is (even one on court)', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Lu']), team(s, ['Jo', 'Kai']))
    expect(removePlayer(s, idOf(s, 'Max')).matches).toEqual(s.matches)
    expect(removePlayer(s, idOf(s, 'Ana')).matches).toEqual(s.matches)
  })
})

// ---------- other actions and a match ----------

describe('lockPair refuses a player in a fixed match (in-match)', () => {
  it('either way round, changing nothing', () => {
    let s = fourteen()
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    expectRefused(s, (x) => lockPair(x, idOf(x, 'Eli'), idOf(x, 'Ida')), 'in-match')
    expectRefused(s, (x) => lockPair(x, idOf(x, 'Ida'), idOf(x, 'Hal')), 'in-match')
    expectRefused(s, (x) => lockPair(x, idOf(x, 'Eli'), idOf(x, 'Fay')), 'in-match')
  })
})

describe('replacing a player on court and a fixed match', () => {
  /** Ana & Cy vs Ben & Dee on court; the match Eli & Fay v Gus & Hal at the front; Ida and Jo waiting behind it. */
  const setup = () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 10) }))
    return addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
  }

  it('picking a match member to come in is in-match, changing nothing', () => {
    const s = setup()
    expectRefused(s, (x) => replacePlayer(x, onCourt(x, 1).id, idOf(x, 'Cy'), idOf(x, 'Eli'), 'front'), 'in-match')
  })

  it('members are not offered, and the default comes from outside the match', () => {
    const s = setup()
    const g = onCourt(s, 1)
    expect(replaceCandidates(s, g.id, idOf(s, 'Cy')).map((side) => names(s, side))).toEqual([['Ida'], ['Jo']])
    expect(names(s, nextIn(s, g.id, idOf(s, 'Cy'))!)).toEqual(['Ida'])
    const next = replacePlayer(s, g.id, idOf(s, 'Cy'), undefined, 'out')
    expect(names(next, onCourt(next, 1).teamA)).toEqual(['Ana', 'Ida'])
    expect(next.matches).toEqual(s.matches)
  })
})

// ---------- saving ----------

describe('saving: fixed matches, read from version 5 (version 4 loads with none; written as version 6 since T10.2)', () => {
  /** Fair, 1 court: a waiting match with a locked pair, and a second match behind it. */
  const twoMatches = () => {
    let s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 16), locks: [['Ida', 'Jo']] }))
    s = addMatch(s, team(s, ['Eli', 'Fay']), team(s, ['Gus', 'Hal']))
    s = addMatch(s, team(s, ['Ida', 'Jo']), team(s, ['Kai', 'Lu']))
    return s
  }
  const saveOf = (s: Session) => JSON.parse(serialize(s)) as { version: number; session: Record<string, unknown> & { matches?: { teamA: string[]; teamB: string[] }[] } }
  const load = (d: unknown) => deserialize(JSON.stringify(d))

  it('serialize writes version 6 (T10.2), with the matches when there are some and no matches field otherwise', () => {
    const d = saveOf(twoMatches())
    expect(d.version).toBe(6)
    expect(d.session.matches).toHaveLength(2)
    const none = saveOf(fourteen())
    expect(none.version).toBe(6)
    expect('matches' in none.session).toBe(false)
  })

  it('round trip: the matches load back equal, and both sessions carry on the same', () => {
    const s = twoMatches()
    const back = deserialize(serialize(s))
    expect(back).toEqual(s)
    let a = back!
    let b = s
    for (let i = 0; i < 4; i++) {
      a = scoreAndFill(a)
      b = scoreAndFill(b)
      expect(a).toEqual(b)
    }
    expect(teamsOf(a, a.games[2])).toEqual([
      ['Ida', 'Jo'],
      ['Kai', 'Lu'],
    ])
  })

  it('a version 4 save loads with no fixed matches and is saved again as version 6', () => {
    const s = fourteen()
    const v4 = saveOf(s)
    v4.version = 4
    const back = load(v4)
    expect(back).toEqual(s)
    expect(back!.matches).toBeUndefined()
    expect(saveOf(back!).version).toBe(6)
  })

  it('a version 4 save with a matches field is refused (version 4 had none)', () => {
    const d = saveOf(twoMatches())
    d.version = 4
    expect(load(d)).toBeNull()
  })

  it('accepts the untouched save', () => {
    expect(load(saveOf(twoMatches()))).not.toBeNull()
  })

  it.each([
    ['a member on court', (s: Session, d: ReturnType<typeof saveOf>) => (d.session.matches![0].teamA[0] = idOf(s, 'Ana'))],
    ['an unknown member', (_s: Session, d: ReturnType<typeof saveOf>) => (d.session.matches![0].teamA[0] = 'p99')],
    ['a player in two matches', (s: Session, d: ReturnType<typeof saveOf>) => (d.session.matches![1].teamB[0] = idOf(s, 'Eli'))],
    ['the same player twice in one match', (s: Session, d: ReturnType<typeof saveOf>) => (d.session.matches![0].teamB[0] = idOf(s, 'Eli'))],
    ['a team of the wrong size', (_s: Session, d: ReturnType<typeof saveOf>) => d.session.matches![0].teamA.pop()],
    ['a locked pair split across the teams', (s: Session, d: ReturnType<typeof saveOf>) => {
      d.session.matches![1].teamA = ids(s, ['Ida', 'Kai'])
      d.session.matches![1].teamB = ids(s, ['Jo', 'Lu'])
    }],
    ['matches that are not a list', (_s: Session, d: ReturnType<typeof saveOf>) => ((d.session as Record<string, unknown>).matches = { teamA: [], teamB: [] })],
  ])('refuses %s', (_label, edit) => {
    const s = twoMatches()
    const d = saveOf(s)
    edit(s, d)
    expect(load(d)).toBeNull()
  })

  it('a member on a time out in the save is refused', () => {
    const s = twoMatches()
    const d = saveOf(s)
    const players = d.session.players as { id: string; status: string }[]
    const kai = players.find((p) => p.id === idOf(s, 'Kai'))!
    kai.status = 'out'
    d.session.line = (d.session.line as string[]).filter((id) => id !== kai.id)
    expect(load(d)).toBeNull()
  })
})

// ---------- many-games sweeps ----------

/**
 * Runs `assertion` only when `ok` is false (as in engine.t89.test.ts): the same check without an `expect` call on
 * every pass, so the sweeps stay fast.
 */
function unless(ok: boolean, assertion: () => void) {
  if (!ok) assertion()
}

const playersOf = (g: Game) => [...g.teamA, ...g.teamB]
const matchKey = (m: { teamA: readonly string[]; teamB: readonly string[] }) => `${sorted(m.teamA).join(',')}|${sorted(m.teamB).join(',')}`

/** Every active player in the line or on court exactly once; teams the right size; partners together. */
function expectConsistent(s: Session) {
  const perSide = s.play === 'singles' ? 1 : 2
  const on = playing(s).flatMap(playersOf)
  unless(new Set(on).size === on.length, () => expect(new Set(on).size).toBe(on.length))
  unless(new Set(s.line).size === s.line.length, () => expect(new Set(s.line).size).toBe(s.line.length))
  for (const p of s.players) {
    const inLine = s.line.includes(p.id)
    const isOn = on.includes(p.id)
    if (p.status === 'waiting') unless(inLine && !isOn, () => expect(inLine && !isOn, `${p.name} waiting`).toBe(true))
    else if (p.status === 'playing') unless(isOn && !inLine, () => expect(isOn && !inLine, `${p.name} playing`).toBe(true))
    else unless(!(inLine || isOn), () => expect(inLine || isOn, `${p.name} ${p.status}`).toBe(false))
    if (p.partner !== undefined && inLine) {
      const gap = Math.abs(s.line.indexOf(p.id) - s.line.indexOf(p.partner))
      unless(gap === 1, () => expect(gap, `${p.name} stands next to their partner`).toBe(1))
    }
  }
  for (const g of s.games) {
    unless(g.teamA.length === perSide && g.teamB.length === perSide, () => expect([g.teamA.length, g.teamB.length]).toEqual([perSide, perSide]))
  }
}

/** Each waiting match: its members waiting, standing together, in no other match; absent field when none. */
function expectMatches(s: Session) {
  unless(s.matches === undefined || s.matches.length > 0, () => expect(s.matches, 'matches absent when there are none').toBeUndefined())
  const perSide = s.play === 'singles' ? 1 : 2
  const seen = new Set<string>()
  for (const m of s.matches ?? []) {
    const members = [...m.teamA, ...m.teamB]
    unless(m.teamA.length === perSide && m.teamB.length === perSide, () => expect([m.teamA.length, m.teamB.length]).toEqual([perSide, perSide]))
    for (const id of members) {
      unless(!seen.has(id), () => expect(seen.has(id), `${nameOf(s, id)} in one match only`).toBe(false))
      seen.add(id)
      const st = s.players.find((p) => p.id === id)?.status
      unless(st === 'waiting', () => expect(st, `${nameOf(s, id)} (in a match) waits`).toBe('waiting'))
    }
    const at = members.map((id) => s.line.indexOf(id)).sort((a, b) => a - b)
    unless(at[0] >= 0 && at[at.length - 1] - at[0] === members.length - 1, () =>
      expect(at, `${names(s, members).join(', ')} stand together`).toEqual(at.map((_, i) => at[0] + i)),
    )
  }
}

/** Every match that stopped waiting during a fill went on court with its teams exactly as picked. */
function expectStartedAsPicked(before: Session, after: Session) {
  const still = new Set((after.matches ?? []).map(matchKey))
  const fresh = after.games.slice(before.games.length)
  for (const m of before.matches ?? []) {
    if (still.has(matchKey(m))) continue
    const g = fresh.find((x) => playersOf(x).includes(m.teamA[0]))
    unless(!!g && matchKey(g) === matchKey(m), () =>
      expect(g && matchKey(g), `the match ${names(before, [...m.teamA, ...m.teamB]).join(', ')} goes on as picked`).toBe(matchKey(m)),
    )
  }
}

/** Counts, per player, the games started while they waited; a turn on court (or a time out) resets it. */
function trackWaits(s: Session, waits: Map<string, number>, started: number) {
  for (const p of s.players) {
    if (p.status === 'waiting') waits.set(p.id, (waits.get(p.id) ?? 0) + started)
    else waits.set(p.id, 0)
  }
  const active = s.players.filter((p) => p.status === 'waiting' || p.status === 'playing').length
  for (const p of s.players) {
    const waited = waits.get(p.id) ?? 0
    unless(waited <= 2 * active, () =>
      expect(waited, `${p.name} waits through at most ${2 * active} game starts (nobody waits forever)`).toBeLessThanOrEqual(2 * active),
    )
  }
}

/**
 * Picks a match from the waiting sides: from the back of the line (`back`), or the front side with the rest from the
 * back, so the match spans the line. Null when the sides can't make one.
 */
function pickMatch(s: Session, back: boolean): [Team, Team] | null {
  const sides = matchCandidates(s)
  if (sides.length === 0) return null
  const perSide = s.play === 'singles' ? 1 : 2
  const order = back ? [...sides].reverse() : [sides[0], ...[...sides.slice(1)].reverse()]
  const teams: string[][] = [[], []]
  for (const side of order) {
    const t = teams.find((x) => x.length + side.length <= perSide)
    if (!t) continue
    t.push(...side)
    if (teams.every((x) => x.length === perSide)) return [teams[0] as Team, teams[1] as Team]
  }
  return null
}

type Lineup = { label: string; play: Play; solos: number; pairs: number; courts: number }
const LINEUPS: Lineup[] = [
  { label: 'doubles, 10 solos on 2 courts', play: 'doubles', solos: 10, pairs: 0, courts: 2 },
  { label: 'doubles, 6 solos and 2 pairs on 2 courts', play: 'doubles', solos: 6, pairs: 2, courts: 2 },
  { label: 'doubles, 5 solos and 2 pairs on 1 court', play: 'doubles', solos: 5, pairs: 2, courts: 1 },
  { label: 'doubles, 13 solos on 3 courts', play: 'doubles', solos: 13, pairs: 0, courts: 3 },
  { label: 'singles, 7 players on 2 courts', play: 'singles', solos: 7, pairs: 0, courts: 2 },
  { label: 'singles, 5 players on 1 court', play: 'singles', solos: 5, pairs: 0, courts: 1 },
]
const LEVELS: (Level | undefined)[] = [3, 1, undefined, 2, 3, 2, 1, undefined, 3, 1, 2, undefined, 2, 3, 1, 1]

function lineupSession(format: Format, l: Lineup): Session {
  const people = NAMES.slice(0, l.solos + l.pairs * 2).map((name, i) =>
    format === 'skill-groups' && LEVELS[i] !== undefined ? { name, level: LEVELS[i] } : name,
  )
  const solos = people.slice(0, l.solos)
  const rest = people.slice(l.solos)
  const pairs = Array.from({ length: l.pairs }, (_, i) => [rest[i * 2], rest[i * 2 + 1]] as [(typeof people)[number], (typeof people)[number]])
  return createSession({ format, courts: l.courts, play: l.play, names: solos, pairs })
}

describe.each(['fair', 'skill-groups', 'winners-losers'] as Format[])('%s over many games with fixed matches waiting (nobody waits forever)', (format) => {
  it.each(LINEUPS.map((l) => [l.label, l] as const))('%s', (_label, l) => {
    let s = lineupSession(format, l)
    const waits = new Map<string, number>()
    let seen = s.games.length
    let made = 0
    let started = 0
    let out: string | undefined
    for (let i = 0; i < 80; i++) {
      // Keep matches waiting: a new one every few steps while fewer than two wait.
      if (i % 3 === 0 && (s.matches?.length ?? 0) < 2) {
        const pick = pickMatch(s, i % 2 === 0)
        if (pick) {
          const before = s
          s = addMatch(s, ...pick)
          made++
          expectAtSpot(before, s, [...pick[0], ...pick[1]])
        }
      }
      // A member's time out (and later Back in line), and a cancel by hand.
      if (i % 23 === 11 && s.matches?.length) {
        const before = s
        const member = s.matches[0].teamA[0]
        const partner = s.players.find((p) => p.id === member)!.partner
        const unit = partner === undefined ? [member] : [member, partner]
        s = timeOut(s, member)
        out = member
        expect(s.matches?.length ?? 0, 'the time out cancels that match only').toBe(before.matches!.length - 1)
        expect(s.line, 'everyone else keeps their place').toEqual(before.line.filter((id) => !unit.includes(id)))
      }
      if (i % 23 === 16 && out) {
        s = backInLine(s, out)
        out = undefined
      }
      if (i % 29 === 20 && s.matches?.length) {
        const before = s
        s = cancelMatch(s, s.matches[0].teamB[0])
        expect(s.line, 'a cancel leaves the line as it was').toEqual(before.line)
      }
      const before = s
      s = fillCourts(s)
      expectStartedAsPicked(before, s)
      started += (before.matches?.length ?? 0) - (s.matches?.length ?? 0)
      expectConsistent(s)
      expectMatches(s)
      trackWaits(s, waits, s.games.length - seen)
      seen = s.games.length
      const live = playing(s)
      expect(live.length, `a game is on court (step ${i})`).toBeGreaterThan(0)
      const g = i % 4 === 3 ? live[live.length - 1] : live[0]
      s = i % 5 === 4 ? skipGame(s, g.id) : recordScore(s, g.id, 11, i % 10)
      expectConsistent(s)
      expectMatches(s)
    }
    // The sweep did make matches, and they did get played.
    expect(made, 'matches were made').toBeGreaterThan(3)
    expect(started, 'waiting matches went on court').toBeGreaterThan(1)
  })
})
