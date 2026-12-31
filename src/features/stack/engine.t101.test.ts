// T10.1 Fair rotation mixes partners (TASKS.md Milestone 10; SPEC §4 "Fair rotation", "Skill groups", "Saving"; SPEC §6
// rows of 2026-12-23).
// The partner rule (user, 2026-12-23): four solos taking a court are split, of the three ways, the one whose partners
// have played together the fewest times this session (summed over both teams; cancelled games don't count); ties go to
// 1 & 3 against 2 & 4, then 1 & 4 against 2 & 3, then 1 & 2 against 3 & 4. Each team lists its players in line order and
// team A holds the first in line. After the game those four go back in the order they stood in line, a replaced
// player's spot going to whoever came in. Pairs, fixed matches and singles are unchanged.
//
// Plan names: `Game.order?: string[]` (the four player ids as they stood in line), set only when that isn't A1, B1, A2,
// B2; saved from version 5 (versions 5 and 6 since T10.2); in the live snapshot for another host only (T12.4).
//
// A playing game's partners also count, but the engine can't show it: both would have to be waiting at the same time.
import { describe, expect, it } from 'vitest'
import {
  addMatch,
  addPlayers,
  backInLine,
  createSession,
  deserialize,
  fillCourts,
  recordScore,
  removePlayer,
  replacePlayer,
  serialize,
  skipGame,
  timeOut,
} from './engine'
import { buildSnapshot, sessionFromSnapshot } from './live/snapshot'
import type { Format, Game, GameStatus, Session } from './types'

// ---------- helpers ----------

const NAMES = [
  'Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo',
  'Kit', 'Lu', 'Mo', 'Ned', 'Oli', 'Pia', 'Quin', 'Ray', 'Sol', 'Tess',
]

const idOf = (s: Session, name: string) => {
  const p = s.players.find((x) => x.name === name)
  if (!p) throw new Error(`no player ${name}`)
  return p.id
}
const names = (s: Session, ids: readonly string[]) => ids.map((id) => s.players.find((p) => p.id === id)!.name)
const line = (s: Session) => names(s, s.line)

const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
const playersOf = (g: Game) => [...g.teamA, ...g.teamB]
const onCourt = (s: Session, court = 1): Game => {
  const g = playing(s).find((x) => x.court === court)
  if (!g) throw new Error(`nothing on court ${court}`)
  return g
}
/** The teams on a court as names, exactly as listed: [team A, team B]. */
const teams = (s: Session, court = 1) => [names(s, onCourt(s, court).teamA), names(s, onCourt(s, court).teamB)]
/** A game's saved order as names, or undefined when it has none. */
const orderOf = (s: Session, g: Game) => (g.order ? names(s, g.order) : undefined)

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o as object)) deepFreeze(v)
  }
  return o
}

type Past = [a: string, b: string, status?: GameStatus]

/**
 * The session with earlier games in which these two were partners, on team A and team B by turns. Their opponents are
 * always the last two players, so no other partnership of the players at the front is touched.
 */
function withPast(s: Session, past: Past[]): Session {
  const fillers = s.players.slice(-2).map((p) => p.id) as [string, string]
  const games = past.map(([a, b, status = 'scored'], i): Game => {
    const two: [string, string] = i % 2 === 0 ? [idOf(s, a), idOf(s, b)] : [idOf(s, b), idOf(s, a)]
    return {
      id: `g${i + 1}`,
      court: 1,
      teamA: i % 2 === 0 ? two : fillers,
      teamB: i % 2 === 0 ? fillers : two,
      status,
      ...(status === 'scored' ? { scoreA: 11, scoreB: 5 } : {}),
    }
  })
  return { ...s, games }
}

/** Fair rotation, 1 court, six solos (Ana, Ben, Cy, Dee at the front, then Eli, Fay) with these earlier partners. */
const sixAfter = (past: Past[]) => fillCourts(withPast(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 6) }), past))

/** Ana & Dee against Ben & Cy on court 1 (Ana & Cy were partners before), who stood Ana, Ben, Cy, Dee; Eli, Fay wait. */
function reordered(): Session {
  const s = sixAfter([['Ana', 'Cy']])
  expect(teams(s)).toEqual([['Ana', 'Dee'], ['Ben', 'Cy']])
  expect(line(s)).toEqual(['Eli', 'Fay'])
  return s
}

const end = (s: Session, how: 'A' | 'B' | 'skip', court = 1): Session => {
  const { id } = onCourt(s, court)
  return how === 'skip' ? skipGame(s, id) : recordScore(s, id, how === 'A' ? 11 : 6, how === 'A' ? 6 : 11)
}

// ---------- the partner rule ----------

describe('the partner rule: four solos get the least-repeated partners', () => {
  const FIRST = [['Ana', 'Cy'], ['Ben', 'Dee']] // 1 & 3 against 2 & 4
  const SECOND = [['Ana', 'Dee'], ['Ben', 'Cy']] // 1 & 4 against 2 & 3
  const THIRD = [['Ana', 'Ben'], ['Cy', 'Dee']] // 1 & 2 against 3 & 4

  it.each<[string, Past[], string[][]]>([
    ['nobody has partnered anyone: 1 & 3 against 2 & 4', [], FIRST],
    ['1 & 3 were partners: the other two ways tie, so 1 & 4 against 2 & 3', [['Ana', 'Cy']], SECOND],
    ["2 & 4 were partners: team B's partners count too", [['Ben', 'Dee']], SECOND],
    ['1 & 3 and 1 & 4 were partners: 1 & 2 against 3 & 4', [['Ana', 'Cy'], ['Ana', 'Dee']], THIRD],
    ['2 & 4 and 2 & 3 were partners: 1 & 2 against 3 & 4', [['Ben', 'Dee'], ['Ben', 'Cy']], THIRD],
    ['only 1 & 2 were partners: the first way ties with the second and wins', [['Ana', 'Ben']], FIRST],
    ['all three ways repeat once: 1 & 3 against 2 & 4 again', [['Ana', 'Cy'], ['Ana', 'Dee'], ['Cy', 'Dee']], FIRST],
    [
      'every way repeats: the fewest times, not only never, decides',
      [['Ana', 'Cy'], ['Ana', 'Cy'], ['Ana', 'Cy'], ['Ben', 'Cy'], ['Ben', 'Cy'], ['Cy', 'Dee']],
      THIRD,
    ],
    [
      'both teams are summed: 2 + 0 ties with 1 + 1, so the tie order decides',
      [['Ana', 'Cy'], ['Ana', 'Cy'], ['Ana', 'Dee'], ['Ben', 'Cy'], ['Ana', 'Ben'], ['Ana', 'Ben'], ['Cy', 'Dee']],
      FIRST,
    ],
    [
      'both teams are summed: 1 + 1 is more than 1 + 0',
      [['Ana', 'Cy'], ['Ben', 'Dee'], ['Ana', 'Dee'], ['Ana', 'Ben'], ['Cy', 'Dee']],
      SECOND,
    ],
  ])('%s', (_label, past, expected) => {
    expect(teams(sixAfter(past))).toEqual(expected)
  })

  it('a skipped game counts as playing together', () => {
    expect(teams(sixAfter([['Ana', 'Cy', 'skipped']]))).toEqual(SECOND)
  })

  it("a cancelled game doesn't count", () => {
    expect(teams(sixAfter([['Ana', 'Cy', 'cancelled'], ['Ben', 'Dee', 'cancelled']]))).toEqual(FIRST)
    // Next to a game that does count, the cancelled ones still add nothing.
    expect(teams(sixAfter([['Ana', 'Cy'], ['Ana', 'Dee', 'cancelled'], ['Ben', 'Cy', 'cancelled']]))).toEqual(SECOND)
  })

  it('partners from a fixed match count, and the match itself goes on as picked and back as A1, B1, A2, B2', () => {
    let s = createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 4) })
    s = fillCourts(addMatch(s, [idOf(s, 'Ana'), idOf(s, 'Ben')], [idOf(s, 'Cy'), idOf(s, 'Dee')]))
    expect(teams(s)).toEqual([['Ana', 'Ben'], ['Cy', 'Dee']])
    s = end(s, 'A')
    expect(line(s)).toEqual(['Ana', 'Cy', 'Ben', 'Dee'])
    // 1 & 3 are Ana & Ben, partners in the match: 1 & 4 against 2 & 3.
    expect(teams(fillCourts(s))).toEqual([['Ana', 'Dee'], ['Cy', 'Ben']])
  })
})

// ---------- wherever four solos are teamed from the line ----------

describe('the rule applies in every format that teams four solos from the line (user, 2026-12-23)', () => {
  it.each<Format>(['fair', 'skill-groups', 'winners-losers'])(
    '%s: the same four play three different splits, then start over, and always go back as they stood',
    (format) => {
      let s = createSession({ format, courts: 1, names: NAMES.slice(0, 4) })
      const splits = [
        [['Ana', 'Cy'], ['Ben', 'Dee']],
        [['Ana', 'Dee'], ['Ben', 'Cy']],
        [['Ana', 'Ben'], ['Cy', 'Dee']],
        [['Ana', 'Cy'], ['Ben', 'Dee']],
        [['Ana', 'Dee'], ['Ben', 'Cy']],
      ]
      const ends = ['A', 'B', 'skip', 'A', 'A'] as const
      splits.forEach((split, i) => {
        s = fillCourts(s)
        expect(teams(s), `game ${i + 1}`).toEqual(split)
        s = end(s, ends[i])
        expect(line(s), `after game ${i + 1}`).toEqual(['Ana', 'Ben', 'Cy', 'Dee'])
      })
    },
  )

  it('Skill groups: the four of the group, passing over other levels, are split by the rule and go back in line order', () => {
    const levels = [3, 1, 3, 3, 3, 1] as const
    let s = createSession({ format: 'skill-groups', courts: 1, names: NAMES.slice(0, 6).map((name, i) => ({ name, level: levels[i] })) })
    s = addPlayers(s, ['Gus', 'Hal'])
    s = fillCourts(withPast(s, [['Ana', 'Dee']]))
    // The group is Ana, Cy, Dee, Eli (level 3); 1 & 3 of it, Ana & Dee, were partners.
    expect(teams(s)).toEqual([['Ana', 'Eli'], ['Cy', 'Dee']])
    expect(line(s)).toEqual(['Ben', 'Fay', 'Gus', 'Hal'])
    expect(line(end(s, 'B'))).toEqual(['Ben', 'Fay', 'Gus', 'Hal', 'Ana', 'Cy', 'Dee', 'Eli'])
  })

  it("Winners stay: a court's first game follows the rule", () => {
    const s = withPast(createSession({ format: 'winners-split', courts: 1, names: NAMES.slice(0, 6) }), [['Ana', 'Cy', 'skipped']])
    expect(teams(fillCourts(s))).toEqual([['Ana', 'Dee'], ['Ben', 'Cy']])
  })

  it("Winners stay: a refill after 2 wins in a row follows the rule; the winners' own split doesn't change", () => {
    let s = fillCourts(createSession({ format: 'winners-split', courts: 1, names: NAMES.slice(0, 4) }))
    expect(teams(s)).toEqual([['Ana', 'Cy'], ['Ben', 'Dee']])
    s = end(s, 'A')
    // Winner 1 + next 1 against winner 2 + next 2, as before.
    expect(teams(s)).toEqual([['Ana', 'Ben'], ['Cy', 'Dee']])
    expect(onCourt(s)).not.toHaveProperty('order')
    s = end(s, 'A')
    // Ana's second win in a row: all four go off, losers first.
    expect(line(s)).toEqual(['Cy', 'Dee', 'Ana', 'Ben'])
    s = fillCourts(s)
    // Cy & Ana, Dee & Ben, Cy & Dee and Ana & Ben have been partners; Cy & Ben and Dee & Ana haven't.
    expect(teams(s)).toEqual([['Cy', 'Ben'], ['Dee', 'Ana']])
    // A skipped game sends all four back in the order they stood.
    expect(line(end(s, 'skip'))).toEqual(['Cy', 'Dee', 'Ana', 'Ben'])
  })
})

// ---------- going back in the order they stood ----------

describe('after the game the four go back in the order they stood in line (user, 2026-12-23)', () => {
  it.each(['A', 'B', 'skip'] as const)('1 & 4 against 2 & 3, ended with %s: Ana, Ben, Cy, Dee, not A1, B1, A2, B2', (how) => {
    expect(line(end(reordered(), how))).toEqual(['Eli', 'Fay', 'Ana', 'Ben', 'Cy', 'Dee'])
  })

  it('1 & 2 against 3 & 4 goes back the same way', () => {
    const s = sixAfter([['Ana', 'Cy'], ['Ana', 'Dee']])
    expect(teams(s)).toEqual([['Ana', 'Ben'], ['Cy', 'Dee']])
    expect(line(end(s, 'A'))).toEqual(['Eli', 'Fay', 'Ana', 'Ben', 'Cy', 'Dee'])
  })

  it("the game keeps the order in `order`, only when it isn't A1, B1, A2, B2", () => {
    expect(onCourt(sixAfter([]))).not.toHaveProperty('order')
    const second = reordered()
    expect(orderOf(second, onCourt(second))).toEqual(['Ana', 'Ben', 'Cy', 'Dee'])
    const third = sixAfter([['Ana', 'Cy'], ['Ana', 'Dee']])
    expect(orderOf(third, onCourt(third))).toEqual(['Ana', 'Ben', 'Cy', 'Dee'])
  })

  it('removing a player on court sends the other three to the front in the order they stood', () => {
    const s = reordered()
    const next = removePlayer(s, idOf(s, 'Ben'))
    expect(line(next)).toEqual(['Ana', 'Cy', 'Dee', 'Eli', 'Fay'])
  })

  it('whoever comes in for a player on court takes their spot in the order', () => {
    const s = reordered()
    const next = replacePlayer(s, onCourt(s).id, idOf(s, 'Cy'), undefined, 'out')
    expect(teams(next)).toEqual([['Ana', 'Dee'], ['Ben', 'Eli']])
    expect(orderOf(next, onCourt(next))).toEqual(['Ana', 'Ben', 'Eli', 'Dee'])
    expect(line(end(next, 'A'))).toEqual(['Fay', 'Ana', 'Ben', 'Eli', 'Dee'])
    expect(line(removePlayer(next, idOf(next, 'Ana')))).toEqual(['Ben', 'Eli', 'Dee', 'Fay'])
  })

  it('two replacements, the first player coming back in for another: each spot goes to whoever is in it', () => {
    let s = reordered()
    const { id } = onCourt(s)
    s = replacePlayer(s, id, idOf(s, 'Cy'), undefined, 'front')
    expect(line(s)).toEqual(['Cy', 'Fay'])
    s = replacePlayer(s, id, idOf(s, 'Dee'), idOf(s, 'Cy'), 'out')
    expect(teams(s)).toEqual([['Ana', 'Cy'], ['Ben', 'Eli']])
    expect(line(end(s, 'B'))).toEqual(['Fay', 'Ana', 'Ben', 'Eli', 'Cy'])
  })

  it('a replacement in a game with no saved order works as before and adds none', () => {
    const s = sixAfter([])
    const next = replacePlayer(s, onCourt(s).id, idOf(s, 'Cy'), undefined, 'out')
    expect(teams(next)).toEqual([['Ana', 'Eli'], ['Ben', 'Dee']])
    expect(onCourt(next)).not.toHaveProperty('order')
    expect(line(end(next, 'A'))).toEqual(['Fay', 'Ana', 'Ben', 'Eli', 'Dee'])
  })

  it('no action changes the session it is given', () => {
    const s = deepFreeze(reordered())
    const { id } = onCourt(s)
    const next = deepFreeze(replacePlayer(s, id, idOf(s, 'Cy'), undefined, 'front'))
    deepFreeze(replacePlayer(next, id, idOf(next, 'Ana'), undefined, 'out'))
    deepFreeze(removePlayer(next, idOf(next, 'Ben')))
    deepFreeze(fillCourts(recordScore(next, id, 11, 3)))
    expect(orderOf(s, onCourt(s))).toEqual(['Ana', 'Ben', 'Cy', 'Dee'])
  })
})

// ---------- what doesn't change ----------

describe('pairs, fixed matches, singles, Americano, Mexicano and Round Robin are unchanged', () => {
  const often: Past[] = [['Ana', 'Ben'], ['Ana', 'Ben'], ['Ana', 'Ben']]

  it('a pair against two solos: the solos stay a team however often they partnered, and go back A1, the pair, A2', () => {
    let s = createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben'], pairs: [['Cy', 'Dee']] })
    s = fillCourts(withPast(addPlayers(s, ['Eli', 'Fay']), often))
    expect(teams(s)).toEqual([['Ana', 'Ben'], ['Cy', 'Dee']])
    expect(onCourt(s)).not.toHaveProperty('order')
    expect(line(end(s, 'A'))).toEqual(['Eli', 'Fay', 'Ana', 'Cy', 'Dee', 'Ben'])
  })

  it('two pairs play each other and go back pair A, then pair B', () => {
    let s = createSession({ format: 'fair', courts: 1, pairs: [['Ana', 'Ben'], ['Cy', 'Dee']] })
    s = fillCourts(withPast(addPlayers(s, ['Eli', 'Fay']), often))
    expect(teams(s)).toEqual([['Ana', 'Ben'], ['Cy', 'Dee']])
    expect(onCourt(s)).not.toHaveProperty('order')
    expect(line(end(s, 'B'))).toEqual(['Eli', 'Fay', 'Ana', 'Ben', 'Cy', 'Dee'])
  })

  it('a fixed match keeps its teams as picked, however often they partnered, and goes back A1, B1, A2, B2', () => {
    let s = withPast(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, 6) }), often)
    s = fillCourts(addMatch(s, [idOf(s, 'Ana'), idOf(s, 'Ben')], [idOf(s, 'Cy'), idOf(s, 'Dee')]))
    expect(teams(s)).toEqual([['Ana', 'Ben'], ['Cy', 'Dee']])
    expect(onCourt(s)).not.toHaveProperty('order')
    expect(line(end(s, 'A'))).toEqual(['Eli', 'Fay', 'Ana', 'Cy', 'Ben', 'Dee'])
  })

  it('singles: the next two play each other and go back A, then B', () => {
    let s = createSession({ format: 'fair', courts: 1, play: 'singles', names: NAMES.slice(0, 3) })
    for (const [a, b] of [['Ana', 'Ben'], ['Cy', 'Ana'], ['Ben', 'Cy'], ['Ana', 'Ben']]) {
      s = fillCourts(s)
      expect(teams(s)).toEqual([[a], [b]])
      expect(onCourt(s)).not.toHaveProperty('order')
      s = end(s, 'B')
      expect(line(s).slice(-2)).toEqual([a, b])
    }
  })

  it.each<Format>(['americano', 'mexicano', 'round-robin'])('%s: its games never carry an order', (format) => {
    let s = createSession({ format, courts: 2, names: NAMES.slice(0, 9) })
    for (let i = 0; i < 12; i++) {
      s = fillCourts(s)
      s = recordScore(s, playing(s)[0].id, 11, i % 9)
    }
    expect(s.games.length).toBeGreaterThanOrEqual(12)
    expect(s.games.filter((g) => 'order' in g)).toEqual([])
  })
})

// ---------- many games, next to the rule as it was ----------

/** A repeatable random number source (mulberry32). */
function random(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Fair rotation as it was before T10.1, for solos: the front four take each free court, lowest first, 1 & 3 against
 * 2 & 4, and go back A1, B1, A2, B2, which is the order they stood in.
 */
class OldRule {
  line: string[]
  readonly on = new Map<number, string[]>()
  readonly turns = new Map<string, number>()
  readonly partners = new Map<string, Set<string>>()
  readonly courts: number
  constructor(ids: string[], courts: number) {
    this.line = [...ids]
    this.courts = courts
    this.fill()
  }
  fill() {
    for (let c = 1; c <= this.courts; c++) if (!this.on.has(c) && this.line.length >= 4) this.on.set(c, this.line.splice(0, 4))
  }
  end(court: number) {
    const four = this.on.get(court)!
    this.on.delete(court)
    const [p1, p2, p3, p4] = four
    for (const [a, b] of [[p1, p3], [p2, p4]]) note(this.partners, a, b)
    for (const id of four) this.turns.set(id, (this.turns.get(id) ?? 0) + 1)
    this.line.push(...four)
  }
}

function note(partners: Map<string, Set<string>>, a: string, b: string) {
  for (const [x, y] of [[a, b], [b, a]]) partners.set(x, (partners.get(x) ?? new Set()).add(y))
}

/** Turns and partners per player over the session's finished games. */
function tally(s: Session) {
  const turns = new Map<string, number>()
  const partners = new Map<string, Set<string>>()
  for (const g of s.games) {
    if (g.status !== 'scored' && g.status !== 'skipped') continue
    for (const id of playersOf(g)) turns.set(id, (turns.get(id) ?? 0) + 1)
    for (const t of [g.teamA, g.teamB]) note(partners, t[0], t[1]!)
  }
  return { turns, partners }
}

/**
 * Plays `games` games of Fair rotation doubles next to the old rule, ending the courts in the order they started
 * (`seed` null) or in a random order. At every step the same four are on each court, the line is the same, and a game
 * carries an order exactly when its teams listed A1, B1, A2, B2 aren't the four as they stood. With `events`, someone
 * joins late, and someone takes a time out and comes back.
 */
function playBeside(n: number, courts: number, games: number, seed: number | null, events = false) {
  let s = fillCourts(createSession({ format: 'fair', courts, names: NAMES.slice(0, n) }))
  const old = new OldRule(s.players.map((p) => p.id), courts)
  const rand = seed === null ? () => 0 : random(seed)
  let resting: string | undefined
  for (let i = 0; i < games; i++) {
    if (events && i === 10) {
      s = addPlayers(s, ['Zed'])
      old.line.push(idOf(s, 'Zed'))
    }
    if (events && i === 20 && s.line.length > 0) {
      resting = s.line[0]
      s = timeOut(s, resting)
      old.line = old.line.filter((id) => id !== resting)
    }
    if (events && i === 30 && resting) {
      s = backInLine(s, resting)
      old.line.push(resting)
    }
    s = fillCourts(s)
    old.fill()
    const live = playing(s)
    const actual = { line: s.line, courts: live.map((g) => [g.court, [...playersOf(g)].sort()]).sort() }
    const before = { line: old.line, courts: [...old.on].map(([c, four]) => [c, [...four].sort()]).sort() }
    expect(actual, `step ${i}: the same players are on and waiting as before the change`).toEqual(before)
    for (const g of live) {
      const four = old.on.get(g.court)!
      const listed = [g.teamA[0], g.teamB[0], g.teamA[1], g.teamB[1]]
      expect(g.order, `step ${i}, ${g.id}`).toEqual(listed.join() === four.join() ? undefined : four)
    }
    const g = live[Math.floor(rand() * live.length)]
    old.end(g.court)
    s = i % 5 === 4 ? skipGame(s, g.id) : recordScore(s, g.id, i % 3 === 1 ? 4 : 11, i % 3 === 1 ? 11 : 7)
  }
  return { s, old, ...tally(s) }
}

/** Random orders in which every player gets at least 3 turns in 24 games, so 3 partners are possible. */
const SEEDS = [5, 6, 7, 8, 11, 13, 14, 15]

describe('12, 16 and 20 players over 24 games: every player has 3 different partners', () => {
  const LINEUPS = [[12, 2], [12, 3], [16, 3], [16, 4], [20, 4], [20, 5]] as const

  function expectThreeEach(n: number, courts: number, seed: number | null) {
    const { s, turns, partners } = playBeside(n, courts, 24, seed)
    for (const p of s.players) {
      expect(turns.get(p.id), `${p.name} has at least 3 turns (seed ${seed})`).toBeGreaterThanOrEqual(3)
      expect(partners.get(p.id)!.size, `${p.name}'s partners (seed ${seed})`).toBe(3)
    }
  }

  it.each(LINEUPS)('%i players on %i courts, courts finishing in order', (n, courts) => {
    expectThreeEach(n, courts, null)
  })

  it.each(LINEUPS)('%i players on %i courts, courts finishing in a random order', (n, courts) => {
    for (const seed of SEEDS) expectThreeEach(n, courts, seed)
  })
})

describe('14 players over 24 games: more partners than before the change', () => {
  it.each([1, 2, 3])('%i court(s), courts finishing in order: every player has more', (courts) => {
    const { s, partners, old } = playBeside(14, courts, 24, null)
    for (const p of s.players) {
      expect(old.partners.get(p.id)!.size, `${p.name} before`).toBe(2)
      expect(partners.get(p.id)!.size, `${p.name} now`).toBeGreaterThan(2)
    }
  })

  it.each([2, 3])('%i courts, courts finishing in a random order: more in all, and fewer for nobody', (courts) => {
    for (const seed of SEEDS) {
      const { s, partners, old } = playBeside(14, courts, 24, seed)
      const now = s.players.map((p) => partners.get(p.id)!.size)
      const before = s.players.map((p) => old.partners.get(p.id)!.size)
      const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
      expect(sum(now), `partners in all (seed ${seed})`).toBeGreaterThan(sum(before))
      now.forEach((k, i) => expect(k, `${s.players[i].name} (seed ${seed})`).toBeGreaterThanOrEqual(before[i]))
    }
  })
})

describe('turns played per player are the same as before the change', () => {
  const LINEUPS = [[5, 1], [8, 2], [9, 2], [10, 2], [12, 3], [14, 3], [17, 3], [18, 4]] as const

  it.each(LINEUPS)('%i players on %i court(s): in order, in random orders, and with a late arrival and a time out', (n, courts) => {
    for (const events of [false, true]) {
      for (const seed of [null, 1, 2, 3]) {
        const { s, turns, old } = playBeside(n, courts, 40, seed, events)
        const count = (m: Map<string, number>) => s.players.map((p) => [p.name, m.get(p.id) ?? 0])
        expect(count(turns), `seed ${seed}`).toEqual(count(old.turns))
      }
    }
  })
})

// ---------- saving ----------

describe('saving a game\'s order (SPEC §4 "Saving": versions 5 and 6)', () => {
  type Save = { version: number; session: Record<string, unknown> & { games: Record<string, unknown>[] } }
  const edit = (s: Session, change: (d: Save) => void) => {
    const d = JSON.parse(serialize(s)) as Save
    change(d)
    return deserialize(JSON.stringify(d))
  }
  const last = (d: Save) => d.session.games[d.session.games.length - 1]

  it('is written in version 6 (T10.2) and loads back equal; both sessions carry on the same', () => {
    const s = reordered()
    const d = JSON.parse(serialize(s)) as Save
    expect(d.version).toBe(6)
    expect(last(d).order).toEqual(['Ana', 'Ben', 'Cy', 'Dee'].map((n) => idOf(s, n)))
    let a = deserialize(serialize(s))!
    expect(a).toEqual(s)
    let b = s
    for (let i = 0; i < 6; i++) {
      a = fillCourts(end(a, i % 2 ? 'B' : 'A'))
      b = fillCourts(end(b, i % 2 ? 'B' : 'A'))
      expect(a).toEqual(b)
      expect(deserialize(serialize(a))).toEqual(a)
    }
  })

  it('a version 5 save with an order still loads, the order kept (T10.2)', () => {
    const s = reordered()
    expect(onCourt(s)).toHaveProperty('order')
    expect(edit(s, (d) => (d.version = 5))).toEqual(s)
  })

  it('loads after a replacement and after a removal', () => {
    const s = reordered()
    const swapped = replacePlayer(s, onCourt(s).id, idOf(s, 'Cy'), undefined, 'front')
    expect(deserialize(serialize(swapped))).toEqual(swapped)
    const removed = removePlayer(swapped, idOf(s, 'Ben'))
    expect(deserialize(serialize(removed))).toEqual(removed)
  })

  it("a game without one saves no order", () => {
    const d = JSON.parse(serialize(sixAfter([]))) as Save
    expect(d.session.games.filter((g) => 'order' in g)).toEqual([])
  })

  it('a version 5 save from before the change loads as it is and carries on, its games counting as partners', () => {
    // Fair rotation, 5 players, 1 court, saved by the old rule: game 1 Ana & Cy beat Ben & Dee; game 2 is on.
    const save = {
      version: 5,
      session: {
        title: 'Friday',
        play: 'doubles',
        format: 'fair',
        courts: 1,
        players: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'].map((name, i) => ({ id: `p${i + 1}`, name, status: name === 'Dee' ? 'waiting' : 'playing' })),
        line: ['p4'],
        games: [
          { id: 'g1', court: 1, teamA: ['p1', 'p3'], teamB: ['p2', 'p4'], status: 'scored', scoreA: 11, scoreB: 4 },
          { id: 'g2', court: 1, teamA: ['p5', 'p2'], teamB: ['p1', 'p3'], status: 'playing' },
        ],
      },
    }
    let s = deserialize(JSON.stringify(save))!
    expect(s).toEqual(save.session)
    s = end(s, 'A')
    expect(line(s)).toEqual(['Dee', 'Eli', 'Ana', 'Ben', 'Cy'])
    s = fillCourts(s)
    // Dee & Ben and Eli & Ben were partners, Dee & Eli and Ana & Ben never: 1 & 2 against 3 & 4.
    expect(teams(s)).toEqual([['Dee', 'Eli'], ['Ana', 'Ben']])
    expect(line(s)).toEqual(['Cy'])
  })

  it.each<[string, (g: Record<string, unknown>) => unknown]>([
    ['not a list', () => 'p1'],
    ['null', () => null],
    ['an object', () => ({})],
    ['empty', () => []],
    ['three of the four', (g) => (g.order as string[]).slice(0, 3)],
    ['the four and one more', (g) => [...(g.order as string[]), 'p5']],
    ['one player twice', (g) => [...(g.order as string[]).slice(0, 3), (g.order as string[])[0]]],
    ['the four with one twice', (g) => [...(g.order as string[]), (g.order as string[])[0]]],
    ['a player not in the game', (g) => [...(g.order as string[]).slice(0, 3), 'p5']],
    ['an unknown player', (g) => [...(g.order as string[]).slice(0, 3), 'p99']],
    ['not all ids', (g) => [...(g.order as string[]).slice(0, 3), 4]],
  ])('refuses an order that is %s', (_label, bad) => {
    const s = reordered()
    expect(edit(s, () => {}), 'the untouched save loads').toEqual(s)
    expect(edit(s, (d) => (last(d).order = bad(last(d))))).toBeNull()
  })

  it('refuses an order on a singles game', () => {
    const s = fillCourts(createSession({ format: 'fair', courts: 1, play: 'singles', names: NAMES.slice(0, 3) }))
    expect(edit(s, () => {})).toEqual(s)
    expect(edit(s, (d) => (last(d).order = ['p1', 'p2', 'p3', 'p3']))).toBeNull()
  })

  it.each<[number, (d: Save) => void]>([
    [4, () => {}],
    [3, () => {}],
    [2, (d) => (d.session.teams = 'open')],
    [
      1,
      (d) => {
        delete d.session.title
        delete d.session.play
      },
    ],
  ])('refuses an order in a version %i save', (version, change) => {
    const toVersion = (d: Save) => {
      d.version = version
      change(d)
    }
    const s = reordered()
    const without = (d: Save) => {
      toVersion(d)
      delete last(d).order
    }
    expect(edit(s, without), 'the same save without an order loads').not.toBeNull()
    expect(edit(s, toVersion)).toBeNull()
  })
})

describe('the live snapshot', () => {
  it('carries the order for another host, and the players’ board has none (T12.4)', () => {
    const s = reordered()
    expect(onCourt(s)).toHaveProperty('order')
    const snapshot = buildSnapshot(s)
    expect(snapshot.v).toBe(1)
    expect(snapshot.games.map((g) => g.order)).toEqual(s.games.map((g) => g.order))
    expect(sessionFromSnapshot(snapshot).games.filter((g) => 'order' in g)).toEqual([])
    expect(snapshot.games[snapshot.games.length - 1]).toMatchObject({ teamA: onCourt(s).teamA, teamB: onCourt(s).teamB })
  })
})
