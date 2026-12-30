/**
 * The live snapshot: the board, built on the organizer's device from a session and published with
 * `publish_live_stack` (court-booking-system docs/PLATFORM.md §4 "Live stacks"). The database checks only the size,
 * that it is an object and its `v`; the rest is ours. A player's phone shows part of it (`sessionFromSnapshot`); a
 * co-host's device rebuilds the whole session from it (`hostSession`, T12.4). Nothing secret goes in it.
 */
import { deserialize, gamesAhead, MAX_COURTS, MAX_SCORE, MAX_TITLE, MIN_COURTS, SESSION_VERSION } from '../engine'
import type { Format, Game, GameStatus, Level, Play, Player, PlayerStatus, Session, Team } from '../types'

/**
 * The latest snapshot format. v2 (T9.3) is written only for a Winner only session (`scoring: 'winner'`, each scored
 * game's `winner`); a Points session still writes v1, so a phone on an older page keeps following it. Both are read.
 */
export const SNAPSHOT_VERSION = 2
export const MAX_SNAPSHOT_BYTES = 64 * 1024
/** The save version the first boards with `save` had (T12.4). */
const FIRST_SAVE = 6

export type SnapshotPlayer = {
  id: string
  name: string
  status: PlayerStatus
  /** For a host (T12.4), like `partner`. */
  level?: Level
  partner?: string
}

export type SnapshotGame = {
  id: string
  court: number
  /** Player ids, one a side in singles and two in doubles. */
  teamA: string[]
  teamB: string[]
  status: GameStatus
  scoreA?: number
  scoreB?: number
  /** v2 only: a Winner only game's winning team. */
  winner?: 'A' | 'B'
  /** T10.2: when a playing game went on court, epoch ms. No new `v`: an older page drops fields it doesn't know. */
  startedAt?: number
  /** For a host (T12.4), like the two after it: `Game.replaced`. */
  replaced?: string[]
  order?: string[]
  /** When an ended game went on court. Not `startedAt`: pages from before T12.4 refuse that on a game that isn't playing. */
  wentOnAt?: number
}

/** A fixed match waiting its turn, as in the session (`FixedMatch`). */
export type SnapshotMatch = { teamA: Team; teamB: Team }

export type LiveSnapshot = {
  v: 1 | 2
  /** v2 only (T9.3). */
  scoring?: 'winner'
  title: string
  play: Play
  format: Format
  /** The highest court number in use. */
  courts: number
  /** The closed court numbers below it, lowest first, when there are any. No new `v`: an older page shows them as free. */
  closed?: number[]
  players: SnapshotPlayer[]
  /** Waiting player ids, front of the line first. */
  line: string[]
  /**
   * How many games go on before each waiting player's, beside `line` (T10.6a). Only in Fair rotation, and only when
   * pairs or fixed matches make it differ from counting the line by the courtful: a player's phone uses neither. Null for
   * a player the line doesn't settle (a lone solo among pairs).
   */
  ahead?: (number | null)[]
  /** Every game in the order it went on court. */
  games: SnapshotGame[]
  /**
   * T12.4: the board holds all a host needs, as a save of this version (`SESSION_VERSION`) would. Absent on a board from
   * an older page, and on one too big to carry it all; the fields for a host are then absent too.
   */
  save?: number
  /** For a host (T12.4), like `matches`: as in the session, when there are any. */
  closing?: number[]
  matches?: SnapshotMatch[]
}

const FORMATS: readonly Format[] = [
  'fair',
  'winners-split',
  'americano',
  'round-robin',
  'mexicano',
  'skill-groups',
  'winners-losers',
]
const PLAYS: readonly Play[] = ['singles', 'doubles']
const PLAYER_STATUSES: readonly PlayerStatus[] = ['waiting', 'playing', 'out', 'removed']
const GAME_STATUSES: readonly GameStatus[] = ['playing', 'scored', 'skipped', 'cancelled']

const encoder = new TextEncoder()

/** The spaces the database's JSON text has and ours doesn't: one after each colon and comma between values. */
function spaces(v: unknown): number {
  if (typeof v !== 'object' || v === null) return 0
  const values = Object.values(v)
  const own = Array.isArray(v) ? values.length - 1 : 2 * values.length - 1
  return values.reduce<number>((sum, x) => sum + spaces(x), Math.max(0, own))
}

/** True when the snapshot is at most 64 KB as the server counts it: the UTF-8 bytes of its `jsonb` as text. */
export function snapshotFits(snapshot: object): boolean {
  const json = JSON.stringify(snapshot)
  return encoder.encode(json).length + spaces(JSON.parse(json)) <= MAX_SNAPSHOT_BYTES
}

const copyMatch = (m: SnapshotMatch): SnapshotMatch => ({ teamA: [...m.teamA] as Team, teamB: [...m.teamB] as Team })

const toSnapshotPlayer = ({ id, name, status, level, partner }: Player, whole: boolean): SnapshotPlayer => ({
  id,
  name,
  status,
  ...(whole && level !== undefined ? { level } : {}),
  ...(whole && partner !== undefined ? { partner } : {}),
})

function toSnapshotGame(game: Game, whole: boolean): SnapshotGame {
  const { startedAt } = game
  return {
    id: game.id,
    court: game.court,
    teamA: [...game.teamA],
    teamB: [...game.teamB],
    status: game.status,
    ...(game.scoreA !== undefined ? { scoreA: game.scoreA } : {}),
    ...(game.scoreB !== undefined ? { scoreB: game.scoreB } : {}),
    ...(game.winner !== undefined ? { winner: game.winner } : {}),
    ...(game.status === 'playing' && startedAt !== undefined ? { startedAt } : {}),
    ...(whole && game.replaced ? { replaced: [...game.replaced] } : {}),
    ...(whole && game.order ? { order: [...game.order] } : {}),
    ...(whole && game.status !== 'playing' && startedAt !== undefined ? { wentOnAt: startedAt } : {}),
  }
}

/** Projects a session onto the snapshot; `whole`: with all a host needs, not only what players see. */
function project(session: Session, whole: boolean): LiveSnapshot {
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
    players: session.players.map((p) => toSnapshotPlayer(p, whole)),
    line: [...session.line],
    ...(ahead.some((n, i) => n !== Math.floor(i / perCourt)) ? { ahead } : {}),
    games: session.games.map((g) => toSnapshotGame(g, whole)),
    ...(whole ? { save: SESSION_VERSION } : {}),
    ...(whole && session.closing?.length ? { closing: [...session.closing] } : {}),
    ...(whole && session.matches?.length ? { matches: session.matches.map(copyMatch) } : {}),
  }
}

/**
 * The board to publish. The session is not changed. One too big for all a host needs goes out without it, so players
 * still follow a very long session.
 */
export function buildSnapshot(session: Session): LiveSnapshot {
  const whole = project(session, true)
  return snapshotFits(whole) ? whole : project(session, false)
}

/**
 * The session a player's phone shows, rebuilt from a snapshot so the board's helpers (standings, streaks) work on
 * it. What only a host needs (levels, pairs, matches, closing courts) is left out. Arrays are fresh copies.
 */
export function sessionFromSnapshot(snapshot: LiveSnapshot): Session {
  return {
    title: snapshot.title,
    play: snapshot.play,
    format: snapshot.format,
    courts: snapshot.courts,
    ...(snapshot.closed ? { closed: [...snapshot.closed] } : {}),
    players: snapshot.players.map(({ id, name, status }) => ({ id, name, status })),
    line: [...snapshot.line],
    games: snapshot.games.map((g) => ({
      id: g.id,
      court: g.court,
      teamA: [...g.teamA] as Team,
      teamB: [...g.teamB] as Team,
      status: g.status,
      ...(g.scoreA !== undefined ? { scoreA: g.scoreA } : {}),
      ...(g.scoreB !== undefined ? { scoreB: g.scoreB } : {}),
      ...(g.winner !== undefined ? { winner: g.winner } : {}),
      ...(g.startedAt !== undefined ? { startedAt: g.startedAt } : {}),
    })),
    ...(snapshot.scoring === 'winner' ? { scoring: 'winner' as const } : {}),
  }
}

/**
 * The organizer's own session, rebuilt from a snapshot that holds all of it (T12.4), and checked by the same rules as a
 * save. Null when the snapshot doesn't: a page from before T12.4 published it, or the board was too big.
 */
export function hostSession(snapshot: LiveSnapshot): Session | null {
  if (snapshot.save === undefined) return null
  const session = {
    ...sessionFromSnapshot(snapshot),
    players: snapshot.players,
    games: snapshot.games.map(({ wentOnAt, ...g }) => (wentOnAt === undefined ? g : { ...g, startedAt: wentOnAt })),
    closing: snapshot.closing,
    matches: snapshot.matches,
  }
  return deserialize(JSON.stringify({ version: snapshot.save, session }))
}

type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => list.includes(v as T)
const isList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr)
const isMatch = (v: unknown): v is SnapshotMatch => isObj(v) && isList(v.teamA) && isList(v.teamB)

/** A game's fields for a host, as fresh copies; null when one has the wrong shape. */
function hostFields({ status, replaced, order, wentOnAt }: Obj): Pick<SnapshotGame, 'replaced' | 'order' | 'wentOnAt'> | null {
  if (replaced !== undefined && !isList(replaced)) return null
  if (order !== undefined && !isList(order)) return null
  if (wentOnAt !== undefined && (status === 'playing' || !isInt(wentOnAt, 0, Number.MAX_SAFE_INTEGER))) return null
  return {
    ...(replaced ? { replaced: [...replaced] } : {}),
    ...(order ? { order: [...order] } : {}),
    ...(wentOnAt !== undefined ? { wentOnAt } : {}),
  }
}

/**
 * Checks a snapshot read from the database or from storage. Returns a fresh copy holding only the snapshot's
 * fields, or null for an unknown `v`, a snapshot over 64 KB, or any bad shape. It never guesses. What a host needs is
 * read only beside a `save` this page knows; a newer page's board is read as players see it, like an older page's.
 */
export function readSnapshot(value: unknown): LiveSnapshot | null {
  if (!isObj(value) || (value.v !== 1 && value.v !== 2)) return null
  const v = value.v
  // v2 is a Winner only board; v1 has no scoring field.
  if (v === 2 ? value.scoring !== 'winner' : 'scoring' in value) return null
  const winnerOnly = v === 2
  if (!snapshotFits(value)) return null

  const { title, play, format, courts, closed: rawClosed, players: rawPlayers, line: rawLine, ahead: rawAhead, games: rawGames } = value
  if (!isStr(title) || Array.from(title).length > MAX_TITLE) return null
  if (!oneOf(PLAYS, play) || !oneOf(FORMATS, format)) return null
  if (!isInt(courts, MIN_COURTS, MAX_COURTS)) return null
  // Lowest first, each once, all under `courts`, which is an open court.
  if (rawClosed !== undefined && !(Array.isArray(rawClosed) && rawClosed.length > 0 && rawClosed.every((c, i) => isInt(c, 1, courts - 1) && (i === 0 || c > rawClosed[i - 1])))) return null
  const closed = rawClosed as number[] | undefined
  if (!Array.isArray(rawPlayers) || !Array.isArray(rawLine) || !Array.isArray(rawGames)) return null
  if (value.save !== undefined && !isInt(value.save, FIRST_SAVE, Number.MAX_SAFE_INTEGER)) return null
  const save = value.save !== undefined && value.save <= SESSION_VERSION ? value.save : undefined
  const whole = save !== undefined

  const players: SnapshotPlayer[] = []
  for (const p of rawPlayers) {
    if (!isObj(p) || !isStr(p.id) || !isStr(p.name) || !oneOf(PLAYER_STATUSES, p.status)) return null
    // A bad level or partner is refused with the whole board, below.
    players.push(toSnapshotPlayer(p as unknown as Player, whole))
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

  const games: SnapshotGame[] = []
  for (const g of rawGames) {
    // A finished game may sit on a court that has closed (T9.4); a playing game is on an open court.
    if (!isObj(g) || !isStr(g.id) || !isInt(g.court, 1, g.status === 'playing' ? courts : MAX_COURTS)) return null
    if (g.status === 'playing' && closed?.includes(g.court)) return null
    const teamA = teamOf(g.teamA)
    const teamB = teamOf(g.teamB)
    if (!teamA || !teamB || !oneOf(GAME_STATUSES, g.status)) return null
    const { scoreA, scoreB, winner, startedAt } = g
    if (scoreA !== undefined && !isInt(scoreA, 0, MAX_SCORE)) return null
    if (scoreB !== undefined && !isInt(scoreB, 0, MAX_SCORE)) return null
    // Winner only: a scored game names its winner and has no scores; nothing else has a winner.
    if (winnerOnly && g.status === 'scored' && (!(winner === 'A' || winner === 'B') || scoreA !== undefined || scoreB !== undefined)) return null
    if ((!winnerOnly || g.status !== 'scored') && winner !== undefined) return null
    if (startedAt !== undefined && (g.status !== 'playing' || !isInt(startedAt, 0, Number.MAX_SAFE_INTEGER))) return null
    const forHost = whole ? hostFields(g) : {}
    if (!forHost) return null
    games.push({
      id: g.id,
      court: g.court,
      teamA,
      teamB,
      status: g.status,
      ...(scoreA !== undefined ? { scoreA } : {}),
      ...(scoreB !== undefined ? { scoreB } : {}),
      ...(winner === 'A' || winner === 'B' ? { winner } : {}),
      ...(startedAt !== undefined ? { startedAt } : {}),
      ...forHost,
    })
  }

  const board: LiveSnapshot = { v, ...(winnerOnly ? { scoring: 'winner' as const } : {}), title, play, format, courts, ...(closed ? { closed: [...closed] } : {}), players, line, ...(ahead ? { ahead: [...ahead] } : {}), games }
  if (!whole) return board
  const { closing, matches } = value
  if (closing !== undefined && !Array.isArray(closing)) return null
  if (matches !== undefined && !(Array.isArray(matches) && matches.every(isMatch))) return null
  board.save = save
  if (closing) board.closing = [...closing]
  if (matches) board.matches = matches.map(copyMatch)
  // The rules of a save decide whether it all holds together: levels, partners, matches, closing courts and orders.
  return hostSession(board) ? board : null
}
