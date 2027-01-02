// T10.6c Americano and Mexicano refill a court at once (TASKS.md Milestone 10; the user, 2026-12-23: "we should
// immediately fill it in"; SPEC §6 row of 2026-12-23, which replaces the rounds rule of 2026-11-12 and 2026-11-18).
// Do: "a court that finishes is refilled at once, as in the other formats, instead of waiting for every court. Who goes
// on: of those waiting, the four (two in singles) with the fewest turns, then line order. Americano gives them the
// partners they have had least and, over the courts filled together, the fewest repeat opponents; Mexicano plays 1 & 4
// against 2 & 3 by level before any score, then by the standings. When several courts are free at once (the start, a new
// court) they are filled together, as a round was. With nobody else waiting, the four who came off go back on with new
// partners." Acceptance: "both formats in singles and doubles: a court refills at once while others play, whoever has the
// fewest turns goes on first, no repeat partner or opponent when one can be avoided, nobody else waiting, too few to
// fill a court, a late arrival, a skipped game, a closing court, and undo" (undo: StackPage.t106c.test.tsx).
//
// Plan names: `fillCourts` as before; `picksByTurns(format)` in place of `isRoundFormat`. Since T10.8 (user, 2026-12-24)
// any court can close (`closeCourt`, `keepCourt`), and `addCourt` opens the lowest closed one first.
//
// What is a rule and what isn't: a turn is a scored or a skipped game. Teams are compared as sets of players, and in
// Americano also without which side is which. Where Americano has more than one equally good way to team four players,
// any of them will do.
import { describe, expect, it } from 'vitest'
import * as engine from './engine'
import {
  addCourt,
  addPlayers,
  backInLine,
  closeCourt,
  createSession,
  fillCourts,
  keepCourt,
  openCourts,
  picksByTurns,
  recordScore,
  removePlayer,
  skipGame,
  standings,
  timeOut,
  type NewPlayer,
} from './engine'
import type { Format, Game, Level, Play, Session, Team } from './types'

// ---------- helpers ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']
const LATE = ['Vic', 'Wes', 'Xi', 'Yan', 'Zed']

const BOTH: [Format, Play][] = [
  ['americano', 'doubles'],
  ['americano', 'singles'],
  ['mexicano', 'doubles'],
  ['mexicano', 'singles'],
]

const perCourt = (s: Pick<Session, 'play'>) => (s.play === 'singles' ? 2 : 4)
const size = (play: Play) => perCourt({ play })
const playing = (s: Session) => s.games.filter((g) => g.status === 'playing')
const on = (s: Session, court: number) => playing(s).find((g) => g.court === court)
const onCourt = (s: Session, court: number): Game => {
  const g = on(s, court)
  if (!g) throw new Error(`nothing on court ${court}`)
  return g
}
const playersOf = (g: Game) => [...g.teamA, ...g.teamB]
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const nameOf = (s: Session, id: string) => s.players.find((p) => p.id === id)!.name
const names = (s: Session, ids: readonly string[]) => ids.map((id) => nameOf(s, id))
const sorted = (xs: readonly string[]) => [...xs].sort()
const lineNames = (s: Session) => names(s, s.line)
/** Who is on a court, by name, whatever the teams. */
const four = (s: Session, court: number) => sorted(names(s, playersOf(onCourt(s, court))))
/** A court's teams by name: team A, then team B. */
const teams = (s: Session, court: number) => [onCourt(s, court).teamA, onCourt(s, court).teamB].map((t) => sorted(names(s, t)))
const pairKey = (a: string, b: string) => sorted([a, b]).join('|')

function start(format: Format, play: Play, courts: number, players: number | NewPlayer[]): Session {
  return fillCourts(createSession({ format, play, courts, names: typeof players === 'number' ? NAMES.slice(0, players) : players }))
}

type How = 'A' | 'B' | 'skip'
/** Ends the game on a court without filling anything yet. */
const end = (s: Session, court: number, how: How = 'A', loser = 5) => {
  const { id } = onCourt(s, court)
  return how === 'skip' ? skipGame(s, id) : recordScore(s, id, how === 'A' ? 11 : loser, how === 'A' ? loser : 11)
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o as object)) deepFreeze(v)
  }
  return o
}

// ---------- the rule, restated ----------

const finished = (s: Session) => s.games.filter((g) => g.status === 'scored' || g.status === 'skipped')
const turnsOf = (s: Session, id: string) => finished(s).filter((g) => playersOf(g).includes(id)).length

/** Every way to take `k` of a list, in list order. */
function takes<T>(list: readonly T[], k: number): T[][] {
  if (k === 0) return [[]]
  return list.flatMap((x, i) => takes(list.slice(i + 1), k - 1).map((rest) => [x, ...rest]))
}

/** The fewest repeats one court's players can have: partners in doubles, opponents in singles. */
function courtRepeats(s: Session, ids: string[]): number {
  return ids.length === 2 ? history(s).opposed(ids[0], ids[1]) : fewestRepeats(s, ids)[0]
}

/**
 * Who goes on and where: every free court (not a closed one, T10.8) there are players for, the fewest turns first, then
 * line order. In Americano, players level on turns go by the fewest repeats between them before line order (user,
 * 2027-01-02); when exactly one more courtful of them is left, its repeats count too. This is for one court; courts
 * filled together are held to `fillAndCheck`'s own checks.
 */
function goingOn(s: Session): { courts: number[]; ids: string[] } {
  const n = perCourt(s)
  const free = Array.from({ length: s.courts }, (_, i) => i + 1).filter((c) => !s.closed?.includes(c) && !on(s, c))
  const courts = free.slice(0, Math.floor(s.line.length / n))
  const ranked = [...s.line].sort((a, b) => turnsOf(s, a) - turnsOf(s, b) || s.line.indexOf(a) - s.line.indexOf(b))
  const ids = ranked.slice(0, courts.length * n)
  if (s.format !== 'americano' || courts.length !== 1) return { courts, ids }
  const last = turnsOf(s, ids[n - 1])
  const sure = ranked.filter((id) => turnsOf(s, id) < last)
  const level = ranked.filter((id) => turnsOf(s, id) === last)
  const [best] = takes(level, n - sure.length)
    .map((picks) => {
      const left = level.filter((id) => !picks.includes(id))
      return {
        ids: [...sure, ...picks],
        repeats: courtRepeats(s, [...sure, ...picks]) + (left.length === n ? courtRepeats(s, left) : 0),
        places: picks.reduce((sum, id) => sum + level.indexOf(id), 0),
      }
    })
    .sort((a, b) => a.repeats - b.repeats || a.places - b.places)
  return { courts, ids: best.ids }
}

/** Mexicano's teams for them: by level before any score, then by the standings, line order among equals. */
function mexicanoTeams(s: Session, ids: string[]): string[][][] {
  const place = new Map(standings(s).map((r) => [r.playerId, r.place]))
  const rank = s.games.some((g) => g.status === 'scored')
    ? (id: string) => place.get(id)!
    : (id: string) => -(s.players.find((p) => p.id === id)!.level ?? 2)
  const ordered = [...ids].sort((a, b) => rank(a) - rank(b) || s.line.indexOf(a) - s.line.indexOf(b))
  const n = perCourt(s)
  return Array.from({ length: ordered.length / n }, (_, k) => {
    const g = ordered.slice(k * n, k * n + n)
    return n === 2 ? [[g[0]], [g[1]]] : [sorted([g[0], g[3]]), sorted([g[1], g[2]])]
  })
}

/** How often each two have been partners, and opponents, in finished games. */
function history(s: Session) {
  const partners = new Map<string, number>()
  const opponents = new Map<string, number>()
  const add = (m: Map<string, number>, a: string, b: string) => m.set(pairKey(a, b), (m.get(pairKey(a, b)) ?? 0) + 1)
  for (const g of finished(s)) {
    for (const t of [g.teamA, g.teamB]) if (t.length === 2) add(partners, t[0], t[1])
    for (const a of g.teamA) for (const b of g.teamB) add(opponents, a, b)
  }
  return {
    partnered: (a: string, b: string) => partners.get(pairKey(a, b)) ?? 0,
    opposed: (a: string, b: string) => opponents.get(pairKey(a, b)) ?? 0,
  }
}

/** Repeat partners, then repeat opponents, of one doubles game. */
function repeats(s: Session, teamA: readonly string[], teamB: readonly string[]): [number, number] {
  const { partnered, opposed } = history(s)
  return [
    partnered(teamA[0], teamA[1]) + partnered(teamB[0], teamB[1]),
    teamA.reduce((sum, a) => sum + teamB.reduce((n, b) => n + opposed(a, b), 0), 0),
  ]
}

/** The fewest repeats four players can have: partners first, then opponents. */
function fewestRepeats(s: Session, [a, b, c, d]: string[]): [number, number] {
  return [
    repeats(s, [a, b], [c, d]),
    repeats(s, [a, c], [b, d]),
    repeats(s, [a, d], [b, c]),
  ].sort((x, y) => x[0] - y[0] || x[1] - y[1])[0]
}

/** Whether these players can be split into twos with no two that `met`. */
function canAvoid(ids: string[], met: (a: string, b: string) => number): boolean {
  if (ids.length === 0) return true
  const [first, ...rest] = ids
  return rest.some((other) => met(first, other) === 0 && canAvoid(rest.filter((x) => x !== other), met))
}

/** Fills the courts as the board does after every action, and holds the result to the rule. Returns the new games. */
function fillAndCheck(before: Session, label: string): { after: Session; started: Game[] } {
  const { courts, ids: front } = goingOn(before)
  const after = fillCourts(before)
  const started = after.games.slice(before.games.length)
  // Americano may mix courts filled together from further back (user, 2027-01-02): only among players level on turns,
  // and only when the players at the front can't all avoid a repeat.
  const mixes = before.format === 'americano' && courts.length > 1
  const ids = mixes ? started.flatMap(playersOf) : front
  if (mixes) {
    const { partnered, opposed } = history(before)
    const turns = (list: string[]) => list.map((id) => turnsOf(before, id)).sort((a, b) => a - b)
    expect(turns(ids), `${label}: the fewest turns go on`).toEqual(turns(front))
    if (canAvoid(front, before.play === 'singles' ? opposed : partnered))
      expect(sorted(names(before, ids)), `${label}: no repeat to avoid, so line order`).toEqual(sorted(names(before, front)))
  }
  // Nothing already there changes: ended games, and the games still on court.
  expect(after.games.slice(0, before.games.length), label).toEqual(before.games)
  expect(started.map((g) => [g.court, g.status]), `${label}: the courts filled, lowest first`).toEqual(courts.map((c) => [c, 'playing']))
  expect(sorted(names(after, started.flatMap(playersOf))), `${label}: who goes on`).toEqual(sorted(names(before, ids)))
  expect(after.line, `${label}: the rest keep their places`).toEqual(before.line.filter((id) => !ids.includes(id)))
  if (before.format === 'mexicano') {
    expect(started.map((g) => [sorted(g.teamA), sorted(g.teamB)]), `${label}: teams`).toEqual(mexicanoTeams(before, ids))
    return { after, started }
  }
  const { partnered, opposed } = history(before)
  if (before.play === 'singles') {
    // The two on each court play each other: nobody meets again when the courts filled together can avoid it.
    if (canAvoid(ids, opposed)) for (const g of started) expect(opposed(g.teamA[0], g.teamB[0]), `${label}: repeat opponent`).toBe(0)
  } else if (started.length === 1) {
    expect(repeats(before, started[0].teamA, started[0].teamB), `${label}: repeat partners, repeat opponents`).toEqual(fewestRepeats(before, ids))
  } else if (canAvoid(ids, partnered)) {
    for (const t of started.flatMap((g) => [g.teamA, g.teamB])) expect(partnered(t[0], t[1]!), `${label}: repeat partner`).toBe(0)
  }
  return { after, started }
}

// ---------- the formats ----------

describe('picksByTurns replaces isRoundFormat (T10.6c)', () => {
  it('is true for Americano and Mexicano only', () => {
    const all: Format[] = ['fair', 'winners-split', 'americano', 'round-robin', 'mexicano', 'skill-groups', 'winners-losers']
    expect(all.filter(picksByTurns)).toEqual(['americano', 'mexicano'])
  })

  it('isRoundFormat is gone: no format plays in rounds any more', () => {
    expect(engine).not.toHaveProperty('isRoundFormat')
  })
})

// ---------- a court refills at once ----------

describe.each(BOTH)('%s %s: a court refills at once (T10.6c)', (format, play) => {
  const n = size(play)

  it('while the other court plays on, those waiting go on the court that finished', () => {
    const s = deepFreeze(start(format, play, 2, n * 3))
    const waiting = lineNames(s)
    expect(waiting).toHaveLength(n)
    const { after } = fillAndCheck(deepFreeze(end(s, 1)), 'court 1 ended')
    expect(four(after, 1)).toEqual(sorted(waiting))
    expect(onCourt(after, 2), 'court 2’s game goes on').toEqual(onCourt(s, 2))
    expect(sorted(lineNames(after)), 'the players who came off wait').toEqual(sorted(names(s, playersOf(onCourt(s, 1)))))
  })

  it('whichever court it is: the last one too', () => {
    const s = start(format, play, 3, n * 4 > NAMES.length ? [...NAMES, ...LATE.slice(0, 4)] : n * 4)
    const waiting = lineNames(s)
    const { after } = fillAndCheck(end(s, 3, 'B'), 'court 3 ended')
    expect(four(after, 3)).toEqual(sorted(waiting))
    expect(onCourt(after, 1)).toEqual(onCourt(s, 1))
    expect(onCourt(after, 2)).toEqual(onCourt(s, 2))
  })

  it('after a skipped game too, and a skipped game counts as a turn', () => {
    const s = start(format, play, 2, n * 3)
    const waiting = lineNames(s)
    let { after } = fillAndCheck(end(s, 1, 'skip'), 'court 1 skipped')
    expect(four(after, 1)).toEqual(sorted(waiting))
    expect(after.games.find((g) => g.id === onCourt(s, 1).id)!.status).toBe('skipped')
    // Those who came off have had a turn, so late arrivals go on before them.
    after = addPlayers(after, LATE.slice(0, n))
    after = fillAndCheck(end(after, 2, 'skip'), 'court 2 skipped').after
    expect(four(after, 2)).toEqual(sorted(LATE.slice(0, n)))
  })
})

describe.each(BOTH)('%s %s: who goes on (T10.6c)', (format, play) => {
  const n = size(play)

  it('a late arrival with fewer turns goes on before players ahead in the line', () => {
    // One game each for the first half; the second half is on. Then as many arrive, at the back of the line.
    let s = fillCourts(end(start(format, play, 1, n * 2), 1))
    const played = lineNames(s)
    s = addPlayers(s, LATE.slice(0, n))
    expect(lineNames(s)).toEqual([...played, ...LATE.slice(0, n)])
    const { after } = fillAndCheck(end(s, 1), 'the next game')
    expect(four(after, 1)).toEqual(sorted(LATE.slice(0, n)))
    expect(lineNames(after).slice(0, n), 'the others keep their places').toEqual(played)
  })

  it('then line order: the late arrivals and, of those with equal turns, the ones at the front', () => {
    let s = fillCourts(end(start(format, play, 1, n * 2), 1))
    const front = lineNames(s).slice(0, n / 2)
    s = addPlayers(s, LATE.slice(0, n / 2))
    const { after } = fillAndCheck(end(s, 1), 'the next game')
    expect(four(after, 1)).toEqual(sorted([...front, ...LATE.slice(0, n / 2)]))
  })

  it('nobody else waiting: the same players go straight back on, while the other court plays', () => {
    const s = start(format, play, 2, n * 2)
    expect(s.line).toEqual([])
    const { after } = fillAndCheck(end(s, 1), 'court 1 ended')
    expect(four(after, 1)).toEqual(four(s, 1))
    expect(onCourt(after, 1).id).not.toBe(onCourt(s, 1).id)
    expect(onCourt(after, 2)).toEqual(onCourt(s, 2))
    expect(after.line).toEqual([])
  })

  it('turns may drift apart when one court is quicker: the quick court’s players are the ones waiting', () => {
    let s = start(format, play, 2, n * 2)
    for (let i = 0; i < 3; i++) s = fillAndCheck(end(s, 1, i === 1 ? 'B' : 'A'), `game ${i + 1} on court 1`).after
    for (const id of playersOf(onCourt(s, 1))) expect(turnsOf(s, id)).toBe(3)
    for (const id of playersOf(onCourt(s, 2))) expect(turnsOf(s, id)).toBe(0)
  })
})

describe.each(BOTH)('%s %s: too few to fill a court (T10.6c)', (format, play) => {
  const n = size(play)

  it('the court stays free while the other plays, and a late arrival fills it at once', () => {
    let s = start(format, play, 2, n * 2)
    const gone = onCourt(s, 1).teamB[0]
    const left = names(s, playersOf(onCourt(s, 1)).filter((id) => id !== gone))
    const court2 = onCourt(s, 2)
    s = removePlayer(s, gone)
    const short = fillAndCheck(s, 'one short')
    expect(short.started).toEqual([])
    expect(sorted(lineNames(short.after))).toEqual(sorted(left))
    const { after } = fillAndCheck(addPlayers(short.after, ['Zed']), 'Zed arrives')
    expect(four(after, 1)).toEqual(sorted([...left, 'Zed']))
    expect(onCourt(after, 2)).toEqual(court2)
  })

  it('a player on a break doesn’t count, and fills the court on coming back in line', () => {
    // One player over: whoever waits takes a break, then a player on court 1 leaves for the day.
    let s = start(format, play, 2, n * 2 + 1)
    const [waiting] = s.line
    s = timeOut(s, waiting)
    s = removePlayer(s, onCourt(s, 1).teamA[0])
    expect(fillAndCheck(s, 'on a break').started).toEqual([])
    const { after } = fillAndCheck(backInLine(s, waiting), 'back in line')
    expect(playersOf(onCourt(after, 1))).toContain(waiting)
  })

  it('with enough waiting, a removal refills the court at once', () => {
    const s = start(format, play, 2, n * 2 + 1)
    const gone = onCourt(s, 1).teamA[0]
    const { after } = fillAndCheck(removePlayer(s, gone), 'removed')
    expect(playersOf(onCourt(after, 1))).toContain(s.line[0])
    expect(playersOf(onCourt(after, 1))).not.toContain(gone)
    expect(onCourt(after, 2)).toEqual(onCourt(s, 2))
  })
})

describe.each(BOTH)('%s %s: courts that close and open (T10.6c)', (format, play) => {
  const n = size(play)

  it.each([
    [2, 1],
    [1, 2],
  ])('closing court %i isn’t refilled; court %i is, before and after it goes (any court since T10.8)', (closes, stays) => {
    let s = closeCourt(start(format, play, 2, n * 3), closes)
    const [waiting, closing] = [lineNames(s), onCourt(s, closes)]
    s = fillAndCheck(end(s, stays), `court ${stays} ended`).after
    expect(four(s, stays), `court ${stays} refills while court ${closes} is closing`).toEqual(sorted(waiting))
    expect(s.closing).toEqual([closes])
    expect(onCourt(s, closes)).toEqual(closing)

    const over = fillAndCheck(end(s, closes, 'B'), `court ${closes} ended`)
    expect(over.started, 'nothing goes on the closed court').toEqual([])
    expect(over.after.courts, 'the highest court in use').toBe(stays)
    expect(openCourts(over.after)).toEqual([stays])
    expect(over.after.closing).toBeUndefined()
    for (const id of playersOf(closing)) expect(over.after.line).toContain(id)

    const { after } = fillAndCheck(end(over.after, stays), `court ${stays} ended again`)
    expect(playing(after).map((g) => g.court)).toEqual([stays])
  })

  it('a court added while a game is on is filled at once', () => {
    const s = start(format, play, 1, n * 2)
    const waiting = lineNames(s)
    const { after } = fillAndCheck(addCourt(s), 'court 2 added')
    expect(four(after, 2)).toEqual(sorted(waiting))
    expect(onCourt(after, 1)).toEqual(onCourt(s, 1))
    expect(after.line).toEqual([])
  })

  it('courts free at the same moment are filled together', () => {
    const s = start(format, play, 1, n * 3)
    const { after, started } = fillAndCheck(addCourt(addCourt(s)), 'two courts added')
    expect(started.map((g) => g.court)).toEqual([2, 3])
    expect(onCourt(after, 1)).toEqual(onCourt(s, 1))
  })
})

// ---------- Americano: partners and opponents ----------

/** A session with games already played, by name: team A won 11–5. */
function withPast(s: Session, past: [string[], string[]][]): Session {
  const games = past.map(([a, b], i): Game => ({
    id: `past${i}`,
    court: 1,
    teamA: a.map((x) => idOf(s, x)) as Team,
    teamB: b.map((x) => idOf(s, x)) as Team,
    status: 'scored',
    scoreA: 11,
    scoreB: 5,
  }))
  return { ...s, games }
}

describe('Americano: partners and opponents when one court refills (T10.6c)', () => {
  it('nobody else waiting: the same four get new partners each game, until everyone has partnered everyone', () => {
    let s = start('americano', 'doubles', 2, 8)
    const partners: string[] = []
    for (let i = 0; i < 3; i++) {
      partners.push(...teams(s, 1).map((t) => t.join(' & ')))
      s = fillAndCheck(end(s, 1), `game ${i + 1}`).after
    }
    // Court 2's first game is still on.
    expect(onCourt(s, 2).id).toBe(start('americano', 'doubles', 2, 8).games[1].id)
    expect(new Set(partners).size, partners.join(', ')).toBe(6)
    // A fourth game can't avoid a repeat, and still goes on.
    expect(on(s, 1)).toBeDefined()
  })

  it('no repeat partner when one can be avoided, whoever stands next to whom', () => {
    // Ana & Ben and Cy & Dee have partnered; the line is Ana, Ben, Cy, Dee.
    const s = withPast(createSession({ format: 'americano', courts: 1, names: NAMES.slice(0, 4) }), [[['Ana', 'Ben'], ['Cy', 'Dee']]])
    const { after } = fillAndCheck(s, 'after one game')
    expect(teams(after, 1)).not.toContainEqual(['Ana', 'Ben'])
    expect(teams(after, 1)).not.toContainEqual(['Cy', 'Dee'])
  })

  it('no repeat opponent either, when the partners can be new both ways', () => {
    // Ana has played against Ben, and Cy against Dee; none of the four has partnered another. Only Ana & Ben against
    // Cy & Dee gives everyone a new partner and new opponents.
    let s = createSession({ format: 'americano', courts: 1, names: ['Ana', 'Cy', 'Ben', 'Dee', 'Xi', 'Yan'] })
    for (const name of ['Xi', 'Yan']) s = timeOut(s, idOf(s, name))
    s = withPast(s, [
      [['Ana', 'Xi'], ['Ben', 'Yan']],
      [['Cy', 'Xi'], ['Dee', 'Yan']],
    ])
    const { after } = fillAndCheck(s, 'after two games')
    expect(sorted(teams(after, 1).map((t) => t.join(' & ')))).toEqual(['Ana & Ben', 'Cy & Dee'])
  })

  it('singles: over the courts filled together, nobody meets the same opponent again while that can be avoided', () => {
    const s = withPast(createSession({ format: 'americano', play: 'singles', courts: 2, names: NAMES.slice(0, 4) }), [
      [['Ana'], ['Ben']],
      [['Cy'], ['Dee']],
      [['Ana'], ['Cy']],
      [['Ben'], ['Dee']],
    ])
    const { after } = fillAndCheck(s, 'after four games')
    expect(sorted([1, 2].map((c) => four(after, c).join(' v ')))).toEqual(['Ana v Dee', 'Ben v Cy'])
  })
})

// ---------- Mexicano: levels, then standings ----------

describe('Mexicano: the teams when one court refills (T10.6c)', () => {
  it('doubles: 1 & 4 against 2 & 3 by the standings, among the four who go on', () => {
    // Ida and Jo wait. Court 1: Ana & Dee beat Ben & Cy 11–3, so the four are Ida, Jo, Ana and Ben.
    const s = start('mexicano', 'doubles', 2, 10)
    expect(teams(s, 1)).toEqual([['Ana', 'Dee'], ['Ben', 'Cy']])
    const { after } = fillAndCheck(end(s, 1, 'A', 3), 'court 1 ended')
    // Ana leads, Ida and Jo haven't played, Ben is last.
    expect(teams(after, 1)).toEqual([['Ana', 'Ben'], ['Ida', 'Jo']])
  })

  it('singles: the higher in the standings is team A', () => {
    const s = start('mexicano', 'singles', 2, 5)
    const { after } = fillAndCheck(end(s, 1), 'court 1 ended')
    expect(teams(after, 1)).toEqual([['Ana'], ['Eli']])
  })

  it('by level while no game has a score yet: a skipped game doesn’t end that', () => {
    const levels: (Level | undefined)[] = [2, 2, 2, 2, 2, 2, 2, 2, 1, 3]
    const s = start('mexicano', 'doubles', 2, levels.map((level, i) => ({ name: NAMES[i], level })))
    const { after } = fillAndCheck(end(s, 1, 'skip'), 'court 1 skipped')
    // Jo (Advanced), Ana, Ben, then Ida (Beginner).
    expect(teams(after, 1)).toEqual([['Ida', 'Jo'], ['Ana', 'Ben']])
  })

  it('a score on any court switches to the standings, with the other court still playing', () => {
    const levels: (Level | undefined)[] = [2, 2, 2, 2, 2, 2, 2, 2, 1, 3]
    const s = start('mexicano', 'doubles', 2, levels.map((level, i) => ({ name: NAMES[i], level })))
    const { after } = fillAndCheck(end(s, 1, 'A', 3), 'court 1 scored')
    expect(teams(after, 1)).toEqual([['Ana', 'Ben'], ['Ida', 'Jo']])
  })

  it('courts filled together are ordered as one group: the strongest on the first of them', () => {
    // Court 1 plays (Ana to Dee); of the eight waiting, Ida to Lu are Advanced.
    const s = start('mexicano', 'doubles', 1, NAMES.map((name, i) => ({ name, level: (i >= 8 ? 3 : 2) as Level })))
    expect(four(s, 1)).toEqual(['Ana', 'Ben', 'Cy', 'Dee'])
    const { after } = fillAndCheck(addCourt(addCourt(s)), 'two courts added')
    expect(four(after, 2)).toEqual(['Ida', 'Jo', 'Kit', 'Lu'])
    expect(four(after, 3)).toEqual(['Eli', 'Fay', 'Gus', 'Hal'])
  })
})

// ---------- many games ----------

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

/** The open courts that aren't closing: any of them can be closed while another stays (T10.8). */
const staying = (s: Session) => openCourts(s).filter((c) => !s.closing?.includes(c))

describe('over many games, with breaks, arrivals and courts that open and close (T10.6c)', () => {
  it.each(BOTH)('%s %s: every fill follows the rule, and nobody with fewer turns is passed over', (format, play) => {
    const n = size(play)
    const seen = { whileOthersPlay: 0, together: 0, tooFew: 0 }
    for (let seed = 1; seed <= 12; seed++) {
      const next = rng(seed)
      const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]
      const courts = 1 + Math.floor(next() * 3)
      const count = Math.min(NAMES.length, courts * n + Math.floor(next() * (n + 2)))
      const people = NAMES.slice(0, count).map((name) => (next() < 0.5 ? name : { name, level: (1 + Math.floor(next() * 3)) as Level }))
      let s = createSession({ format, play, courts, names: people })
      let late = 0
      for (let step = 0; step < 30; step++) {
        const label = `seed ${seed}, step ${step}`
        const busy = playing(s).length
        const free = openCourts(s).length - busy
        const { after, started } = fillAndCheck(s, label)
        if (busy > 0 && started.length > 0) seen.whileOthersPlay++
        if (started.length > 1) seen.together++
        if (free > started.length) seen.tooFew++
        const turns = (id: string) => turnsOf(s, id)
        if (started.length > 0 && after.line.length > 0) {
          const most = Math.max(...started.flatMap(playersOf).map(turns))
          expect(most, `${label}: nobody waiting has had fewer turns`).toBeLessThanOrEqual(Math.min(...after.line.map(turns)))
        }
        s = after
        const out = s.players.filter((p) => p.status === 'out')
        const r = next()
        if (r < 0.08) s = addPlayers(s, [`Late ${++late}`])
        else if (r < 0.18 && s.line.length > 0) s = timeOut(s, pick(s.line))
        else if (r < 0.26 && out.length > 0) s = backInLine(s, pick(out).id)
        else if (r < 0.3 && playing(s).length > 0) s = removePlayer(s, pick(playersOf(pick(playing(s)))))
        else if (r < 0.35 && openCourts(s).length < 4) s = addCourt(s)
        else if (r < 0.41 && staying(s).length > 1) s = closeCourt(s, pick(staying(s)))
        else if (r < 0.43 && s.closing) s = keepCourt(s, pick(s.closing))
        else if (playing(s).length > 0) {
          const roll = next()
          s = end(s, pick(playing(s)).court, roll < 0.2 ? 'skip' : roll < 0.6 ? 'A' : 'B', Math.floor(next() * 10))
        }
      }
    }
    // The walk came through each case.
    for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(0)
  })
})
