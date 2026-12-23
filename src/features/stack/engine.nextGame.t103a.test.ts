// T10.3a Board, "Next game" (TASKS.md Milestone 10; SPEC §6 rows of 2026-12-23).
// Do: "Next game shows the next four as paddles in their teams when the line already settles them; otherwise (…
// Winners stay, too few waiting) it shows who is at the front of the line, with no teams". Acceptance: "Next game
// matching the game that then starts in each continuous format". Since T10.6c (user, 2026-12-23) Americano and Mexicano
// refill a court at once, so it answers there too "when the next game is the same however the courts end".
//
// Plan name: `nextGame(session): { teamA: Team; teamB: Team } | null` in `engine.ts`, read-only: "the teams of the game
// that goes on when any court's game ends, when that's the same whichever court ends and however (either side, or no
// score); null in … Winners stay, with too few waiting, with a free court, or with nothing on court. The closing court
// doesn't count." Since T10.8 (user, 2026-12-24) any court can close, several at once, and a closed one isn't free.
//
// The sweeps don't restate the rule: they end every game that could end, in every way it could end, and read which game
// then starts. The engine's own tests cover that game; here `nextGame` must have said it beforehand.
import { describe, expect, it } from 'vitest'
import {
  addMatch,
  addPlayers,
  backInLine,
  closeCourt,
  createSession,
  fillCourts,
  matchCandidates,
  matchesOffered,
  nextGame,
  openCourts,
  recordScore,
  recordWinner,
  skipGame,
  timeOut,
} from './engine'
import type { Format, Game, Level, Play, Scoring, Session, Team } from './types'

// ---------- helpers ----------

const NAMES = [
  'Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo',
  'Kit', 'Lu', 'Mo', 'Ned', 'Oli', 'Pia', 'Quin', 'Ray', 'Sol', 'Tess',
]

type Teams = { teamA: Team; teamB: Team }
type How = 'A' | 'B' | 'A to 0' | 'B to 0' | 'skip'
const HOWS: How[] = ['A', 'B', 'skip']
/** "However" it ends (SPEC §4 "Next game") takes in the score too: in Mexicano 11–0 can order the standings, and so the teams, unlike 11–7. */
const EVERY_END: How[] = [...HOWS, 'A to 0', 'B to 0']

const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const team = (s: Session, list: string[]) => list.map((n) => idOf(s, n)) as Team
const names = (s: Session, ids: readonly string[]) => ids.map((id) => s.players.find((p) => p.id === id)!.name)
const named = (s: Session, t: Teams | null) => t && [names(s, t.teamA), names(s, t.teamB)]
const onCourt = (s: Session, court: number) => s.games.find((g) => g.status === 'playing' && g.court === court)
const perCourt = (s: Session) => (s.play === 'singles' ? 2 : 4)

/** Ends the game on a court, then fills the free courts, as the board does. */
function finish(s: Session, g: Game, how: How): Session {
  if (how === 'skip') return fillCourts(skipGame(s, g.id))
  const winner = how === 'A' || how === 'A to 0' ? 'A' : 'B'
  if (s.scoring === 'winner') return fillCourts(recordWinner(s, g.id, winner))
  const loser = how === 'A' || how === 'B' ? 7 : 0
  return fillCourts(recordScore(s, g.id, winner === 'A' ? 11 : loser, winner === 'A' ? loser : 11))
}

/** The same two teams, whatever order a team's two players are listed in. */
const key = (t: Teams) => [t.teamA, t.teamB].map((x) => [...x].sort().join('+')).join(' v ')

/** The courts whose end puts a new game on: every busy one but those closing. */
const openGames = (s: Session) => s.games.filter((g) => g.status === 'playing' && !s.closing?.includes(g.court))

/** Every game that could go on next, over each court that could end and each way it could: null where none starts. */
function outcomes(s: Session): (Teams | null)[] {
  return openGames(s).flatMap((g) =>
    EVERY_END.map((how) => {
      const started = onCourt(finish(s, g, how), g.court)
      return started ? { teamA: started.teamA, teamB: started.teamB } : null
    }),
  )
}

const freeCourt = (s: Session) => Array.from({ length: s.courts }, (_, i) => i + 1).some((c) => !s.closed?.includes(c) && !onCourt(s, c))
/** The open courts that aren't closing: any of them can be closed while another stays (T10.8). */
const staying = (s: Session) => openCourts(s).filter((c) => !s.closing?.includes(c))

/** What the board can promise: the one game that starts in every case, or null. */
function expected(s: Session): string | null {
  if (s.line.length < perCourt(s) || freeCourt(s)) return null
  const all = outcomes(s)
  if (all.length === 0 || all.some((t) => t === null)) return null
  const keys = new Set(all.map((t) => key(t!)))
  return keys.size === 1 ? [...keys][0] : null
}

/** Mexicano (T10.6c): every end gives the same two teams, but not always the same one as team A. Either answer will do. */
function onlySidesDiffer(s: Session): boolean {
  if (s.line.length < perCourt(s) || freeCourt(s)) return false
  const all = outcomes(s)
  const either = new Set(all.map((t) => t && key(t).split(' v ').sort().join(' v ')))
  return s.format === 'mexicano' && all.length > 0 && !either.has(null) && either.size === 1 && expected(s) === null
}

/** A small seeded generator, so a failure repeats. */
function rng(seed: number) {
  let x = seed
  return () => {
    x = (x + 0x6d2b79f5) | 0
    let t = Math.imul(x ^ (x >>> 15), 1 | x)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Setup {
  format: Format
  play?: Play
  scoring?: Scoring
  /** How many locked pairs from the top of the list; 'all' pairs everyone. */
  pairs?: number | 'all'
}

/** Walks many sessions, checking `nextGame` before every result. Returns how often a game was promised, and not. */
function sweep(setup: Setup, seeds = 12, steps = 14) {
  let known = 0
  let unknown = 0
  for (let seed = 1; seed <= seeds; seed++) {
    const next = rng(seed)
    const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]
    const courts = 1 + Math.floor(next() * 3)
    const per = setup.play === 'singles' ? 2 : 4
    const extra = 1 + Math.floor(next() * (per * 2 + 1))
    let count = Math.min(NAMES.length, courts * per + extra)
    if (setup.pairs === 'all') count -= count % 2
    const pairCount = setup.pairs === 'all' ? count / 2 : (setup.pairs ?? 0)
    const locks = Array.from({ length: pairCount }, (_, i): [string, string] => [NAMES[i * 2], NAMES[i * 2 + 1]])
    const levelled = setup.format === 'skill-groups' || setup.format === 'mexicano'
    let s = fillCourts(
      createSession({
        format: setup.format,
        courts,
        names: NAMES.slice(0, count).map((name, i) => ({ name, ...(levelled && i % 5 !== 4 ? { level: (1 + Math.floor(next() * 3)) as Level } : {}) })),
        ...(setup.play ? { play: setup.play } : {}),
        ...(setup.scoring ? { scoring: setup.scoring } : {}),
        ...(locks.length ? { locks } : {}),
      }),
    )
    for (let step = 0; step < steps; step++) {
      const want = expected(s)
      const got = nextGame(s)
      const label = `${setup.format}, seed ${seed}, step ${step}: line ${names(s, s.line).join(', ')}`
      if (!onlySidesDiffer(s)) expect(got && key(got), label).toBe(want)
      if (want === null) unknown++
      else known++
      // Then something happens on the board: mostly a result, now and then a break, a fixed match or a closing court.
      const r = next()
      if (r < 0.12 && s.line.length > 0) s = fillCourts(timeOut(s, pick(s.line)))
      else if (r < 0.22 && s.players.some((p) => p.status === 'out')) s = fillCourts(backInLine(s, pick(s.players.filter((p) => p.status === 'out')).id))
      else if (r < 0.32 && matchesOffered(s.format) && !locks.length && matchCandidates(s).length >= per) {
        const four = matchCandidates(s).slice(-per).flat()
        s = fillCourts(addMatch(s, four.slice(0, per / 2) as Team, four.slice(per / 2) as Team))
      } else if (r < 0.37 && staying(s).length > 1) s = closeCourt(s, pick(staying(s)))
      else {
        const busy = s.games.filter((g) => g.status === 'playing')
        if (busy.length > 0) s = finish(s, pick(busy), pick(HOWS))
      }
    }
  }
  return { known, unknown }
}

const start = (format: Format, courts: number, count: number, more: Partial<Parameters<typeof createSession>[0]> = {}) =>
  fillCourts(createSession({ format, courts, names: NAMES.slice(0, count), ...more }))

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o as object)) deepFreeze(v)
  }
  return o
}

// ---------- it matches the game that then starts ----------

describe('nextGame is the game that then starts, whichever court ends and however (T10.3a)', () => {
  it.each<[string, Setup]>([
    ['Fair rotation', { format: 'fair' }],
    ['Fair rotation with locked pairs', { format: 'fair', pairs: 2 }],
    ['Fair rotation, singles', { format: 'fair', play: 'singles' }],
    ['Fair rotation, Winner only', { format: 'fair', scoring: 'winner' }],
    ['Skill groups', { format: 'skill-groups' }],
    ['Skill groups with locked pairs', { format: 'skill-groups', pairs: 2 }],
    ['Skill groups, singles', { format: 'skill-groups', play: 'singles' }],
    ['Winners vs Losers', { format: 'winners-losers' }],
    ['Winners vs Losers, Winner only', { format: 'winners-losers', scoring: 'winner' }],
    ['Winners vs Losers, singles', { format: 'winners-losers', play: 'singles' }],
    ['Round Robin', { format: 'round-robin' }],
    ['Round Robin in pairs', { format: 'round-robin', pairs: 'all' }],
    ['Round Robin, singles', { format: 'round-robin', play: 'singles' }],
    ['Americano (T10.6c)', { format: 'americano' }],
    ['Americano, singles (T10.6c)', { format: 'americano', play: 'singles' }],
    ['Mexicano (T10.6c)', { format: 'mexicano' }],
    ['Mexicano, singles (T10.6c)', { format: 'mexicano', play: 'singles' }],
    ['Mexicano, Winner only (T10.6c)', { format: 'mexicano', scoring: 'winner' }],
  ])('%s', (_, setup) => {
    // Mexicano's teams follow the points, so its rarer cases need a longer walk.
    const { known, unknown } = sweep(setup, setup.format === 'mexicano' ? 60 : 12)
    // Both answers came up, so the walk tested each.
    expect(known, 'games promised').toBeGreaterThan(0)
    expect(unknown, 'games not settled').toBeGreaterThan(0)
  }, 30_000)
})

// ---------- by hand ----------

describe('nextGame, examples (T10.3a)', () => {
  it('Fair rotation, 1 court, 8 players: Eli & Gus against Fay & Hal, 1 and 3 against 2 and 4', () => {
    const s = start('fair', 1, 8)
    expect(named(s, nextGame(s))).toEqual([['Eli', 'Gus'], ['Fay', 'Hal']])
  })

  it('names the front four only: with 12 players the last four don’t change it', () => {
    const s = start('fair', 1, 12)
    expect(named(s, nextGame(s))).toEqual([['Eli', 'Gus'], ['Fay', 'Hal']])
  })

  it('a locked pair at the front plays as a team', () => {
    const s = start('fair', 1, 8, { locks: [['Eli', 'Fay']] })
    expect(named(s, nextGame(s))).toEqual([['Eli', 'Fay'], ['Gus', 'Hal']])
  })

  it('a fixed match at the front plays with its teams as picked', () => {
    const base = start('fair', 1, 8)
    const s = addMatch(base, team(base, ['Eli', 'Hal']), team(base, ['Fay', 'Gus']))
    expect(named(s, nextGame(s))).toEqual([['Eli', 'Hal'], ['Fay', 'Gus']])
  })

  it('singles: the first two in line', () => {
    const s = start('fair', 1, 5, { play: 'singles' })
    expect(named(s, nextGame(s))).toEqual([['Cy'], ['Dee']])
  })

  it('12 busy courts: the same game whichever of them ends', () => {
    // 52 players: 48 on court, the last four waiting.
    const many = Array.from({ length: 52 }, (_, i) => `Player ${i + 1}`)
    const s = fillCourts(createSession({ format: 'fair', courts: 12, names: many }))
    expect(named(s, nextGame(s))).toEqual([['Player 49', 'Player 51'], ['Player 50', 'Player 52']])
  })

  it('changes nothing in the session it is given', () => {
    const s = start('fair', 2, 13)
    const before = structuredClone(s)
    expect(nextGame(deepFreeze(s))).not.toBeNull()
    expect(s).toEqual(before)
  })
})

describe('nextGame in Americano and Mexicano (T10.6c)', () => {
  /** 1 court, 8 players: Ana to Dee on court, Eli to Hal waiting with these levels. */
  const mexicano = (levels: Level[]) =>
    fillCourts(
      createSession({ format: 'mexicano', courts: 1, names: NAMES.slice(0, 8).map((name, i) => (i < 4 ? name : { name, level: levels[i - 4] })) }),
    )

  it('Americano: the four who have waited longest, in the teams that then go on', () => {
    const s = start('americano', 1, 12)
    const next = nextGame(s)
    expect([...named(s, next)!.flat()].sort()).toEqual(['Eli', 'Fay', 'Gus', 'Hal'])
    for (const how of HOWS) expect(key(onCourt(finish(s, onCourt(s, 1)!, how), 1)!), how).toBe(key(next!))
  })

  it('Mexicano: 1 and 4 against 2 and 3 of those who go on', () => {
    const s = start('mexicano', 1, 12)
    expect(named(s, nextGame(s))).toEqual([['Eli', 'Hal'], ['Fay', 'Gus']])
  })

  it('singles: the next two', () => {
    for (const format of ['americano', 'mexicano'] as const) {
      const s = start(format, 1, 5, { play: 'singles' })
      expect(named(s, nextGame(s))!.flat(), format).toEqual(['Cy', 'Dee'])
    }
  })

  it('late arrivals with fewer turns are named, not those ahead of them in the line', () => {
    let s = finish(start('americano', 1, 8), onCourt(start('americano', 1, 8), 1)!, 'A')
    s = addPlayers(s, ['Wes', 'Xi', 'Yan', 'Zed'])
    expect([...named(s, nextGame(s))!.flat()].sort()).toEqual(['Wes', 'Xi', 'Yan', 'Zed'])
  })

  it('Mexicano is null while the first score could change the teams: by level with no score, by line order with one', () => {
    // Skipped, by level: Fay, Gus, Hal, Eli. Scored, nobody waiting has a place yet, so by line order: Eli, Fay, Gus, Hal.
    const s = mexicano([1, 3, 2, 2])
    expect(new Set(outcomes(s).map((t) => key(t!))).size).toBe(2)
    expect(nextGame(s)).toBeNull()
  })

  it('Mexicano: the same two teams are the same game, whoever is listed first in a team', () => {
    // By level Hal, Fay, Gus, Eli; by line order Eli, Fay, Gus, Hal: Eli & Hal against Fay & Gus both ways.
    const s = mexicano([1, 2, 2, 3])
    const next = named(s, nextGame(s))
    expect(next?.map((t) => [...t].sort())).toEqual([['Eli', 'Hal'], ['Fay', 'Gus']])
  })

  it('null with too few waiting, though the players who come off will fill the court', () => {
    for (const format of ['americano', 'mexicano'] as const) {
      expect(nextGame(start(format, 1, 7)), format).toBeNull()
      expect(nextGame(start(format, 2, 8)), format).toBeNull()
    }
  })
})

describe('nextGame is null when the line doesn’t settle it (T10.3a)', () => {
  it('in Winners stay, however many are waiting', () => {
    const s = start('winners-split', 1, 12)
    expect(onCourt(s, 1)).toBeDefined()
    expect(nextGame(s)).toBeNull()
  })

  it('with too few waiting: 3 in doubles, 1 in singles', () => {
    expect(nextGame(start('fair', 1, 7))).toBeNull()
    expect(nextGame(start('fair', 1, 3, { play: 'singles' }))).toBeNull()
  })

  it('with a free court', () => {
    // Round Robin leaves a court free when no game of new partners can be made from the line; here the fill is held back.
    const s = { ...start('fair', 1, 8), courts: 2 }
    expect(onCourt(s, 2)).toBeUndefined()
    expect(nextGame(s)).toBeNull()
  })

  it('with nothing on court', () => {
    expect(nextGame(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 8) }))).toBeNull()
  })

  it('Winners vs Losers, when who wins decides who plays next', () => {
    // Found by playing it out: whenever two ends give two different games, nothing is promised.
    let seen = 0
    for (let seed = 1; seed <= 40; seed++) {
      const next = rng(seed)
      let s = start('winners-losers', 2, 12)
      for (let step = 0; step < 10; step++) {
        const all = outcomes(s).map((t) => (t ? key(t) : null))
        if (new Set(all).size > 1) {
          seen++
          expect(nextGame(s), `seed ${seed}, step ${step}`).toBeNull()
        }
        const busy = s.games.filter((g) => g.status === 'playing')
        s = finish(s, busy[Math.floor(next() * busy.length)], next() < 0.5 ? 'A' : 'B')
      }
    }
    expect(seen, 'the case came up').toBeGreaterThan(0)
  })
})

describe('nextGame and a closing court (T10.3a)', () => {
  it('the closing court doesn’t count: the game is the one that starts when the other court ends', () => {
    const s = closeCourt(start('fair', 2, 12), 2)
    expect(s.closing).toEqual([2])
    expect(named(s, nextGame(s))).toEqual([['Ida', 'Kit'], ['Jo', 'Lu']])
    // And that is what starts, with court 2 still closing.
    const after = finish(s, onCourt(s, 1)!, 'B')
    const started = onCourt(after, 1)!
    expect([names(after, started.teamA), names(after, started.teamB)]).toEqual([['Ida', 'Kit'], ['Jo', 'Lu']])
  })

  it('Court 1 closing, or closed, doesn’t count either: the game is the one that starts when court 2 ends (T10.8)', () => {
    const closing = closeCourt(start('fair', 2, 12), 1)
    expect(named(closing, nextGame(closing))).toEqual([['Ida', 'Kit'], ['Jo', 'Lu']])
    const closed = finish(closing, onCourt(closing, 1)!, 'A')
    expect(closed.closed).toEqual([1])
    // A closed court isn't a free one: the next game is still known.
    expect(named(closed, nextGame(closed))).toEqual([['Ida', 'Kit'], ['Jo', 'Lu']])
    const started = onCourt(finish(closed, onCourt(closed, 2)!, 'skip'), 2)!
    expect([names(closed, started.teamA), names(closed, started.teamB)]).toEqual([['Ida', 'Kit'], ['Jo', 'Lu']])
  })

  it('two of three courts closing: only the one that stays counts (T10.8)', () => {
    const s = closeCourt(closeCourt(start('fair', 3, 16), 1), 3)
    expect(s.closing).toEqual([1, 3])
    const next = nextGame(s)
    expect(next).not.toBeNull()
    const started = onCourt(finish(s, onCourt(s, 2)!, 'A'), 2)!
    expect(key(next!)).toBe(key(started))
  })
})
