// T12.4 The live session carries all a host needs (TASKS.md Milestone 12; SPEC §4 "Snapshot"; SPEC §6 row of 2026-12-30).
// Do: "the snapshot gains those fields [levels, locked pairs, fixed matches, closing courts, and each game's `order` and
// `replaced`], and a session rebuilt from it is the organizer's own". My choices there: "no new `v` …; a player's phone
// still shows no levels or pairs; a board published by an older page is recognised as not complete enough to host from,
// never guessed at".
//
// Plan names: `LiveSnapshot.save` (the save version of a complete board), `.closing`, `.matches`; `SnapshotPlayer.level`,
// `.partner`; `SnapshotGame.replaced`, `.order`, `.wentOnAt` (an ended game's start; `startedAt` stays on playing games
// only, since production's page refuses it on any other); `hostSession(snapshot)`: the organizer's session, or null.
// `sessionFromSnapshot` stays the players' board. Over 64 KB `buildSnapshot` leaves all of these out. `snapshotFits` and
// `readSnapshot` count bytes as the database does.
import { describe, expect, it } from 'vitest'
import {
  SESSION_VERSION,
  StackError,
  addCourt,
  addMatch,
  addPairs,
  addPlayers,
  backInLine,
  cancelMatch,
  closeCourt,
  createSession,
  deserialize,
  fillCourts,
  gamesAhead,
  keepCourt,
  lockPair,
  locksOffered,
  matchCandidates,
  matchesOffered,
  recordScore,
  recordWinner,
  removePlayer,
  replaceCandidates,
  replacePlayer,
  serialize,
  setLevel,
  skipGame,
  timeOut,
  unlockPair,
  type NewPlayer,
} from '../engine'
import type { Format, Game, GameStatus, Level, Play, PlayerStatus, Scoring, Session, Team } from '../types'
import { MAX_SNAPSHOT_BYTES, buildSnapshot, hostSession, readSnapshot, sessionFromSnapshot, snapshotFits, type LiveSnapshot } from './snapshot'

// ---------- production's page (commit 8cf7a31), frozen ----------
// `buildSnapshot` and `readSnapshot` as they are on plotline.fit when this task is built. Don't bring them up to date:
// a phone that hasn't reloaded still runs them.

type ProdPlayer = { id: string; name: string; status: PlayerStatus }
type ProdGame = {
  id: string
  court: number
  teamA: string[]
  teamB: string[]
  status: GameStatus
  scoreA?: number
  scoreB?: number
  winner?: 'A' | 'B'
  startedAt?: number
}
type ProdSnapshot = {
  v: 1 | 2
  scoring?: 'winner'
  title: string
  play: Play
  format: Format
  courts: number
  closed?: number[]
  players: ProdPlayer[]
  line: string[]
  ahead?: (number | null)[]
  games: ProdGame[]
}

function prodBuild(session: Session): ProdSnapshot {
  const winnerOnly = session.scoring === 'winner'
  const perCourt = session.play === 'singles' ? 2 : 4
  const ahead = session.format === 'fair' ? gamesAhead(session) : []
  return {
    v: winnerOnly ? 2 : 1,
    ...(winnerOnly ? { scoring: 'winner' as const } : {}),
    title: session.title,
    play: session.play,
    format: session.format,
    courts: session.courts,
    ...(session.closed?.length ? { closed: [...session.closed] } : {}),
    players: session.players.map(({ id, name, status }) => ({ id, name, status })),
    line: [...session.line],
    ...(ahead.some((n, i) => n !== Math.floor(i / perCourt)) ? { ahead } : {}),
    games: session.games.map((game) => ({
      id: game.id,
      court: game.court,
      teamA: [...game.teamA],
      teamB: [...game.teamB],
      status: game.status,
      ...(game.scoreA !== undefined ? { scoreA: game.scoreA } : {}),
      ...(game.scoreB !== undefined ? { scoreB: game.scoreB } : {}),
      ...(game.winner !== undefined ? { winner: game.winner } : {}),
      ...(game.status === 'playing' && game.startedAt !== undefined ? { startedAt: game.startedAt } : {}),
    })),
  }
}

const PROD_FORMATS = ['fair', 'winners-split', 'americano', 'round-robin', 'mexicano', 'skill-groups', 'winners-losers']
const PROD_PLAYS = ['singles', 'doubles']
const PROD_PLAYER_STATUSES = ['waiting', 'playing', 'out', 'removed']
const PROD_GAME_STATUSES = ['playing', 'scored', 'skipped', 'cancelled']
type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max

function prodRead(value: unknown): ProdSnapshot | null {
  if (!isObj(value) || (value.v !== 1 && value.v !== 2)) return null
  const v = value.v
  if (v === 2 ? value.scoring !== 'winner' : 'scoring' in value) return null
  const winnerOnly = v === 2
  if (new TextEncoder().encode(JSON.stringify(value)).length > 64 * 1024) return null

  const { title, play, format, courts, closed: rawClosed, players: rawPlayers, line: rawLine, ahead: rawAhead, games: rawGames } = value
  if (!isStr(title) || Array.from(title).length > 60) return null
  if (!PROD_PLAYS.includes(play as string) || !PROD_FORMATS.includes(format as string)) return null
  if (!isInt(courts, 1, 12)) return null
  if (rawClosed !== undefined && !(Array.isArray(rawClosed) && rawClosed.length > 0 && rawClosed.every((c, i) => isInt(c, 1, courts - 1) && (i === 0 || c > rawClosed[i - 1])))) return null
  const closed = rawClosed as number[] | undefined
  if (!Array.isArray(rawPlayers) || !Array.isArray(rawLine) || !Array.isArray(rawGames)) return null

  const players: ProdPlayer[] = []
  for (const p of rawPlayers) {
    if (!isObj(p) || !isStr(p.id) || !isStr(p.name) || !PROD_PLAYER_STATUSES.includes(p.status as string)) return null
    players.push({ id: p.id, name: p.name, status: p.status as PlayerStatus })
  }
  const ids = new Set(players.map((p) => p.id))
  if (ids.size !== players.length) return null

  const line: string[] = []
  for (const id of rawLine) {
    if (!isStr(id) || !ids.has(id)) return null
    line.push(id)
  }
  if (new Set(line).size !== line.length) return null
  if (rawAhead !== undefined && !(Array.isArray(rawAhead) && rawAhead.length === line.length && rawAhead.every((n) => n === null || isInt(n, 0, line.length + courts)))) return null
  const ahead = rawAhead as (number | null)[] | undefined

  const perSide = play === 'singles' ? 1 : 2
  const teamOf = (t: unknown): string[] | null =>
    Array.isArray(t) && t.length === perSide && t.every((id): id is string => isStr(id) && ids.has(id)) ? [...t] : null

  const games: ProdGame[] = []
  for (const g of rawGames) {
    if (!isObj(g) || !isStr(g.id) || !isInt(g.court, 1, g.status === 'playing' ? courts : 12)) return null
    if (g.status === 'playing' && closed?.includes(g.court)) return null
    const teamA = teamOf(g.teamA)
    const teamB = teamOf(g.teamB)
    if (!teamA || !teamB || !PROD_GAME_STATUSES.includes(g.status as string)) return null
    const { scoreA, scoreB, winner, startedAt } = g
    if (scoreA !== undefined && !isInt(scoreA, 0, 99)) return null
    if (scoreB !== undefined && !isInt(scoreB, 0, 99)) return null
    if (winnerOnly && g.status === 'scored' && (!(winner === 'A' || winner === 'B') || scoreA !== undefined || scoreB !== undefined)) return null
    if ((!winnerOnly || g.status !== 'scored') && winner !== undefined) return null
    if (startedAt !== undefined && (g.status !== 'playing' || !isInt(startedAt, 0, Number.MAX_SAFE_INTEGER))) return null
    games.push({
      id: g.id,
      court: g.court,
      teamA,
      teamB,
      status: g.status as GameStatus,
      ...(scoreA !== undefined ? { scoreA } : {}),
      ...(scoreB !== undefined ? { scoreB } : {}),
      ...(winner === 'A' || winner === 'B' ? { winner } : {}),
      ...(startedAt !== undefined ? { startedAt } : {}),
    })
  }

  return {
    v,
    ...(winnerOnly ? { scoring: 'winner' as const } : {}),
    title,
    play: play as Play,
    format: format as Format,
    courts,
    ...(closed ? { closed: [...closed] } : {}),
    players,
    line,
    ...(ahead ? { ahead: [...ahead] } : {}),
    games,
  }
}

// ---------- the database ----------

/** A value as `jsonb::text` writes it: a space after every colon and comma between fields and items. */
function dbText(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(dbText).join(', ')}]`
  if (isObj(v)) {
    const fields = Object.entries(v).filter(([, x]) => x !== undefined)
    return `{${fields.map(([k, x]) => `${JSON.stringify(k)}: ${dbText(x)}`).join(', ')}}`
  }
  return JSON.stringify(v)
}
const dbBytes = (v: unknown) => new TextEncoder().encode(dbText(v)).length
const plainBytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length

/** What comes back from the database: plain JSON, each object's fields by length, then by letter, as a `jsonb` keeps them. */
function fromDb(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(fromDb)
  if (!isObj(v)) return v
  const fields = Object.entries(v).filter(([, x]) => x !== undefined)
  fields.sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))
  return Object.fromEntries(fields.map(([k, x]) => [k, fromDb(x)]))
}

// ---------- boards ----------

type Loose = Obj & { players: Obj[]; line: string[]; games: Obj[]; matches: Obj[] }
/** The board as it comes from the database, free to break. */
const wire = (s: Session) => fromDb(buildSnapshot(s)) as Loose
const player = (d: Loose, id: string) => d.players.find((p) => p.id === id)!
const game = (d: Loose, id: string) => d.games.find((g) => g.id === id)!
/** The session another host's device rebuilds from a board it read. */
function hosted(board: unknown): Session | null {
  const read = readSnapshot(board)
  return read && hostSession(read)
}

const at = (time: string) => Date.parse(`2026-12-30T${time}+08:00`)
const T1 = at('22:40:00')
const T2 = at('22:55:00')
const T3 = Date.parse('2026-12-31T00:10:00+08:00')

/**
 * Everything at once, and nothing the engine couldn't make: three courts, 1 closing after its game, 2 closed. The pair Eli
 * & Fay waits, then the match Gus & Ida against Hal & Jo. Kit left Ana's game for a break, Lu was removed.
 */
const rich = (): Session => ({
  title: 'Friday Open Play',
  play: 'doubles',
  format: 'fair',
  courts: 3,
  closed: [2],
  closing: [1],
  players: [
    { id: 'p1', name: 'Ana', status: 'playing', level: 3 },
    { id: 'p2', name: 'Ben', status: 'playing', level: 1 },
    { id: 'p3', name: 'Cy', status: 'playing' },
    { id: 'p4', name: 'Dee', status: 'playing' },
    { id: 'p5', name: 'Eli', status: 'waiting', level: 2, partner: 'p6' },
    { id: 'p6', name: 'Fay', status: 'waiting', partner: 'p5' },
    { id: 'p7', name: 'Gus', status: 'waiting' },
    { id: 'p8', name: 'Hal', status: 'waiting' },
    { id: 'p9', name: 'Ida', status: 'waiting' },
    { id: 'p10', name: 'Jo', status: 'waiting', level: 1 },
    { id: 'p11', name: 'Kit', status: 'out' },
    { id: 'p12', name: 'Lu', status: 'removed', level: 2 },
    { id: 'p13', name: 'Mo', status: 'playing' },
    { id: 'p14', name: 'Ned', status: 'playing' },
    { id: 'p15', name: 'Oli', status: 'playing', partner: 'p16' },
    { id: 'p16', name: 'Pam', status: 'playing', partner: 'p15' },
  ],
  line: ['p5', 'p6', 'p7', 'p8', 'p9', 'p10'],
  matches: [{ teamA: ['p7', 'p9'], teamB: ['p8', 'p10'] }],
  games: [
    { id: 'g1', court: 1, teamA: ['p1', 'p3'], teamB: ['p2', 'p4'], status: 'scored', scoreA: 11, scoreB: 7, startedAt: T1 },
    { id: 'g2', court: 2, teamA: ['p7', 'p8'], teamB: ['p9', 'p10'], status: 'skipped', order: ['p7', 'p8', 'p9', 'p10'], startedAt: T1 },
    { id: 'g3', court: 3, teamA: ['p11', 'p14'], teamB: ['p12', 'p13'], status: 'cancelled', replaced: ['p6', 'p5'] },
    { id: 'g4', court: 1, teamA: ['p1', 'p4'], teamB: ['p2', 'p3'], status: 'playing', order: ['p1', 'p2', 'p3', 'p4'], replaced: ['p11'], startedAt: T2 },
    { id: 'g5', court: 3, teamA: ['p15', 'p16'], teamB: ['p13', 'p14'], status: 'playing', startedAt: T3 },
  ],
})

/** Two courts, ten solos, no levels: a board with none of the new fields but `save`. */
const plain = (): Session => fillCourts(createSession({ format: 'fair', courts: 2, title: 'Friday Open Play', names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo'] }))

/** Two waiting singles players in a fixed match. */
const singles = (): Session =>
  addMatch(fillCourts(createSession({ format: 'fair', courts: 1, play: 'singles', names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'] }), T1), ['p4'], ['p5'])

// ---------- what a board holds ----------

describe('buildSnapshot: the whole session (T12.4)', () => {
  it('carries levels, pairs, matches, closing courts, order, who was replaced and every start time, with no new v', () => {
    expect(deserialize(serialize(rich())), 'the engine takes this session').toEqual(rich())
    expect(buildSnapshot(rich())).toEqual({
      v: 1,
      save: 6,
      title: 'Friday Open Play',
      play: 'doubles',
      format: 'fair',
      courts: 3,
      closed: [2],
      closing: [1],
      players: rich().players,
      line: ['p5', 'p6', 'p7', 'p8', 'p9', 'p10'],
      // Court 3's game ends first: Eli & Fay play its pair, then the match goes on whole.
      ahead: [0, 0, 1, 1, 1, 1],
      matches: [{ teamA: ['p7', 'p9'], teamB: ['p8', 'p10'] }],
      games: [
        { id: 'g1', court: 1, teamA: ['p1', 'p3'], teamB: ['p2', 'p4'], status: 'scored', scoreA: 11, scoreB: 7, wentOnAt: T1 },
        { id: 'g2', court: 2, teamA: ['p7', 'p8'], teamB: ['p9', 'p10'], status: 'skipped', order: ['p7', 'p8', 'p9', 'p10'], wentOnAt: T1 },
        { id: 'g3', court: 3, teamA: ['p11', 'p14'], teamB: ['p12', 'p13'], status: 'cancelled', replaced: ['p6', 'p5'] },
        { id: 'g4', court: 1, teamA: ['p1', 'p4'], teamB: ['p2', 'p3'], status: 'playing', order: ['p1', 'p2', 'p3', 'p4'], replaced: ['p11'], startedAt: T2 },
        { id: 'g5', court: 3, teamA: ['p15', 'p16'], teamB: ['p13', 'p14'], status: 'playing', startedAt: T3 },
      ],
    })
  })

  it('`save` is the version sessions are saved in, also on a Winner only board, which stays v: 2', () => {
    expect(SESSION_VERSION).toBe(6)
    expect(buildSnapshot(plain()).save).toBe(SESSION_VERSION)
    const winner = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee'], scoring: 'winner' }))
    expect(buildSnapshot(winner)).toMatchObject({ v: 2, scoring: 'winner', save: SESSION_VERSION })
  })

  it('a session with none of them adds `save` alone to the board production’s page builds', () => {
    expect(buildSnapshot(plain())).toEqual({ ...prodBuild(plain()), save: 6 })
    const board = wire(plain())
    for (const field of ['closing', 'matches']) expect(field in board, field).toBe(false)
    for (const p of board.players) expect(Object.keys(p).sort()).toEqual(['id', 'name', 'status'])
    for (const g of board.games) expect(Object.keys(g).sort()).toEqual(['court', 'id', 'status', 'teamA', 'teamB'])
  })

  it('sends nothing else that may be on the session, its players, games or matches', () => {
    const s = { ...rich(), secret: 'organizer-key' } as Session
    s.players = s.players.map((p) => ({ ...p, secret: 'organizer-key' }))
    s.games = s.games.map((g) => ({ ...g, secret: 'organizer-key' }))
    s.matches = s.matches!.map((m) => ({ ...m, secret: 'organizer-key' }))
    expect(buildSnapshot(s)).toEqual(buildSnapshot(rich()))
    expect(buildSnapshot(s).save).toBe(6)
  })

  it('shares nothing with the session: changing the board leaves the session as it was', () => {
    const s = rich()
    const board = buildSnapshot(s)
    board.closing!.push(9)
    board.matches![0].teamA.pop()
    board.players[0].level = 1
    board.games[3].order!.pop()
    board.games[3].replaced!.push('p1')
    expect(s).toEqual(rich())
  })
})

// ---------- reading it back ----------

describe('readSnapshot: the new fields (T12.4)', () => {
  it.each<[string, () => Session]>([
    ['everything at once', rich],
    ['none of them', plain],
    ['a singles match', singles],
  ])('reads a board back as it was built: %s', (_label, make) => {
    const board = buildSnapshot(make())
    expect(board.save).toBe(6)
    expect(readSnapshot(fromDb(board))).toEqual(board)
  })

  it('drops what isn’t part of the snapshot from the new fields too', () => {
    const board = wire(rich())
    board.matches[0].secret = 'x'
    board.players[0].secret = 'x'
    board.games[0].secret = 'x'
    expect(readSnapshot(board)).toEqual(buildSnapshot(rich()))
  })

  const bad = (field: string, values: [string, unknown][], put: (d: Loose, v: unknown) => void): [string, (d: Loose) => void][] =>
    values.map(([label, v]) => [`${field} ${label}`, (d) => put(d, v)])

  it.each<[string, (d: Loose) => void]>([
    ...bad('save', [['0', 0], ['negative', -1], ['a fraction', 6.5], ['text', '6'], ['null', null], ['true', true], ['a list', [6]], ['an object', {}]], (d, v) => (d.save = v)),
    ...bad('a level', [['0', 0], ['4', 4], ['1.5', 1.5], ['as text', '3'], ['null', null], ['true', true]], (d, v) => (player(d, 'p1').level = v)),
    ...bad('a partner', [['who isn’t a player', 'nobody'], ['who is the player', 'p5'], ['as a number', 6], ['null', null], ['as a list', ['p6']]], (d, v) => (player(d, 'p5').partner = v)),
    ...bad('closing', [['true', true], ['a number', 1], ['null', null], ['court 0', [0]], ['a fraction', [1.5]], ['text', ['1']], ['a court above the last', [4]], ['a court twice', [1, 1]]], (d, v) => (d.closing = v)),
    ...bad(
      'matches',
      [
        ['an object', {}],
        ['null', null],
        ['text', 'p7'],
        ['holding null', [null]],
        ['with no team B', [{ teamA: ['p7', 'p9'] }]],
        ['with one player a side in doubles', [{ teamA: ['p7'], teamB: ['p8'] }]],
        ['with three a side', [{ teamA: ['p7', 'p9', 'p5'], teamB: ['p8', 'p10', 'p6'] }]],
        ['with someone who isn’t a player', [{ teamA: ['p7', 'nobody'], teamB: ['p8', 'p10'] }]],
        ['with a number for a player', [{ teamA: ['p7', 9], teamB: ['p8', 'p10'] }]],
        ['with text for a team', [{ teamA: 'p7', teamB: ['p8', 'p10'] }]],
      ],
      (d, v) => (d.matches = v as Obj[]),
    ),
    ...bad('replaced', [['text', 'p11'], ['null', null], ['true', true], ['someone who isn’t a player', ['nobody']], ['a number', [11]], ['the same player twice', ['p11', 'p11']]], (d, v) => (game(d, 'g4').replaced = v)),
    ...bad(
      'order',
      [
        ['text', 'p1'],
        ['null', null],
        ['three players', ['p1', 'p2', 'p3']],
        ['five players', ['p1', 'p2', 'p3', 'p4', 'p5']],
        ['a player twice', ['p1', 'p2', 'p3', 'p3']],
        ['someone who isn’t a player', ['p1', 'p2', 'p3', 'nobody']],
        ['a number', ['p1', 'p2', 'p3', 4]],
      ],
      (d, v) => (game(d, 'g4').order = v),
    ),
    ...bad(
      'an ended game’s start time',
      [['negative', -1], ['a fraction', T1 + 0.5], ['as text', String(T1)], ['as a date', '2026-12-30T14:40:00Z'], ['null', null], ['true', true], ['a list', [T1]], ['an object', {}]],
      (d, v) => (game(d, 'g1').wentOnAt = v),
    ),
    ['`wentOnAt` on a playing game that has a start time', (d) => (game(d, 'g4').wentOnAt = T2)],
    [
      '`wentOnAt` on a playing game in place of its start time',
      (d) => {
        delete game(d, 'g4').startedAt
        game(d, 'g4').wentOnAt = T2
      },
    ],
    [
      '`startedAt` on an ended game in place of `wentOnAt`',
      (d) => {
        delete game(d, 'g1').wentOnAt
        game(d, 'g1').startedAt = T1
      },
    ],
  ])('refuses %s', (_label, breakIt) => {
    const board = wire(rich())
    expect(hosted(board), 'as built, it reads').toEqual(rich())
    breakIt(board)
    expect(readSnapshot(board)).toBeNull()
  })

  it('takes an ended game’s start time of 0, and one that isn’t there', () => {
    const board = wire(rich())
    game(board, 'g1').wentOnAt = 0
    delete game(board, 'g2').wentOnAt
    const s = hosted(board)!
    expect(s.games.map((g) => g.startedAt)).toEqual([0, undefined, undefined, T2, T3])
    expect('startedAt' in s.games[1]).toBe(false)
  })
})

// ---------- never guessed at ----------

describe('a board the engine could never make is never hosted from (T12.4: "never guessed at")', () => {
  const inFormat = (format: Format) => (d: Loose) => {
    d.format = format
    delete d.ahead
  }

  it.each<[string, (d: Loose) => void]>([
    ['a pair only one partner knows of', (d) => delete player(d, 'p6').partner],
    ['a partner paired with someone else', (d) => (player(d, 'p6').partner = 'p11')],
    ['partners apart in the line', (d) => (d.line = ['p5', 'p7', 'p8', 'p9', 'p10', 'p6'])],
    ['a partner on a break while the other waits', (d) => {
      player(d, 'p6').status = 'out'
      d.line = d.line.filter((id) => id !== 'p6')
      delete d.ahead
    }],
    ['partners against each other on court', (d) => {
      player(d, 'p1').partner = 'p2'
      player(d, 'p2').partner = 'p1'
    }],
    ['a closed court that is closing', (d) => (d.closing = [2])],
    ['no court left open once the closing ones go', (d) => (d.closing = [1, 3])],
    ['a closing court with no game on it', (d) => {
      game(d, 'g4').status = 'cancelled'
      delete game(d, 'g4').startedAt
    }],
    ['closing courts, none', (d) => (d.closing = [])],
    ['fixed matches, none', (d) => (d.matches = [])],
    ['nobody replaced, as an empty list', (d) => (game(d, 'g4').replaced = [])],
    ['a match with someone on court', (d) => (d.matches = [{ teamA: ['p7', 'p1'], teamB: ['p8', 'p10'] }])],
    ['a match with someone on a break', (d) => (d.matches = [{ teamA: ['p7', 'p11'], teamB: ['p8', 'p10'] }])],
    ['a player twice in a match', (d) => (d.matches = [{ teamA: ['p7', 'p7'], teamB: ['p8', 'p10'] }])],
    ['a player in two matches', (d) => d.matches.push({ teamA: ['p7', 'p9'], teamB: ['p8', 'p10'] })],
    ['a pair split between a match’s teams', (d) => (d.matches = [{ teamA: ['p5', 'p7'], teamB: ['p6', 'p8'] }])],
    ['a match that doesn’t stand together', (d) => (d.line = ['p7', 'p5', 'p6', 'p8', 'p9', 'p10'])],
    ['a match where they aren’t offered', inFormat('winners-split')],
    ['pairs where partners rotate', (d) => {
      inFormat('americano')(d)
      delete (d as Obj).matches
    }],
    ['someone replaced who is still in the game', (d) => (game(d, 'g4').replaced = ['p1'])],
    ['an order with someone who isn’t in the game', (d) => (game(d, 'g4').order = ['p1', 'p2', 'p3', 'p5'])],
  ])('%s', (_label, breakIt) => {
    const board = wire(rich())
    expect(hosted(board), 'as built, it can be hosted from').toEqual(rich())
    breakIt(board)
    expect(hosted(board)).toBeNull()
  })

  it('an order in singles', () => {
    const board = wire(singles())
    expect(hosted(board)).toEqual(singles())
    game(board, 'g1').order = ['p1', 'p2']
    expect(hosted(board)).toBeNull()
  })
})

// ---------- which boards can be hosted from ----------

describe('hostSession (T12.4)', () => {
  it('gives the organizer’s own session, straight from the board or back from the database', () => {
    for (const make of [rich, plain, singles]) {
      expect(hostSession(buildSnapshot(make()))).toEqual(make())
      const back = hosted(fromDb(buildSnapshot(make())))
      expect(back).toEqual(make())
      expect(serialize(back!)).toBe(serialize(make()))
    }
  })

  it('an empty session too: no title, no players, no games', () => {
    const s = createSession({ format: 'mexicano', courts: 12 })
    expect(serialize(hosted(wire(s))!)).toBe(serialize(s))
  })

  it.each<[string, () => Session]>([
    ['everything at once', rich],
    ['nothing a new field would hold', plain],
  ])('a board from today’s production page still reads, and is not complete enough to host from: %s', (_label, make) => {
    const old = prodBuild(make())
    const read = readSnapshot(fromDb(old))
    expect(read).toEqual(old)
    expect(sessionFromSnapshot(read!).players.map((p) => p.name)).toEqual(make().players.map((p) => p.name))
    expect(hostSession(read!)).toBeNull()
  })

  it('without `save` it isn’t hosted from, whatever else is on it', () => {
    const { save, ...rest } = buildSnapshot(rich())
    expect(save).toBe(6)
    expect(hostSession(rest)).toBeNull()
  })

  it('a newer page’s board still reads for a player, without what this page doesn’t know, and is not hosted from', () => {
    const board: Loose = { ...wire(rich()), save: 7, handicaps: { p1: 2 } }
    const read = readSnapshot(board)
    expect(read).not.toBeNull()
    expect(read).not.toHaveProperty('handicaps')
    expect(sessionFromSnapshot(read!)).toEqual(sessionFromSnapshot(buildSnapshot(rich())))
    expect(hostSession(read!)).toBeNull()
    expect(hostSession({ ...buildSnapshot(rich()), save: 7 })).toBeNull()
  })

  it('shares nothing with the board: changing the session leaves the board as it was', () => {
    const board = buildSnapshot(rich())
    const s = hostSession(board)!
    s.closed!.push(9)
    s.closing!.push(9)
    s.line.pop()
    s.matches![0].teamA.pop()
    s.players[0].level = 1
    s.games[3].order!.pop()
    s.games[3].replaced!.push('p1')
    s.games[0].teamA.pop()
    expect(board).toEqual(buildSnapshot(rich()))
  })
})

// ---------- the players' board ----------

describe('sessionFromSnapshot stays the players’ board (T12.4)', () => {
  it('has no levels, partners, matches, closing marks, order, replaced players or ended games’ start times', () => {
    const board = buildSnapshot(rich())
    expect(board.save).toBe(6)
    const s = sessionFromSnapshot(board)
    expect(s).toEqual(sessionFromSnapshot(prodBuild(rich())))
    expect(Object.keys(s).sort()).toEqual(['closed', 'courts', 'format', 'games', 'line', 'play', 'players', 'title'])
    for (const p of s.players) expect(Object.keys(p).sort()).toEqual(['id', 'name', 'status'])
    const known = ['id', 'court', 'teamA', 'teamB', 'status', 'scoreA', 'scoreB', 'startedAt']
    for (const g of s.games) expect(Object.keys(g).filter((k) => !known.includes(k))).toEqual([])
    expect(s.games.map((g) => g.startedAt)).toEqual([undefined, undefined, undefined, T2, T3])
  })
})

// ---------- random play ----------

/** Every format in each play it's offered in. */
const COMBOS: [Format, Play][] = [
  ['fair', 'doubles'],
  ['fair', 'singles'],
  ['winners-split', 'doubles'],
  ['americano', 'doubles'],
  ['americano', 'singles'],
  ['round-robin', 'doubles'],
  ['round-robin', 'singles'],
  ['mexicano', 'doubles'],
  ['mexicano', 'singles'],
  ['skill-groups', 'doubles'],
  ['skill-groups', 'singles'],
  ['winners-losers', 'doubles'],
  ['winners-losers', 'singles'],
]
const SETUPS = COMBOS.flatMap(([format, play]) => (['points', 'winner'] as const).map((scoring): [Format, Play, Scoring] => [format, play, scoring]))
const SEEDS = 6
const STEPS = 70

/** Names as people type them: accents, quotes, commas, colons, emoji. */
const TYPED = [
  'Ana', 'Ben "Ace" Cruz', 'Cy, Jr.', 'Dee: 3.5', 'Niña', 'Fay \\ Gus', 'Hal 🏓', 'Ida', 'Jo-Jo', 'Kit {x}',
  'Lu [y]', 'Mo', 'Ned', 'Oli', 'Pía', 'Quin', 'Ray', 'Sol',
]

/** A small seeded generator, so a failure repeats: `rnd(n)` is a whole number from 0 up to n. */
function rng(seed: number) {
  let x = seed
  return (n: number) => {
    x = (x * 16807) % 2147483647
    return x % n
  }
}
type Rnd = ReturnType<typeof rng>
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[rnd(list.length)]

/** The change, or the session as it was when the rules refuse it, as on the board. */
function attempt(s: Session, change: () => Session): Session {
  try {
    return change()
  } catch (e) {
    if (e instanceof StackError) return s
    throw e
  }
}

function randomStart(format: Format, play: Play, scoring: Scoring, seed: number, rnd: Rnd): Session {
  const people = TYPED.slice(0, 7 + rnd(6)).map((name): NewPlayer => (rnd(3) === 0 ? name : { name, level: (1 + rnd(3)) as Level }))
  const base = { format, play, scoring, courts: 1 + rnd(4), title: pick(rnd, ['', 'Friday Open Play', 'Niña’s "Friday", 7:00']) }
  // A Round Robin is all pairs or none: every other one is played in pairs.
  if (format === 'round-robin' && play === 'doubles' && seed % 2 === 0) {
    const pairs = people.slice(0, 2 * Math.floor(people.length / 2)).flatMap((p, i, all): [NewPlayer, NewPlayer][] => (i % 2 ? [] : [[p, all[i + 1]]]))
    return createSession({ ...base, pairs })
  }
  return createSession({ ...base, names: people })
}

/** Two teams from the waiting sides, front of the line first or shuffled a little. */
function randomMatch(s: Session, rnd: Rnd): [Team, Team] | null {
  const sides = matchCandidates(s).slice(rnd(2))
  const teams: string[][] = []
  const solos: string[] = []
  for (const side of sides) {
    if (s.play === 'singles' || side.length === 2) teams.push(side)
    else if (solos.push(side[0]) === 2) teams.push(solos.splice(0))
  }
  return teams.length >= 2 ? [teams[0] as Team, teams[1] as Team] : null
}

function randomChange(s: Session, rnd: Rnd, now: number | undefined, newName: string): Session {
  const playing = s.games.filter((g) => g.status === 'playing')
  const someone = pick(rnd, s.players).id
  const what = rnd(24)
  if (what < 8) {
    if (playing.length === 0) return s
    const g = pick(rnd, playing)
    if (s.scoring === 'winner') return recordWinner(s, g.id, rnd(2) ? 'A' : 'B', now)
    return rnd(2) ? recordScore(s, g.id, 11 + rnd(3), rnd(11), now) : recordScore(s, g.id, rnd(11), 11 + rnd(3), now)
  }
  switch (what) {
    case 8:
      return playing.length ? skipGame(s, pick(rnd, playing).id) : s
    case 9:
      // Not too often, or nobody is left.
      return s.players.filter((p) => p.status !== 'removed').length > 7 ? removePlayer(s, someone) : s
    case 10:
      return s.line.length ? timeOut(s, pick(rnd, s.line)) : s
    case 11:
    case 12:
      return s.players.some((p) => p.status === 'out') ? backInLine(s, pick(rnd, s.players.filter((p) => p.status === 'out')).id) : s
    case 13:
    case 14:
      return lockPair(s, someone, pick(rnd, s.players).id)
    case 15:
      return unlockPair(s, someone)
    case 16:
      return setLevel(s, someone, pick(rnd, [1, 2, 3, null] as const))
    case 17:
    case 18: {
      const teams = randomMatch(s, rnd)
      return teams ? addMatch(s, ...teams) : s
    }
    case 19:
      return rnd(3) === 0 ? cancelMatch(s, someone) : s
    case 20: {
      if (playing.length === 0) return s
      const g = pick(rnd, playing)
      const out = pick(rnd, [...g.teamA, ...g.teamB])
      const coming = replaceCandidates(s, g.id, out)
      return replacePlayer(s, g.id, out, coming.length && rnd(2) ? pick(rnd, coming)[0] : undefined, rnd(2) ? 'front' : 'out')
    }
    case 21:
      return closeCourt(s, 1 + rnd(s.courts))
    case 22:
      return rnd(2) ? addCourt(s) : keepCourt(s, 1 + rnd(s.courts))
    default:
      return rnd(2) ? addPlayers(s, [{ name: newName, level: 2 }]) : addPairs(s, [[newName, `${newName} & co`]])
  }
}

/** Plays many games at random and hands over the board after every change, before and after the courts fill. */
function playAtRandom([format, play, scoring]: [Format, Play, Scoring], seed: number, visit: (s: Session, label: string) => void) {
  const rnd = rng(seed * 7919 + COMBOS.findIndex(([f, p]) => f === format && p === play))
  let now = at('19:00:00')
  let s = randomStart(format, play, scoring, seed, rnd)
  visit(s, `seed ${seed}, before the first game`)
  s = fillCourts(s, now)
  for (let step = 1; step <= STEPS; step++) {
    now += 60_000 * (1 + rnd(9))
    // Now and then no time, as in a session carried on from before start times.
    const time = rnd(8) === 0 ? undefined : now
    const before = s
    s = attempt(before, () => randomChange(before, rnd, time, `New ${step}`))
    visit(s, `seed ${seed}, step ${step}`)
    s = fillCourts(s, time)
    visit(s, `seed ${seed}, step ${step}, courts filled`)
  }
}

/** What a session has that only a complete board carries. */
function hostOnly(s: Session): string[] {
  const has: [string, boolean][] = [
    ['level', s.players.some((p) => p.level !== undefined)],
    ['partner', s.players.some((p) => p.partner !== undefined)],
    ['break', s.players.some((p) => p.status === 'out')],
    ['removed', s.players.some((p) => p.status === 'removed')],
    ['match', Boolean(s.matches)],
    ['closing', Boolean(s.closing)],
    ['closed', Boolean(s.closed)],
    ['replaced', s.games.some((g) => g.replaced)],
    ['order', s.games.some((g) => g.order)],
    ['ended with a start time', s.games.some((g) => g.status !== 'playing' && g.startedAt !== undefined)],
    ['ended without one', s.games.some((g) => g.status !== 'playing' && g.startedAt === undefined)],
  ]
  return has.filter(([, yes]) => yes).map(([name]) => name)
}

describe('played at random, a session rebuilt from its board is the organizer’s own (T12.4)', () => {
  it.each(SETUPS)('%s, %s, %s: the same saved text after every change, and the same players’ board as today', (...setup) => {
    const [format, play] = setup
    const seen = new Set<string>()
    let games = 0
    for (let seed = 1; seed <= SEEDS; seed++) {
      playAtRandom(setup, seed, (s, label) => {
        for (const what of hostOnly(s)) seen.add(what)
        games = Math.max(games, s.games.length)
        const board = fromDb(buildSnapshot(s))
        const read = readSnapshot(board)
        if (!read) throw new Error(`${label}: the board doesn’t read`)
        const own = hostSession(read)
        if (!own) throw new Error(`${label}: the board can’t be hosted from`)
        // Compared as text first: it's what is saved, and toBe is quick.
        if (serialize(own) !== serialize(s)) expect(own, label).toEqual(s)
        expect(serialize(own), label).toBe(serialize(s))
        // Production's page reads it as it reads its own, and a phone rebuilds the board it shows today.
        const today = prodBuild(s)
        const asText = (v: unknown) => JSON.stringify(fromDb(v))
        if (asText(prodRead(board)) !== asText(today)) expect(prodRead(board), label).toEqual(today)
        if (asText(sessionFromSnapshot(read)) !== asText(sessionFromSnapshot(today))) expect(sessionFromSnapshot(read), label).toEqual(sessionFromSnapshot(today))
      })
    }
    // The runs did reach what this is about.
    const reached = ['level', 'break', 'removed', 'closing', 'closed', 'replaced', 'ended with a start time', 'ended without one']
    if (locksOffered(play, format)) reached.push('partner')
    if (matchesOffered(format)) reached.push('match')
    if (play === 'doubles' && ['fair', 'skill-groups', 'winners-losers', 'winners-split'].includes(format)) reached.push('order')
    expect(reached.filter((what) => !seen.has(what)), 'never came up').toEqual([])
    expect(games, 'games in the longest session').toBeGreaterThanOrEqual(25)
  })
})

// ---------- pages from before ----------

describe('today’s production page and the new board (T12.4)', () => {
  it('reads it, and gets the board its own organizer’s page would send', () => {
    for (const make of [rich, plain, singles]) {
      const board = wire(make())
      expect(board.save).toBe(6)
      expect(prodRead(board)).toEqual(prodBuild(make()))
    }
  })
})

// ---------- size ----------

/** This many players, everyone with a level, and games played till there are this many; long names, and one player replaced in every tenth game. */
function longNight(players: number, games: number, inPairs: boolean): Session {
  const people = Array.from({ length: players }, (_, i): NewPlayer => ({ name: `Maria Concepción Villanueva ${i + 1}`, level: ((i % 3) + 1) as Level }))
  const pairs = people.flatMap((p, i): [NewPlayer, NewPlayer][] => (i % 2 ? [] : [[p, people[i + 1]]]))
  let s = fillCourts(createSession({ format: 'fair', courts: 12, title: 'Saturday Open Play (ALL LEVELS)', ...(inPairs ? { pairs } : { names: people }) }), T1)
  for (let i = 0; s.games.length < games; i++) {
    const g = s.games.filter((x) => x.status === 'playing')[i % 12]
    if (i % 10 === 0) s = attempt(s, () => replacePlayer(s, g.id, g.teamB[0], undefined, 'front'))
    s = fillCourts(recordScore(s, g.id, 11, 10, T1), T1 + i * 60_000)
  }
  return s
}

/** The most 64 players and 200 games can hold: everyone paired with a level, every game with an order and a replaced player. */
function fullestNight(): Session {
  const id = (i: number) => `p${(i % 64) + 1}`
  const players = Array.from({ length: 64 }, (_, i) => ({
    id: id(i),
    name: `Maria Concepción Villanueva ${i + 1}`,
    status: i < 48 ? ('playing' as const) : ('waiting' as const),
    level: 3 as const,
    partner: id(i % 2 ? i - 1 : i + 1),
  }))
  const games = Array.from({ length: 200 }, (_, i): Game => {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => id((i % 12) * 4 + k))
    const ended = i < 188
    return {
      id: `g${i + 1}`,
      court: (i % 12) + 1,
      teamA: [a, b],
      teamB: [c, d],
      status: ended ? 'scored' : 'playing',
      ...(ended ? { scoreA: 11, scoreB: 10 } : {}),
      replaced: [id(60)],
      order: [a, b, c, d],
      startedAt: T1 + i * 60_000,
    }
  })
  // Courts 9 to 12 take games 189 to 192, so each playing game is on a court of its own.
  return { title: 'Saturday Open Play (ALL LEVELS)', play: 'doubles', format: 'fair', courts: 12, players, line: players.slice(48).map((p) => p.id), games }
}

describe('the size of a whole board (T12.4): 64 KB, as the database counts it', () => {
  it.each<[string, () => Session]>([
    ['solos, played', () => longNight(64, 200, false)],
    ['pairs, played', () => longNight(64, 200, true)],
    ['with every field on every player and game', fullestNight],
  ])('64 players and 200 games fit whole: %s', (_label, make) => {
    const s = make()
    expect([s.players.length, s.games.length]).toEqual([64, 200])
    expect(deserialize(serialize(s)), 'the engine takes this session').not.toBeNull()
    const board = buildSnapshot(s)
    expect(board.save).toBe(6)
    expect(dbBytes(board)).toBeLessThanOrEqual(65_536)
    expect(snapshotFits(board)).toBe(true)
    expect(serialize(hosted(fromDb(board))!)).toBe(serialize(s))
  })

  /** An old board with its first name padded until it is exactly this size in the database. */
  function oldBoardOf(size: number, filler = 'a', name = ''): LiveSnapshot {
    const board = prodBuild(rich())
    board.players[0].name = name
    board.players[0].name += filler.repeat(size - dbBytes(board))
    expect(dbBytes(board)).toBe(size)
    return board
  }

  it('counts as the database does: 65,536 bytes fit and read, 65,537 don’t', () => {
    // `select octet_length($1::jsonb::text)` on the local stack, 2026-12-30: the space after each colon and comma counts.
    expect(dbBytes({ v: 1, title: 'a, b: "c" ñ 🏓', players: [{ id: 'p1', level: 3 }], line: [], ahead: [0, null] })).toBe(111)
    expect(MAX_SNAPSHOT_BYTES).toBe(65_536)
    const fits = oldBoardOf(65_536)
    expect(snapshotFits(fits)).toBe(true)
    expect(readSnapshot(fromDb(fits))).toEqual(fits)
    const over = oldBoardOf(65_537)
    expect(plainBytes(over), 'without those spaces it would fit').toBeLessThan(65_536)
    expect(snapshotFits(over)).toBe(false)
    expect(readSnapshot(fromDb(over))).toBeNull()
  })

  it('a comma, a colon or a quote in a name is a letter like any other', () => {
    const name = 'Cruz, Ana: "Ace" \\ {1, 2} [3: 4], '.repeat(200)
    const fits = oldBoardOf(65_536, 'a', name)
    expect(snapshotFits(fits)).toBe(true)
    expect(readSnapshot(fromDb(fits))).not.toBeNull()
    expect(snapshotFits(oldBoardOf(65_537, 'a', name))).toBe(false)
  })

  /** The session with its first name made longer, so its whole board is exactly this size in the database. */
  function wholeBoardOf(size: number): Session {
    const s = rich()
    const whole = buildSnapshot(s)
    expect(whole.save, 'the whole board').toBe(6)
    s.players[0].name += 'a'.repeat(size - dbBytes(whole))
    return s
  }

  it('the whole board goes out up to 65,536 bytes', () => {
    const s = wholeBoardOf(65_536)
    const board = buildSnapshot(s)
    expect(dbBytes(board)).toBe(65_536)
    expect(hosted(fromDb(board))).toEqual(s)
  })

  it('a byte more, and it is the board production’s page sends: players follow as today, nobody hosts from it', () => {
    const s = wholeBoardOf(65_537)
    const board = buildSnapshot(s)
    expect(board).toEqual(prodBuild(s))
    expect(Object.keys(board).sort()).toEqual(Object.keys(prodBuild(s)).sort())
    expect(snapshotFits(board)).toBe(true)
    const read = readSnapshot(fromDb(board))
    expect(read).toEqual(board)
    expect(sessionFromSnapshot(read!).games).toHaveLength(5)
    expect(hostSession(read!)).toBeNull()
  })

  it('too big even without them: it still says so', () => {
    const s = wholeBoardOf(80_000)
    expect(buildSnapshot(s)).not.toHaveProperty('save')
    expect(snapshotFits(buildSnapshot(s))).toBe(false)
  })
})
