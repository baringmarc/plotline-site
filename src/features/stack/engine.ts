/**
 * PaddleLine engine: pure functions over a session (SPEC §4 "PaddleLine rules").
 * Every action returns a new session and never mutates its input. A broken rule throws a
 * `StackError` and changes nothing.
 */
import { roundRobinOrder } from './schedule'
import type { FixedMatch, Format, Game, Level, Play, Player, Scoring, Session, StandingRow, Team } from './types'

export type StackErrorCode =
  | 'bad-format'
  | 'bad-courts'
  | 'bad-combo'
  | 'bad-title'
  | 'bad-level'
  | 'needs-pair'
  | 'tie'
  | 'bad-score'
  | 'low-score'
  | 'bad-scoring'
  | 'not-found'
  | 'not-waiting'
  | 'game-over'
  | 'on-court'
  | 'bad-pair'
  | 'nobody-waiting'
  | 'bad-match'
  | 'in-match'

export class StackError extends Error {
  readonly code: StackErrorCode
  constructor(code: StackErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'StackError'
    this.code = code
  }
}

export const MIN_COURTS = 1
export const MAX_COURTS = 12
export const MAX_SCORE = 99
/** The winning side's lowest score (T9.2: a typed "1" for "11" went through once). Stored games below it still load. */
export const MIN_WINNING_SCORE = 11
export const MAX_TITLE = 60
export const LEVELS: readonly Level[] = [1, 2, 3]
/** Winners stay, split up: a player goes off after this many wins in a row on one court. */
export const WIN_CAP = 2
/** Americano pairs are searched exactly up to this many players going on together. */
const EXACT_PAIRING_LIMIT = 24
/** Step limit for the pairing search, so a phone never hangs. */
const SEARCH_STEPS = 200_000
/** The same for mixing the courts filled together; enough for every way to fill three (T10.6c). */
const MIX_STEPS = 400_000
/** Americano: of the players level on turns, how many from the front of the line are tried for a court, every four of them. */
const MIX_POOL = 12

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
export const SCORINGS: readonly Scoring[] = ['points', 'winner']
/** Version 2's session-wide teams choice (T8.3–T8.8), read only to load old saves. */
const V2_TEAMS = ['open', 'fixed']
export const SESSION_VERSION = 6
/** Version 5 (T9.6–T10.1): today's fields without start times. */
const V5 = 5
/** Version 4 (T9.3–T9.5): version 5's fields without fixed matches. */
const V4 = 4

/** A player to add: a name, or a name with a skill level. */
export type NewPlayer = string | { name: string; level?: Level }

// ---------- helpers ----------

const clone = (s: Session): Session => ({
  title: s.title,
  play: s.play,
  format: s.format,
  courts: s.courts,
  players: s.players.map((p) => ({ ...p })),
  line: [...s.line],
  games: s.games.map((g) => ({
    ...g,
    teamA: [...g.teamA] as Team,
    teamB: [...g.teamB] as Team,
    ...(g.replaced ? { replaced: [...g.replaced] } : {}),
    ...(g.order ? { order: [...g.order] } : {}),
  })),
  ...(s.scoring === 'winner' ? { scoring: 'winner' as const } : {}),
  ...(s.closed?.length ? { closed: [...s.closed] } : {}),
  ...(s.closing?.length ? { closing: [...s.closing] } : {}),
  ...(s.matches?.length ? { matches: s.matches.map((m) => ({ teamA: [...m.teamA] as Team, teamB: [...m.teamB] as Team })) } : {}),
})

/** Fixed matches (T9.6; SPEC §4 "Fixed matches"): offered where the line decides who plays. */
export const matchesOffered = (format: Format): boolean => format === 'fair' || format === 'skill-groups' || format === 'winners-losers'

const membersOf = (m: FixedMatch) => [...m.teamA, ...m.teamB]

/** The waiting fixed match holding this player, if any. */
const matchOf = (s: Session, id: string): FixedMatch | undefined => s.matches?.find((m) => membersOf(m).includes(id))

/** Drops these matches (in place); the field goes when none is left. */
const dropMatches = (s: Session, gone: FixedMatch[]) => {
  if (!s.matches || gone.length === 0) return
  const left = s.matches.filter((m) => !gone.includes(m))
  if (left.length) s.matches = left
  else delete s.matches
}

/** Cancels every match holding one of these players; everyone stays where they stand. */
const cancelMatchesOf = (s: Session, ids: string[]) =>
  dropMatches(s, (s.matches ?? []).filter((m) => membersOf(m).some((id) => ids.includes(id))))

/** How the session keeps results (T9.3): absent means Points. */
export const scoringOf = (s: Session): Scoring => s.scoring ?? 'points'

/** The winning team of a scored game, from its `winner` (Winner only) or its scores; null for any other game. */
export function gameWinner(g: Game): 'A' | 'B' | null {
  if (g.status !== 'scored') return null
  if (g.winner === 'A' || g.winner === 'B') return g.winner
  if (g.scoreA === undefined || g.scoreB === undefined || g.scoreA === g.scoreB) return null
  return g.scoreA > g.scoreB ? 'A' : 'B'
}

const nameKey = (name: string) => name.trim().toLocaleLowerCase()

/** Players a court takes: 2 in singles, 4 in doubles. */
const perCourt = (s: Pick<Session, 'play'>) => (s.play === 'singles' ? 2 : 4)

const playerById = (s: Session) => new Map(s.players.map((p) => [p.id, p]))

/** Whether two players are locked to each other. */
const lockedTogether = (s: Session, a: string, b: string) => s.players.find((p) => p.id === a)?.partner === b

/** A team as sides: one locked pair, or its players one by one. */
const teamSides = (s: Session, team: Team): string[][] =>
  team.length === 2 && lockedTogether(s, team[0], team[1]!) ? [[...team]] : team.map((id) => [id])

/**
 * The players in the order they came on: the game's `order` if it has one (T10.1), else sides alternating between the
 * teams, team A's first (A1, B1, A2, B2; a locked pair is one side, its partners kept together, so partners stay next
 * to each other in the line).
 */
const cameOn = (s: Session, g: Game): string[] => {
  if (g.order) return [...g.order]
  const a = teamSides(s, g.teamA)
  const b = teamSides(s, g.teamB)
  const out: string[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i]) out.push(...a[i])
    if (b[i]) out.push(...b[i])
  }
  return out
}

const inGame = (g: Game) => [...g.teamA, ...g.teamB]

const findPlayer = (s: Session, id: string): Player => {
  const p = s.players.find((x) => x.id === id)
  if (!p || p.status === 'removed') throw new StackError('not-found', `No player ${id}`)
  return p
}

/** The player and, if locked, their partner, in the order they joined the session. */
const unitOf = (s: Session, p: Player): string[] => {
  if (!p.partner) return [p.id]
  const order = (id: string) => s.players.findIndex((x) => x.id === id)
  return [p.id, p.partner].sort((a, b) => order(a) - order(b))
}

const setStatus = (s: Session, ids: string[], status: Player['status']) => {
  for (const p of s.players) if (ids.includes(p.id)) p.status = status
}

const nextPlayerId = (s: Session) => `p${s.players.length + 1}`
const nextGameId = (s: Session) => `g${s.games.length + 1}`

const playingGames = (s: Session) => s.games.filter((g) => g.status === 'playing')

/** The numbers of the courts in use, lowest first; a closing court is still one of them (SPEC §4 "Courts during a session"). */
export const openCourts = (s: Pick<Session, 'courts' | 'closed'>): number[] =>
  Array.from({ length: s.courts }, (_, i) => i + 1).filter((c) => !s.closed?.includes(c))

/** Whether this court closes once its game ends. */
export const isClosing = (s: Session, court: number): boolean => s.closing?.includes(court) === true

const freeCourts = (s: Session): number[] => {
  const busy = new Set(playingGames(s).map((g) => g.court))
  return openCourts(s).filter((c) => !busy.has(c))
}

/** Puts two teams on a court and takes their players out of the line. */
const startTeams = (s: Session, court: number, teamA: Team, teamB: Team) => {
  const ids = [...teamA, ...teamB]
  s.games.push({ id: nextGameId(s), court, teamA, teamB, status: 'playing' })
  s.line = s.line.filter((id) => !ids.includes(id))
  setStatus(s, ids, 'playing')
}

/** How many of the session's games these two have been partners in; cancelled games don't count. */
const timesPartnered = (s: Session, a: string, b: string) =>
  s.games.filter((g) => g.status !== 'cancelled' && [g.teamA, g.teamB].some((t) => t.includes(a) && t.includes(b))).length

/**
 * Splits four solos (front of the line first) so the partners have played together the fewest times this session
 * (T10.1; SPEC §4 "Fair rotation"). Ties go to 1 & 3 against 2 & 4, then 1 & 4 against 2 & 3, then 1 & 2 against 3 & 4.
 */
const splitSolos = (s: Session, [a, b, c, d]: string[]): [Team, Team] => {
  const splits: [[string, string], [string, string]][] = [
    [[a, c], [b, d]],
    [[a, d], [b, c]],
    [[a, b], [c, d]],
  ]
  const repeats = splits.map(([t, u]) => timesPartnered(s, ...t) + timesPartnered(s, ...u))
  return splits[repeats.indexOf(Math.min(...repeats))]
}

/**
 * Teams up the sides taken for a court (front of the line first): singles 1 against 2; two pairs play each other;
 * a pair plays the two solos; four solos are split by `splitSolos`. Team A holds the side that came first.
 */
const teamUp = (s: Session, sides: string[][]): [Team, Team] => {
  if (sides.length === 2) return [sides[0] as Team, sides[1] as Team]
  const pair = sides.find((x) => x.length === 2)
  const solos = sides.filter((x) => x.length === 1).map((x) => x[0])
  if (pair) return sides[0] === pair ? [pair as Team, solos as Team] : [solos as Team, pair as Team]
  return splitSolos(s, solos)
}

const toBack = (s: Session, ids: string[]) => {
  s.line = [...s.line.filter((id) => !ids.includes(id)), ...ids]
  setStatus(s, ids, 'waiting')
}

const toFront = (s: Session, ids: string[]) => {
  s.line = [...ids, ...s.line.filter((id) => !ids.includes(id))]
  setStatus(s, ids, 'waiting')
}

const isTurn = (g: Game) => g.status === 'scored' || g.status === 'skipped'

const turnsPlayed = (s: Session): Map<string, number> => {
  const turns = new Map<string, number>()
  for (const g of s.games) if (isTurn(g)) for (const id of inGame(g)) turns.set(id, (turns.get(id) ?? 0) + 1)
  return turns
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** Winners still on a court after its last game, with their current run of wins there. */
const winStreaks = (s: Session, court: number): Map<string, number> => {
  let staying = new Map<string, number>()
  for (const g of s.games) {
    if (g.court !== court || g.status === 'playing') continue
    // A run lasts only while every winner stays on: a game without one of them starts afresh (T9.4 review).
    // A winner replaced mid-game (T9.5) left on purpose; the others' runs carry on.
    if (g.status !== 'scored' || ![...staying.keys()].every((id) => inGame(g).includes(id) || g.replaced?.includes(id))) {
      staying = new Map()
      if (g.status !== 'scored') continue
    }
    const winners = gameWinner(g) === 'A' ? g.teamA : g.teamB
    const next = new Map<string, number>()
    for (const w of winners) next.set(w, (staying.get(w) ?? 0) + 1)
    staying = [...next.values()].some((n) => n >= WIN_CAP) ? new Map() : next
  }
  return staying
}

const isLevel = (v: unknown): v is Level => LEVELS.includes(v as Level)

/** Normalizes a NewPlayer; throws `bad-level` for a level outside 1–3. */
const readNew = (p: NewPlayer): { name: string; level?: Level } => {
  if (typeof p === 'string') return { name: p.trim() }
  const name = typeof p?.name === 'string' ? p.name.trim() : ''
  if (p?.level !== undefined && !isLevel(p.level)) throw new StackError('bad-level', 'Levels are 1–3')
  return p.level === undefined ? { name } : { name, level: p.level }
}

const takenNames = (s: Session) => new Set(s.players.filter((p) => p.status !== 'removed').map((p) => nameKey(p.name)))

const pushPlayer = (s: Session, entry: { name: string; level?: Level }): string => {
  const id = nextPlayerId(s)
  s.players.push({ id, name: entry.name, status: 'waiting', ...(entry.level !== undefined ? { level: entry.level } : {}) })
  s.line.push(id)
  return id
}

/** Combinations that aren't offered (SPEC §4 "Combinations"). */
const comboOk = (format: Format, play: Play) => !(play === 'singles' && format === 'winners-split')

/** Whether players can be locked as pairs: doubles, and not the formats that rotate partners (SPEC §4 "Pair locks"). */
export const locksOffered = (play: Play, format: Format): boolean =>
  play === 'doubles' && format !== 'americano' && format !== 'mexicano'

/** A Round Robin started with pairs: all its players are paired (SPEC §4 "Combinations"). */
const pairedRoundRobin = (s: Session) => s.format === 'round-robin' && s.players.some((p) => p.partner !== undefined)

/** Formats that take the waiting players with the fewest turns, not the front of the line (SPEC §4 "Formats"). */
export const picksByTurns = (format: Format): boolean => format === 'americano' || format === 'mexicano'

// ---------- session ----------

export function createSession(opts: {
  format: Format
  courts: number
  title?: string
  play?: Play
  names?: NewPlayer[]
  pairs?: [NewPlayer, NewPlayer][]
  /** Names from `names` to lock as pairs, each standing at its further-back partner's spot (the start screen). */
  locks?: [string, string][]
  /** T9.3: Points (the default) or Winner only. */
  scoring?: Scoring
}): Session {
  const play = opts.play ?? 'doubles'
  const scoring = opts.scoring ?? 'points'
  if (!SCORINGS.includes(scoring)) throw new StackError('bad-scoring', `Unknown scoring ${String(opts.scoring)}`)
  if (!FORMATS.includes(opts.format)) throw new StackError('bad-format', `Unknown format ${String(opts.format)}`)
  if (!PLAYS.includes(play)) throw new StackError('bad-combo', 'Unknown play')
  if (!comboOk(opts.format, play)) throw new StackError('bad-combo', `${opts.format} isn't offered in ${play}`)
  if (!Number.isInteger(opts.courts) || opts.courts < MIN_COURTS || opts.courts > MAX_COURTS) {
    throw new StackError('bad-courts', `Courts must be ${MIN_COURTS}–${MAX_COURTS}`)
  }
  const title = (opts.title ?? '').trim()
  if (Array.from(title).length > MAX_TITLE) throw new StackError('bad-title', `Titles are at most ${MAX_TITLE} characters`)
  const pairs = opts.pairs ?? []
  const names = opts.names ?? []
  if (pairs.length && !locksOffered(play, opts.format)) throw new StackError('bad-combo', `No pairs in ${opts.format} ${play}`)
  const locks = opts.locks ?? []
  if (locks.length && !locksOffered(play, opts.format)) throw new StackError('bad-combo', `No pairs in ${opts.format} ${play}`)
  const empty: Session = { title, play, format: opts.format, courts: opts.courts, players: [], line: [], games: [], ...(scoring === 'winner' ? { scoring } : {}) }
  const s = pushPairs(pushPlayers(empty, names), pairs)
  for (const [a, b] of locks) {
    const ids = [a, b].map((n) => s.players.find((p) => nameKey(p.name) === nameKey(n))?.id)
    if (!ids[0] || !ids[1]) throw new StackError('not-found', `No player ${!ids[0] ? a : b}`)
    lockAt(s, findPlayer(s, ids[0]), findPlayer(s, ids[1]))
  }
  if (opts.format === 'round-robin' && s.players.some((p) => p.partner !== undefined) && s.players.some((p) => p.partner === undefined)) {
    throw new StackError('needs-pair', 'Round Robin is all pairs or no pairs')
  }
  return s
}

/** Adds players to the back of the line. An all-pairs Round Robin takes pairs only (`needs-pair`). */
export function addPlayers(session: Session, names: NewPlayer[]): Session {
  if (pairedRoundRobin(session)) throw new StackError('needs-pair', 'This Round Robin is played in pairs')
  return pushPlayers(session, names)
}

function pushPlayers(session: Session, names: NewPlayer[]): Session {
  const entries = names.map(readNew)
  const s = clone(session)
  const taken = takenNames(s)
  for (const entry of entries) {
    const key = nameKey(entry.name)
    if (!entry.name || taken.has(key)) continue
    taken.add(key)
    pushPlayer(s, entry)
  }
  return s
}

/**
 * Adds locked pairs to the back of the line, partners together. A pair with a bad name is skipped whole. Refused
 * (`bad-combo`) where locks aren't offered and in a Round Robin started without pairs.
 */
export function addPairs(session: Session, pairs: [NewPlayer, NewPlayer][]): Session {
  if (!locksOffered(session.play, session.format)) throw new StackError('bad-combo', 'No pairs in this format')
  if (session.format === 'round-robin' && session.players.length > 0 && !pairedRoundRobin(session)) {
    throw new StackError('bad-combo', 'This Round Robin is played without pairs')
  }
  return pushPairs(session, pairs)
}

function pushPairs(session: Session, pairs: [NewPlayer, NewPlayer][]): Session {
  const entries = pairs.map(([a, b]) => [readNew(a), readNew(b)] as const)
  const s = clone(session)
  const taken = takenNames(s)
  for (const [a, b] of entries) {
    const ka = nameKey(a.name)
    const kb = nameKey(b.name)
    if (!a.name || !b.name || ka === kb || taken.has(ka) || taken.has(kb)) continue
    taken.add(ka)
    taken.add(kb)
    const ia = pushPlayer(s, a)
    const ib = pushPlayer(s, b)
    s.players[s.players.length - 2].partner = ib
    s.players[s.players.length - 1].partner = ia
  }
  return s
}

/**
 * Locks two players as a pair (SPEC §4 "Pair locks"). Both must be off court; the pair stands at the spot of
 * whichever partner was further back, and if either is on a time out, both are.
 */
export function lockPair(session: Session, aId: string, bId: string): Session {
  if (!locksOffered(session.play, session.format) || session.format === 'round-robin') {
    throw new StackError('bad-combo', 'Pairs can’t be locked in this format')
  }
  const s = clone(session)
  const a = findPlayer(s, aId)
  const b = findPlayer(s, bId)
  if (matchOf(s, a.id) || matchOf(s, b.id)) throw new StackError('in-match', 'A player in a fixed match can’t be locked')
  if (a.id === b.id || a.partner !== undefined || b.partner !== undefined) throw new StackError('bad-pair', 'Pick two players not in a pair')
  if (a.status === 'playing' || b.status === 'playing') throw new StackError('on-court', 'Both players must be off court')
  lockAt(s, a, b)
  return s
}

/** Locks two players off court (in place): the pair stands at the further-back partner's spot, or rests if either is out. */
function lockAt(s: Session, a: Player, b: Player) {
  if (a.id === b.id || a.partner !== undefined || b.partner !== undefined) throw new StackError('bad-pair', 'Pick two players not in a pair')
  a.partner = b.id
  b.partner = a.id
  const unit = unitOf(s, a)
  if (a.status === 'waiting' && b.status === 'waiting') {
    const spot = Math.max(s.line.indexOf(a.id), s.line.indexOf(b.id))
    s.line = [...s.line.slice(0, spot + 1).filter((id) => !unit.includes(id)), ...unit, ...s.line.slice(spot + 1)]
  } else {
    setStatus(s, unit, 'out')
    s.line = s.line.filter((id) => !unit.includes(id))
  }
}

/** Unlocks a pair (either partner's id). Both stay where they are. Round Robin keeps its pairs (`bad-combo`). */
export function unlockPair(session: Session, playerId: string): Session {
  if (session.format === 'round-robin') throw new StackError('bad-combo', 'Round Robin keeps its pairs')
  const s = clone(session)
  const p = findPlayer(s, playerId)
  if (p.partner === undefined) throw new StackError('bad-pair', `${p.name} is not in a pair`)
  const partner = s.players.find((x) => x.id === p.partner)
  delete p.partner
  if (partner) delete partner.partner
  return s
}

/** Sets a player's skill level (1–3), or clears it with null. */
export function setLevel(session: Session, playerId: string, level: Level | null): Session {
  if (level !== null && !isLevel(level)) throw new StackError('bad-level', 'Levels are 1–3')
  const s = clone(session)
  const p = findPlayer(s, playerId)
  if (level === null) delete p.level
  else p.level = level
  return s
}

export function timeOut(session: Session, playerId: string): Session {
  const s = clone(session)
  const p = findPlayer(s, playerId)
  if (p.status !== 'waiting') throw new StackError('not-waiting', `${p.name} is not in the line`)
  const unit = unitOf(s, p)
  cancelMatchesOf(s, unit)
  setStatus(s, unit, 'out')
  s.line = s.line.filter((id) => !unit.includes(id))
  return s
}

export function backInLine(session: Session, playerId: string): Session {
  const s = clone(session)
  const p = findPlayer(s, playerId)
  if (p.status !== 'out') throw new StackError('not-waiting', `${p.name} is not on a time out`)
  toBack(s, unitOf(s, p))
  return s
}

export function removePlayer(session: Session, playerId: string): Session {
  const s = clone(session)
  const p = findPlayer(s, playerId)
  const unit = unitOf(s, p)
  cancelMatchesOf(s, unit)
  const game = playingGames(s).find((g) => inGame(g).includes(playerId))
  if (game) {
    game.status = 'cancelled'
    toFront(
      s,
      cameOn(s, game).filter((id) => !unit.includes(id)),
    )
  }
  s.line = s.line.filter((id) => !unit.includes(id))
  setStatus(s, unit, 'removed')
  closeIfDone(s)
  return s
}

// ---------- replacing a player on court ----------

/** The side going off for a replacement: a locked pair together (both on the same team), else the player alone. */
const outSide = (s: Session, g: Game, outId: string): string[] => {
  const team = g.teamA.includes(outId) ? g.teamA : g.teamB
  return teamSides(s, team).find((side) => side.includes(outId))!
}

/**
 * Who may come in for this player (T9.5), in line order: waiting solos for a solo; for a locked pair, waiting pairs,
 * and solos when two or more are waiting (a solo comes in with the next waiting solo).
 */
export function replaceCandidates(session: Session, gameId: string, outId: string): string[][] {
  const g = session.games.find((x) => x.id === gameId)
  if (!g || g.status !== 'playing' || !inGame(g).includes(outId)) return []
  const sides = freeSides(session)
  const solos = sides.filter((x) => x.length === 1)
  if (outSide(session, g, outId).length === 1) return solos
  return sides.filter((x) => x.length === 2 || solos.length >= 2)
}

/** The side that comes in for `inId` (or by default) for this outgoing side; null when nobody eligible waits. */
function incoming(s: Session, out: string[], inId: string | undefined): string[] | null {
  const sides = freeSides(s)
  const solos = sides.filter((x) => x.length === 1).map((x) => x[0])
  if (inId === undefined) {
    if (out.length === 1) return solos.length ? [solos[0]] : null
    // As a court fills (SPEC §4 "Sides"): the front pair, or two solos; a lone solo that can't make two keeps its place.
    return pickSides(sides, 2)?.flat() ?? null
  }
  const pick = sides.find((x) => x.includes(inId))!
  if (out.length === 1) return pick.length === 1 ? pick : null
  if (pick.length === 2) return pick
  const partner = solos.find((id) => id !== inId)
  return partner ? [inId, partner] : null
}

/** Who comes in by default for this player (T9.5); null when nobody eligible waits. */
export function nextIn(session: Session, gameId: string, outId: string): string[] | null {
  const g = session.games.find((x) => x.id === gameId)
  if (!g || g.status !== 'playing' || !inGame(g).includes(outId)) return null
  return incoming(session, outSide(session, g, outId), undefined)
}

/**
 * Replaces a player on court (T9.5; SPEC §4 "Players"): the incoming side takes the same team spot, the game keeps
 * its id and stays on, and the player (a locked pair together) goes to the front of the line or on a time out.
 */
export function replacePlayer(session: Session, gameId: string, outId: string, inId: string | undefined, to: 'front' | 'out'): Session {
  if (to !== 'front' && to !== 'out') throw new StackError('bad-combo', 'A replaced player goes to the front or on a time out')
  const s = clone(session)
  const g = findPlaying(s, gameId)
  if (!inGame(g).includes(outId)) throw new StackError('not-found', `${outId} is not in game ${gameId}`)
  const out = outSide(s, g, outId)
  if (inId !== undefined) {
    const p = s.players.find((x) => x.id === inId)
    if (!p || p.status !== 'waiting' || !s.line.includes(inId)) throw new StackError('not-waiting', `${inId} is not in the line`)
    if (matchOf(s, inId)) throw new StackError('in-match', `${p.name} is waiting for a fixed match`)
    if (out.length === 1 && lineSides(s).find((x) => x.includes(inId))!.length === 2) {
      throw new StackError('bad-pair', 'A waiting pair is not split')
    }
  }
  const coming = incoming(s, out, inId)
  if (!coming) throw new StackError('nobody-waiting', 'Nobody is waiting to come in')
  const team = g.teamA.includes(outId) ? 'teamA' : 'teamB'
  const spots = out.map((id) => g[team].indexOf(id))
  const next = [...g[team]] as string[]
  spots.forEach((spot, i) => (next[spot] = coming[i]))
  g[team] = next as Team
  if (g.order) g.order = g.order.map((id) => (out.includes(id) ? coming[out.indexOf(id)] : id))
  s.line = s.line.filter((id) => !coming.includes(id))
  setStatus(s, coming, 'playing')
  if (to === 'front') toFront(s, out)
  else setStatus(s, out, 'out')
  const left = [...(g.replaced ?? []).filter((id) => !coming.includes(id)), ...out]
  g.replaced = left
  return s
}

// ---------- fixed matches ----------

/** Who can be picked for a fixed match (T9.6): waiting sides, a solo or a locked pair, not in one already; line order. */
export function matchCandidates(session: Session): string[][] {
  return freeSides(session)
}

/**
 * Sets up a fixed match (T9.6; SPEC §4 "Fixed matches"): the organizer's teams, from waiting players (a locked pair is
 * one team). The members stand together at the spot of the one furthest back, so nobody jumps the line, and the match
 * goes on the first free court once that turn comes.
 */
export function addMatch(session: Session, teamA: Team, teamB: Team): Session {
  if (!matchesOffered(session.format)) throw new StackError('bad-combo', 'Fixed matches aren’t offered in this format')
  const perSide = perCourt(session) / 2
  const members = [...(teamA ?? []), ...(teamB ?? [])]
  if (teamA?.length !== perSide || teamB?.length !== perSide || new Set(members).size !== members.length) {
    throw new StackError('bad-match', `A fixed match is ${perSide} a side, each player once`)
  }
  const s = clone(session)
  const players = members.map((id) => findPlayer(s, id))
  for (const p of players) {
    if (p.status === 'playing') throw new StackError('on-court', `${p.name} is on court`)
  }
  for (const p of players) {
    if (p.status !== 'waiting') throw new StackError('not-waiting', `${p.name} is not in the line`)
  }
  for (const p of players) {
    if (matchOf(s, p.id)) throw new StackError('in-match', `${p.name} is in a fixed match already`)
  }
  // A locked pair is one team: its partner must be the teammate.
  for (const t of [teamA, teamB]) {
    for (const id of t) {
      const partner = s.players.find((p) => p.id === id)!.partner
      if (partner !== undefined && !t.includes(partner)) throw new StackError('bad-match', 'A locked pair plays as one team')
    }
  }
  const spot = Math.max(...members.map((id) => s.line.indexOf(id)))
  const block = s.line.filter((id) => members.includes(id))
  s.line = [...s.line.slice(0, spot + 1).filter((id) => !members.includes(id)), ...block, ...s.line.slice(spot + 1)]
  s.matches = [...(s.matches ?? []), { teamA: [...teamA] as Team, teamB: [...teamB] as Team }]
  return s
}

/** Cancels the fixed match holding this player (any member's id); everyone keeps their place. */
export function cancelMatch(session: Session, playerId: string): Session {
  const s = clone(session)
  const m = matchOf(s, playerId)
  if (!m) throw new StackError('not-found', `${playerId} is not in a fixed match`)
  dropMatches(s, [m])
  return s
}

// ---------- courts ----------

/** Takes this court's closing mark off (in place); the field goes when none is left. */
const unmark = (s: Session, court: number) => {
  const left = (s.closing ?? []).filter((c) => c !== court)
  if (left.length) s.closing = left
  else delete s.closing
}

/** Closes a court with no game on it (in place). The others keep their numbers; `courts` is always an open one. */
function shut(s: Session, court: number) {
  unmark(s, court)
  const open = openCourts(s).filter((c) => c !== court)
  s.courts = open[open.length - 1]
  const closed = Array.from({ length: s.courts }, (_, i) => i + 1).filter((c) => !open.includes(c))
  if (closed.length) s.closed = closed
  else delete s.closed
}

/**
 * Whether this court can be closed: it's open, not closing already, and another court stays open once the closing ones
 * are gone.
 */
export const canClose = (s: Session, court: number): boolean => {
  const staying = openCourts(s).filter((c) => !isClosing(s, c))
  return staying.includes(court) && staying.length > MIN_COURTS
}

/**
 * Closes any court during a session (T9.4; any court since 2026-12-24; SPEC §4 "Courts during a session"): a free one
 * goes at once, a busy one is marked closing and goes as soon as its game ends, instead of refilling.
 */
export function closeCourt(session: Session, court: number): Session {
  const s = clone(session)
  if (isClosing(s, court)) return s
  if (!canClose(s, court)) throw new StackError('bad-courts', `Court ${court} can’t be closed`)
  if (playingGames(s).some((g) => g.court === court)) s.closing = [...(s.closing ?? []), court].sort((a, b) => a - b)
  else shut(s, court)
  return s
}

/** Keep court: undoes this court's closing mark. */
export function keepCourt(session: Session, court: number): Session {
  const s = clone(session)
  unmark(s, court)
  return s
}

/**
 * Opens one more court: the lowest closed number, or the next new one. It doesn't fill it: the board runs `fillCourts`
 * after every action.
 */
export function addCourt(session: Session): Session {
  if (openCourts(session).length >= MAX_COURTS) throw new StackError('bad-courts', `Courts must be ${MIN_COURTS}–${MAX_COURTS}`)
  const s = clone(session)
  const [reopened, ...closed] = s.closed ?? []
  if (reopened === undefined) s.courts += 1
  else if (closed.length) s.closed = closed
  else delete s.closed
  return s
}

/** Removes the closing courts that have no game on them any more. */
function closeIfDone(s: Session) {
  for (const court of [...(s.closing ?? [])]) if (!playingGames(s).some((g) => g.court === court)) shut(s, court)
}

/** Notes when the games this action put on court went on (T10.2): those from index `from` on, if the time is known. */
const stampStarts = (s: Session, from: number, now: number | undefined) => {
  if (now === undefined) return
  for (const g of s.games.slice(from)) g.startedAt = now
}

/** Fills the free courts by the format's rule. `now` (epoch ms) is kept as the new games' start time (T10.2). */
export function fillCourts(session: Session, now?: number): Session {
  const s = clone(session)
  fillFree(s)
  stampStarts(s, session.games.length, now)
  return s
}

function fillFree(s: Session) {
  if (s.format === 'americano') {
    startAmericano(s)
    return
  }
  if (s.format === 'mexicano') {
    startMexicano(s)
    return
  }
  const n = perCourt(s)
  for (const court of freeCourts(s)) {
    if (s.line.length < n) break
    if (s.format === 'round-robin') {
      if (!startRoundRobin(s, court)) break
      continue
    }
    const sides = lineSides(s)
    const picked =
      s.format === 'skill-groups'
        ? (pickSides(sides, n, sideLevel(s)) ?? pickSides(sides, n))
        : s.format === 'winners-losers'
          ? (pickSides(sides, n, sidePool(s)) ?? pickSides(sides, n))
          : pickSides(sides, n)
    if (!picked) break
    // A fixed match fills a court alone and plays with its teams as picked (T9.6).
    const match = picked.length === 1 ? matchOf(s, picked[0][0]) : undefined
    if (match) {
      dropMatches(s, [match])
      startTeams(s, court, [...match.teamA] as Team, [...match.teamB] as Team)
    } else {
      startTeams(s, court, ...teamUp(s, picked))
      // Four solos go back as they stood in line, whatever the split, so it never changes who plays next (T10.1).
      const g = s.games[s.games.length - 1]
      const stood = picked.flat()
      if (picked.length === 4 && cameOn(s, g).some((id, i) => id !== stood[i])) g.order = stood
    }
  }
}

/**
 * The game that goes on when any court's game ends (T10.3a; SPEC §4 "Next game"), when that's already settled: the same
 * teams whichever game ends and however. Null in Winners stay (the result decides), with too few waiting,
 * with a court free, or with nothing on court. A closing court takes no new game, so it doesn't count.
 */
export function nextGame(session: Session): { teamA: Team; teamB: Team } | null {
  if (session.format === 'winners-split') return null
  if (session.line.length < perCourt(session) || freeCourts(session).length > 0) return null
  const ending = playingGames(session).filter((g) => !isClosing(session, g.court))
  const winnerOnly = scoringOf(session) === 'winner'
  // The same players against each other, whoever is listed first in a team.
  const key = (g: { teamA: Team; teamB: Team }) => [g.teamA, g.teamB].map((t) => [...t].sort().join('+')).join(' vs ')
  let next: { teamA: Team; teamB: Team } | null = null
  for (const g of ending) {
    const outcomes = [
      winnerOnly ? recordWinner(session, g.id, 'A') : recordScore(session, g.id, MIN_WINNING_SCORE, 0),
      winnerOnly ? recordWinner(session, g.id, 'B') : recordScore(session, g.id, 0, MIN_WINNING_SCORE),
      skipGame(session, g.id),
    ]
    for (const after of outcomes) {
      const [started, ...more] = fillCourts(after).games.slice(session.games.length)
      if (!started || more.length > 0) return null
      const { teamA, teamB } = started
      if (next && key(next) !== key(started)) return null
      next ??= { teamA, teamB }
    }
  }
  return next
}

/**
 * How many games go on before each waiting player's, in line order (T10.6a; Fair rotation): the games on court end one
 * after another, the longest-running first, and the courts refill as they would. So the four who come off are back in
 * the line, where they can fill up a court for someone the waiting players alone can't, as in `nextGame`. Null for who
 * doesn't get on that way: a lone solo among pairs waits until another solo is free (SPEC §4 "Sides").
 */
export function gamesAhead(session: Session): (number | null)[] {
  const ahead = new Map<string, number>()
  // Long enough for every game on court to end and for the whole line to have a turn.
  const enough = session.line.length + session.courts
  let s = session
  let games = 0
  while (session.line.some((id) => !ahead.has(id)) && games <= enough) {
    // A closing court takes no new game.
    const ending = playingGames(s).find((g) => !isClosing(s, g.court))
    if (!ending) break
    const before = s.games.length
    s = fillCourts(skipGame(s, ending.id))
    const started = s.games.slice(before)
    if (started.length === 0) break
    for (const g of started) {
      for (const id of [...g.teamA, ...g.teamB]) if (!ahead.has(id)) ahead.set(id, games)
      games++
    }
  }
  // With nothing on court (too few to start), whoever waits is in the first game there is.
  return session.line.map((id) => ahead.get(id) ?? (games === 0 ? 0 : null))
}

const findPlaying = (s: Session, gameId: string): Game => {
  const g = s.games.find((x) => x.id === gameId)
  if (!g) throw new StackError('not-found', `No game ${gameId}`)
  if (g.status !== 'playing') throw new StackError('game-over', `Game ${gameId} has ended`)
  return g
}

const validScore = (n: number) => Number.isInteger(n) && n >= 0 && n <= MAX_SCORE

export function recordScore(session: Session, gameId: string, scoreA: number, scoreB: number, now?: number): Session {
  const s = clone(session)
  const g = findPlaying(s, gameId)
  if (scoringOf(s) !== 'points') throw new StackError('bad-scoring', 'This session records the winner only')
  if (!validScore(scoreA) || !validScore(scoreB)) throw new StackError('bad-score', `Scores are whole numbers 0–${MAX_SCORE}`)
  if (scoreA === scoreB) throw new StackError('tie', 'A game cannot end in a tie')
  if (Math.max(scoreA, scoreB) < MIN_WINNING_SCORE) throw new StackError('low-score', `The winner needs at least ${MIN_WINNING_SCORE}`)
  g.status = 'scored'
  g.scoreA = scoreA
  g.scoreB = scoreB
  afterGame(s, g)
  // Winners stay puts the next game on at once.
  stampStarts(s, session.games.length, now)
  return s
}

/** A Winner only session's result (T9.3): team A or B won; then the same moves as a scored game. */
export function recordWinner(session: Session, gameId: string, winner: 'A' | 'B', now?: number): Session {
  const s = clone(session)
  const g = findPlaying(s, gameId)
  if (scoringOf(s) !== 'winner') throw new StackError('bad-scoring', 'This session records scores')
  if (winner !== 'A' && winner !== 'B') throw new StackError('bad-score', 'The winner is team A or team B')
  g.status = 'scored'
  g.winner = winner
  afterGame(s, g)
  stampStarts(s, session.games.length, now)
  return s
}

export function skipGame(session: Session, gameId: string): Session {
  const s = clone(session)
  const g = findPlaying(s, gameId)
  g.status = 'skipped'
  afterGame(s, g)
  return s
}

/** Sends a finished game's players where its format says. */
function afterGame(s: Session, g: Game) {
  afterGameMoves(s, g)
  closeIfDone(s)
}

function afterGameMoves(s: Session, g: Game) {
  const order = cameOn(s, g)
  if (s.format !== 'winners-split' || g.status !== 'scored') {
    toBack(s, order)
    return
  }
  const aWon = gameWinner(g) === 'A'
  const winners = order.filter((id) => (aWon ? g.teamA : g.teamB).includes(id))
  const losers = order.filter((id) => !winners.includes(id))
  toBack(s, losers)
  const streaks = winStreaks(s, g.court)
  if (isClosing(s, g.court) || !winners.every((w) => streaks.has(w))) {
    // Someone reached the cap, or the court is closing (T9.4): all four go off, losers first.
    toBack(s, winners)
    return
  }
  // A winning pair stays together against the next team from the line. Winning solos split, winner 1 + next 1
  // against winner 2 + next 2, unless a pair is at the front of the line: it plays the winners as they stand.
  const next = pickSides(lineSides(s), 2)
  if (!next) {
    toBack(s, winners)
    return
  }
  const winningPair = teamSides(s, aWon ? g.teamA : g.teamB).length === 1
  const sides: [Team, Team] =
    winningPair || next.length === 1
      ? [winners as Team, next.flat() as Team]
      : [
          [winners[0], next[0][0]],
          [winners[1], next[1][0]],
        ]
  startTeams(s, g.court, ...sides)
}

// ---------- Americano ----------

/** How many times two players have been partners, or opponents. */
type PairCost = (a: string, b: string) => number
type Pair = [number, number]

/** The waiting players, fewest turns played first, then line order. */
function rankByTurns(s: Session, turns: Map<string, number>): string[] {
  const order = new Map(s.line.map((id, i) => [id, i]))
  return [...s.line].sort((a, b) => (turns.get(a) ?? 0) - (turns.get(b) ?? 0) || order.get(a)! - order.get(b)!)
}

/** How many of the free courts the waiting players can fill; they are filled together, so their players mix (T10.6c). */
const courtsToFill = (s: Session) => Math.min(freeCourts(s).length, Math.floor(s.line.length / perCourt(s)))

/** Who goes on the free courts (Mexicano): fewest turns played first, then line order; [] when no court can be filled. */
const nextByTurns = (s: Session): string[] => rankByTurns(s, turnsPlayed(s)).slice(0, courtsToFill(s) * perCourt(s))

/** Every way to take `k` of the numbers from `from` up to `n`. */
function* choose(n: number, k: number, from = 0): Generator<number[]> {
  if (k === 0) yield []
  else for (let i = from; i <= n - k; i++) for (const rest of choose(n, k - 1, i + 1)) yield [i, ...rest]
}

/**
 * Who goes on the free courts in Americano (SPEC §4 "Americano"): fewest turns played first, as in `nextByTurns`, but
 * among players level on turns a court takes those with the fewest repeats between them (`met`: partners in doubles,
 * opponents in singles), then line order. By line order alone, 8 players on one court stay two groups of four for good.
 */
function nextToMix(s: Session, met: PairCost): string[] {
  const n = perCourt(s)
  const courts = courtsToFill(s)
  if (courts === 0) return []
  const turns = turnsPlayed(s)
  const turnsOf = (id: string) => turns.get(id) ?? 0
  const ranked = rankByTurns(s, turns)
  const repeats = (ids: string[]) => pairPartners(ids, met).reduce((sum, [a, b]) => sum + met(a, b), 0)
  const front = ranked.slice(0, courts * n)
  // Filled together, the players at the front can mix over the courts: they go on unless that still repeats.
  if (courts > 1 && repeats(front) === 0) return front

  const chosen = new Set<string>()
  for (let c = 0; c < courts; c++) {
    const left = ranked.filter((id) => !chosen.has(id))
    const last = turnsOf(left[n - 1])
    const sure = left.filter((id) => turnsOf(id) < last)
    const level = left.filter((id) => turnsOf(id) === last)
    const pool = level.slice(0, MIX_POOL)
    const spots = n - sure.length
    // Exactly one more courtful left level on turns goes on next, as it stands: its repeats count too.
    const leavesCourtful = level.length - spots === n
    const tried = [...sure, ...pool]
    const table = tried.map((a) => tried.map((b) => (a === b ? 0 : met(a, b))))
    const fewest = ([a, b, x, y]: number[]) =>
      n === 2 ? table[a][b] : Math.min(table[a][b] + table[x][y], table[a][x] + table[b][y], table[a][y] + table[b][x])
    const places = (picks: number[]) => picks.reduce((sum, i) => sum + i, 0)
    let best: number[] = []
    let bestRepeats = Infinity
    for (const picks of choose(pool.length, spots)) {
      let count = fewest([...sure.keys(), ...picks.map((i) => sure.length + i)])
      if (leavesCourtful) count += fewest([...pool.keys()].filter((i) => !picks.includes(i)).map((i) => sure.length + i))
      if (count < bestRepeats || (count === bestRepeats && places(picks) < places(best))) {
        best = picks
        bestRepeats = count
      }
      // The first try is the front of the line: with no repeats, nothing beats it.
      if (bestRepeats === 0 && places(best) === places([...best.keys()])) break
    }
    for (const id of [...sure, ...best.map((i) => pool[i])]) chosen.add(id)
  }
  const mixed = ranked.filter((id) => chosen.has(id))
  return courts > 1 && repeats(mixed) >= repeats(front) ? front : mixed
}

function startAmericano(s: Session) {
  const partnered = new Map<string, number>()
  const opposed = new Map<string, number>()
  for (const g of s.games) {
    if (!isTurn(g)) continue
    for (const team of [g.teamA, g.teamB]) {
      if (team.length !== 2) continue
      const k = pairKey(team[0], team[1]!)
      partnered.set(k, (partnered.get(k) ?? 0) + 1)
    }
    for (const a of g.teamA)
      for (const b of g.teamB) {
        const k = pairKey(a, b)
        opposed.set(k, (opposed.get(k) ?? 0) + 1)
      }
  }
  const partnerCost = (a: string, b: string) => partnered.get(pairKey(a, b)) ?? 0
  const opponentCost = (a: string, b: string) => opposed.get(pairKey(a, b)) ?? 0
  const chosen = nextToMix(s, s.play === 'singles' ? opponentCost : partnerCost)
  if (chosen.length === 0) return
  const courts = freeCourts(s)

  if (s.play === 'singles') {
    // No partners: pair the players as opponents, avoiding repeat opponents.
    const matches = pairPartners(chosen, opponentCost)
    matches.forEach(([a, b], c) => {
      s.games.push({ id: nextGameId(s), court: courts[c], teamA: [a], teamB: [b], status: 'playing' })
      setStatus(s, [a, b], 'playing')
    })
    s.line = s.line.filter((id) => !chosen.includes(id))
    return
  }

  mixCourts(chosen, partnerCost, opponentCost).forEach((sides, c) => startTeams(s, courts[c], ...sides))
}

/**
 * Splits players into doubles games with the fewest repeat partners, then the fewest repeat opponents (T10.6c). Exact
 * for up to three courts filled together; above that the best found within a step limit, so a phone never hangs.
 */
function mixCourts(players: string[], partnerCost: PairCost, opponentCost: PairCost): [Team, Team][] {
  // Any number of repeat opponents weighs less than one repeat partner. Players are numbers here, so a cost is a lookup.
  const PARTNER = 1e6
  const table = (cost: PairCost, weight: number) => players.map((a) => players.map((b) => (a === b ? 0 : weight * cost(a, b))))
  const withCost = table(partnerCost, PARTNER)
  const vsCost = table(opponentCost, 1)
  const against = ([a, b]: Pair, [c, d]: Pair) => vsCost[a][c] + vsCost[a][d] + vsCost[b][c] + vsCost[b][d]
  const costOf = ([t, u]: [Pair, Pair]) => withCost[t[0]][t[1]] + withCost[u[0]][u[1]] + against(t, u)

  // To start with: the fewest repeat partners, then each team against the one it has met least.
  const at = new Map(players.map((id, i) => [id, i]))
  const left = pairPartners(players, partnerCost).map(([a, b]): Pair => [at.get(a)!, at.get(b)!])
  const fewest = left.reduce((sum, [a, b]) => sum + withCost[a][b], 0)
  let best: [Pair, Pair][] = []
  while (left.length >= 2) {
    const t = left.shift()!
    let least = 0
    for (let i = 1; i < left.length; i++) if (against(t, left[i]) < against(t, left[least])) least = i
    best.push([t, left.splice(least, 1)[0]])
  }
  let bestCost = best.reduce((sum, sides) => sum + costOf(sides), 0)

  let steps = 0
  const search = (free: number[], games: [Pair, Pair][], acc: number) => {
    if (free.length === 0) {
      best = games
      bestCost = acc
      return
    }
    // The first free player's court: every three to join them, split every way, cheapest first.
    const [a, ...rest] = free
    const options: { sides: [Pair, Pair]; cost: number }[] = []
    const offer = (sides: [Pair, Pair]) => {
      steps++
      const cost = costOf(sides)
      if (acc + cost < bestCost) options.push({ sides, cost })
    }
    for (let i = 0; i < rest.length; i++)
      for (let j = i + 1; j < rest.length; j++)
        for (let k = j + 1; k < rest.length; k++) {
          const [b, c, d] = [rest[i], rest[j], rest[k]]
          offer([[a, b], [c, d]])
          offer([[a, c], [b, d]])
          offer([[a, d], [b, c]])
        }
    options.sort((x, y) => x.cost - y.cost)
    for (const { sides, cost } of options) {
      if (acc + cost >= bestCost || bestCost === fewest || steps > MIX_STEPS) return
      const [[, b], [c, d]] = sides
      search(rest.filter((x) => x !== b && x !== c && x !== d), [...games, sides], acc + cost)
    }
  }
  if (bestCost > fewest) search(players.map((_, i) => i), [], 0)
  const team = ([a, b]: Pair): Team => [players[a], players[b]]
  return best.map(([t, u]) => [team(t), team(u)])
}

/**
 * Pairs players to minimise the total repeat count (zero whenever a pairing without repeats exists).
 * Exact branch-and-bound up to EXACT_PAIRING_LIMIT players, greedy above.
 */
export function pairPartners(players: string[], cost: PairCost): [string, string][] {
  const n = players.length
  const greedy = (): [string, string][] => {
    const left = [...players]
    const out: [string, string][] = []
    while (left.length >= 2) {
      const a = left.shift()!
      let best = 0
      for (let i = 1; i < left.length; i++) if (cost(a, left[i]) < cost(a, left[best])) best = i
      out.push([a, left.splice(best, 1)[0]])
    }
    return out
  }
  if (n > EXACT_PAIRING_LIMIT) return greedy()

  const c: number[][] = players.map((a) => players.map((b) => (a === b ? 0 : cost(a, b))))
  let bestPairs = greedy()
  const idx = new Map(players.map((p, i) => [p, i]))
  let bestCost = bestPairs.reduce((sum, [a, b]) => sum + c[idx.get(a)!][idx.get(b)!], 0)
  if (bestCost === 0) return bestPairs

  const used = new Array<boolean>(n).fill(false)
  const current: [number, number][] = []
  let steps = 0
  const search = (acc: number) => {
    if (bestCost === 0 || steps++ > SEARCH_STEPS) return
    let i = 0
    while (i < n && used[i]) i++
    if (i >= n) {
      if (acc < bestCost) {
        bestCost = acc
        bestPairs = current.map(([x, y]) => [players[x], players[y]])
      }
      return
    }
    used[i] = true
    const options: number[] = []
    for (let j = i + 1; j < n; j++) if (!used[j]) options.push(j)
    options.sort((x, y) => c[i][x] - c[i][y] || x - y)
    for (const j of options) {
      if (acc + c[i][j] >= bestCost) continue
      used[j] = true
      current.push([i, j])
      search(acc + c[i][j])
      current.pop()
      used[j] = false
    }
    used[i] = false
  }
  search(0)
  return bestPairs
}

// ---------- Mexicano ----------

/** Mexicano: the players ordered by level (before any score) or standings, 1 & 4 against 2 & 3 (singles 1 against 2). */
function startMexicano(s: Session) {
  const chosen = nextByTurns(s)
  if (chosen.length === 0) return
  const lineOrder = new Map(s.line.map((id, i) => [id, i]))
  const byLine = (a: string, b: string) => lineOrder.get(a)! - lineOrder.get(b)!
  let rank: (id: string) => number
  if (s.games.some((g) => g.status === 'scored')) {
    const place = new Map(standings(s).map((r) => [r.playerId, r.place]))
    rank = (id) => place.get(id) ?? Number.MAX_SAFE_INTEGER
  } else {
    const level = new Map(s.players.map((p) => [p.id, p.level ?? 2]))
    rank = (id) => -(level.get(id) ?? 2)
  }
  const ordered = [...chosen].sort((a, b) => rank(a) - rank(b) || byLine(a, b))
  const courts = freeCourts(s)
  const n = perCourt(s)
  for (let k = 0; k * n < ordered.length; k++) {
    const [a, b, c, d] = ordered.slice(k * n, k * n + n)
    if (n === 2) startTeams(s, courts[k], [a], [b])
    else startTeams(s, courts[k], [a, d], [b, c])
  }
}

// ---------- Round Robin ----------

/** Sides waiting or playing, in the order they joined: a player, or a locked pair (partners in the order they joined). */
function presentSides(s: Session): string[][] {
  const seen = new Set<string>()
  const out: string[][] = []
  for (const p of s.players) {
    if (seen.has(p.id) || (p.status !== 'waiting' && p.status !== 'playing')) continue
    const side = unitOf(s, p)
    for (const id of side) seen.add(id)
    out.push(side)
  }
  return out
}

/**
 * Round Robin: puts the next scheduled pairing on a court (SPEC §4 "Round Robin"). Returns false when no
 * pairing of the current cycle is waiting, so the court stays free.
 */
function startRoundRobin(s: Session, court: number): boolean {
  const doublesOpen = s.play === 'doubles' && !pairedRoundRobin(s)
  // Pairings: matches between sides (singles, all pairs) or partnerships between players (doubles without pairs).
  const pairings = roundRobinOrder(presentSides(s)).map(([x, y]) => [...x, ...y])
  if (pairings.length === 0) return false
  const key = (ids: string[]) => [...ids].sort().join('|')
  const counts = new Map<string, number>()
  for (const g of s.games) {
    if (!isTurn(g)) continue
    const keys = doublesOpen ? [key(g.teamA), key(g.teamB)] : [key(inGame(g))]
    for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const count = (p: string[]) => counts.get(key(p)) ?? 0
  const lowest = Math.min(...pairings.map(count))
  const waiting = (p: string[]) => p.every((id) => s.players.find((x) => x.id === id)?.status === 'waiting')
  const first = pairings.find((p) => count(p) === lowest && waiting(p))
  if (!first) return false
  if (!doublesOpen) {
    const half = first.length / 2
    startTeams(s, court, first.slice(0, half) as Team, first.slice(half) as Team)
    return true
  }
  let second: string[] | undefined
  for (const p of pairings) {
    if (p.some((id) => first.includes(id)) || !waiting(p)) continue
    if (!second || count(p) < count(second)) second = p
  }
  if (!second) return false
  startTeams(s, court, first as Team, second as Team)
  return true
}

// ---------- Skill groups, Winners vs Losers ----------

type SideKey = (side: string[]) => number | string | undefined

/**
 * The line as sides, front first: one player, a locked pair (partners stand next to each other), or a waiting fixed
 * match (T9.6: its members stand together and fill a court alone).
 */
function lineSides(s: Session): string[][] {
  const byId = playerById(s)
  const out: string[][] = []
  const seen = new Set<string>()
  for (const id of s.line) {
    if (seen.has(id)) continue
    const p = byId.get(id)!
    const match = matchOf(s, id)
    const side = match
      ? s.line.filter((x) => membersOf(match).includes(x))
      : p.partner !== undefined && s.line.includes(p.partner)
        ? unitOf(s, p)
        : [id]
    for (const x of side) seen.add(x)
    out.push(side)
  }
  return out
}

/** The line's sides outside any fixed match: solos and locked pairs, front first. */
const freeSides = (s: Session): string[][] => lineSides(s).filter((side) => !matchOf(s, side[0]))

/** Whether `need` places can be filled exactly from this many solos and pairs. */
const canFill = (need: number, solos: number, pairs: number) => need - 2 * Math.min(pairs, Math.floor(need / 2)) <= solos

/**
 * Takes sides for a court of `n` from the front of the line while they fit (SPEC §4 "Sides"): a side that would
 * overflow, or after which the court could no longer be filled exactly, is skipped and keeps its place. With a key
 * (Skill groups, Winners vs Losers), it takes sides with the group's key or none; the group's key is the first
 * taken. Null when the court can't be filled.
 */
function pickSides(sides: string[][], n: number, keyOf?: SideKey): string[][] | null {
  const solosAfter = new Array<number>(sides.length + 1).fill(0)
  const pairsAfter = new Array<number>(sides.length + 1).fill(0)
  for (let i = sides.length - 1; i >= 0; i--) {
    solosAfter[i] = solosAfter[i + 1] + (sides[i].length === 1 ? 1 : 0)
    pairsAfter[i] = pairsAfter[i + 1] + (sides[i].length === 2 ? 1 : 0)
  }
  const taken: string[][] = []
  let size = 0
  let group: number | string | undefined
  for (let i = 0; i < sides.length && size < n; i++) {
    const side = sides[i]
    const k = keyOf?.(side)
    if (k !== undefined && group !== undefined && k !== group) continue
    if (size + side.length > n) continue
    if (!canFill(n - size - side.length, solosAfter[i + 1], pairsAfter[i + 1])) continue
    taken.push(side)
    size += side.length
    if (group === undefined) group = k
  }
  return size === n ? taken : null
}

/** A side's level: the higher of its players' levels, none if none has one. */
const sideLevel =
  (s: Session): SideKey =>
  (side) => {
    const levels = side.map((id) => s.players.find((p) => p.id === id)?.level).filter((l): l is Level => l !== undefined)
    return levels.length ? Math.max(...levels) : undefined
  }

/** A side's pool: the result of its last scored game, none before its first. */
const sidePool = (s: Session): SideKey => {
  const pool = new Map<string, 'winners' | 'losers'>()
  for (const g of s.games) {
    if (g.status !== 'scored') continue
    const aWon = gameWinner(g) === 'A'
    for (const id of g.teamA) pool.set(id, aWon ? 'winners' : 'losers')
    for (const id of g.teamB) pool.set(id, aWon ? 'losers' : 'winners')
  }
  // A pair whose partners' pools differ fits either pool.
  return (side) => {
    const pools = new Set(side.map((id) => pool.get(id)))
    return pools.size === 1 ? [...pools][0] : undefined
  }
}

// ---------- standings ----------

/** A player's last games with a winner, oldest first (T10.3b). */
export function recentResults(session: Session, playerId: string, n = 5): ('W' | 'L')[] {
  const results: ('W' | 'L')[] = []
  for (const g of session.games) {
    const winner = gameWinner(g)
    if (winner && inGame(g).includes(playerId)) results.push((winner === 'A' ? g.teamA : g.teamB).includes(playerId) ? 'W' : 'L')
  }
  return results.slice(-n)
}

export function standings(session: Session): StandingRow[] {
  const rows = new Map<string, StandingRow>()
  const join = new Map<string, number>()
  session.players.forEach((p, i) => {
    if (p.status === 'removed') return
    join.set(p.id, i)
    rows.set(p.id, { playerId: p.id, name: p.name, place: 0, wins: 0, losses: 0, games: 0, pointsFor: 0, pointsAgainst: 0 })
  })
  for (const g of session.games) {
    const winner = gameWinner(g)
    if (!winner) continue
    const a = g.scoreA ?? 0
    const b = g.scoreB ?? 0
    for (const [team, pf, pa, won] of [
      [g.teamA, a, b, winner === 'A'],
      [g.teamB, b, a, winner === 'B'],
    ] as const) {
      for (const id of team) {
        const r = rows.get(id)
        if (!r) continue
        r.games++
        r.pointsFor += pf
        r.pointsAgainst += pa
        if (won) r.wins++
        else r.losses++
      }
    }
  }
  const rate = (r: StandingRow) => (r.games ? r.wins / r.games : 0)
  const cmp = (x: StandingRow, y: StandingRow) =>
    y.wins - x.wins ||
    rate(y) - rate(x) ||
    y.pointsFor - y.pointsAgainst - (x.pointsFor - x.pointsAgainst) ||
    y.pointsFor - x.pointsFor
  const list = [...rows.values()].sort((x, y) => cmp(x, y) || join.get(x.playerId)! - join.get(y.playerId)!)
  list.forEach((r, i) => {
    r.place = i > 0 && cmp(list[i - 1], r) === 0 ? list[i - 1].place : i + 1
  })
  return list
}

/** Win %: wins out of scored games as a whole percent, or null with none (T12.2). The table and both cards read it here. */
export const winPercent = (row: Pick<StandingRow, 'wins' | 'games'>): number | null => (row.games > 0 ? Math.round((row.wins / row.games) * 100) : null)

// ---------- saving ----------

/** Fields in name order, so equal sessions are the same text whatever order their fields were set in (T12.4). */
const inNameOrder = (_key: string, value: unknown) =>
  isObj(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value

export function serialize(session: Session): string {
  return JSON.stringify({ version: SESSION_VERSION, session }, inNameOrder)
}

const isStr = (v: unknown): v is string => typeof v === 'string'
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const PLAYER_STATUSES = ['waiting', 'playing', 'out', 'removed']
const GAME_STATUSES = ['playing', 'scored', 'skipped', 'cancelled']

/** Whether a saved session's players carry partner links. */
const hasPartner = (session: Record<string, unknown>) =>
  Array.isArray(session.players) && session.players.some((p) => isObj(p) && 'partner' in p)

/**
 * T9.6: saved fixed matches: a non-empty list, only where they're offered; each team the right size; every member a
 * known waiting player in no other match, a locked partner on the same team, and each match standing together in the line.
 */
function matchesOk(v: unknown, format: Format, perSide: number, byId: Map<string, Player>, line: string[]): boolean {
  if (!Array.isArray(v) || v.length === 0 || !matchesOffered(format)) return false
  const seen = new Set<string>()
  for (const m of v) {
    if (!isObj(m)) return false
    const teams = [m.teamA, m.teamB]
    if (!teams.every((t) => Array.isArray(t) && t.length === perSide && t.every(isStr))) return false
    for (const t of teams as string[][]) {
      for (const id of t) {
        const p = byId.get(id)
        if (!p || p.status !== 'waiting' || !line.includes(id) || seen.has(id)) return false
        if (p.partner !== undefined && !t.includes(p.partner)) return false
        seen.add(id)
      }
    }
    const at = (teams as string[][]).flat().map((id) => line.indexOf(id)).sort((a, b) => a - b)
    if (at[at.length - 1] - at[0] !== at.length - 1) return false
  }
  return true
}

/**
 * Loads a saved session (SPEC §4 "Saving"). Version 2 (T8.3–T8.8) loads its fixed pairs as locked pairs and an open
 * queue as no locks; version 1 (before T8.3) loads as doubles with no locks and no title. Anything malformed, with an
 * unknown version, or that the engine could never make, gives null.
 */
export function deserialize(json: string): Session | null {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return null
  }
  if (!isObj(data) || !isObj(data.session)) return null
  // Fixed matches came with version 5 (T9.6): an older save never holds them.
  if (data.version !== V5 && data.version !== SESSION_VERSION && 'matches' in data.session) return null
  let s: Record<string, unknown>
  /** Version 2 with fixed pairs: every player is paired and every team is a pair. */
  let v2Fixed = false
  if (data.version === 1) {
    if ('title' in data.session || 'play' in data.session || 'teams' in data.session || 'scoring' in data.session || hasPartner(data.session)) return null
    s = { ...data.session, title: '', play: 'doubles' }
  } else if (data.version === 2) {
    const { teams, ...rest } = data.session
    if (!V2_TEAMS.includes(teams as string) || 'scoring' in rest) return null
    v2Fixed = teams === 'fixed'
    if (v2Fixed && (rest.play !== 'doubles' || rest.format === 'americano' || rest.format === 'mexicano')) return null
    if (!v2Fixed && hasPartner(rest)) return null
    s = rest
  } else if (data.version === 3) {
    if ('teams' in data.session || 'scoring' in data.session) return null
    s = data.session
  } else if (data.version === V4 || data.version === V5 || data.version === SESSION_VERSION) {
    if ('teams' in data.session) return null
    const { scoring, ...rest } = data.session
    if (scoring !== undefined && !SCORINGS.includes(scoring as Scoring)) return null
    s = scoring === 'winner' ? { ...rest, scoring } : rest
  } else return null
  const winnerOnly = s.scoring === 'winner'

  if (!FORMATS.includes(s.format as Format) || !PLAYS.includes(s.play as Play)) return null
  if (!comboOk(s.format as Format, s.play as Play)) return null
  if (!isStr(s.title) || s.title !== s.title.trim() || Array.from(s.title).length > MAX_TITLE) return null
  if (!Number.isInteger(s.courts) || (s.courts as number) < MIN_COURTS || (s.courts as number) > MAX_COURTS) return null
  if (!Array.isArray(s.players) || !Array.isArray(s.line) || !Array.isArray(s.games)) return null
  const courts = s.courts as number
  const perSide = s.play === 'singles' ? 1 : 2

  const playersOk = s.players.every(
    (p) =>
      isObj(p) &&
      isStr(p.id) &&
      isStr(p.name) &&
      PLAYER_STATUSES.includes(p.status as string) &&
      (p.level === undefined || isLevel(p.level)) &&
      (p.partner === undefined || isStr(p.partner)) &&
      (!v2Fixed || isStr(p.partner)),
  )
  if (!playersOk) return null
  const players = s.players as Player[]
  const byId = new Map(players.map((p) => [p.id, p]))
  if (byId.size !== players.length) return null
  // Partners: each other's, sharing a status, only where locks are offered; Round Robin is all pairs or none.
  const paired = players.filter((p) => p.partner !== undefined)
  for (const p of paired) {
    const partner = byId.get(p.partner!)
    if (!partner || partner.id === p.id || partner.partner !== p.id || partner.status !== p.status) return null
  }
  if (paired.length && !locksOffered(s.play as Play, s.format as Format)) return null
  if (s.format === 'round-robin' && paired.length && paired.length !== players.length) return null

  const line = s.line as unknown[]
  const lineOk = line.every((id) => isStr(id) && byId.has(id)) && new Set(line).size === line.length
  if (!lineOk) return null
  // Partners stand next to each other in the line.
  for (let i = 0; i < line.length; i++) {
    const partner = byId.get(line[i] as string)!.partner
    if (partner !== undefined && line[i - 1] !== partner && line[i + 1] !== partner) return null
  }

  const isTeam = (v: unknown): v is Team =>
    Array.isArray(v) &&
    v.length === perSide &&
    v.every((id) => isStr(id) && byId.has(id)) &&
    (!v2Fixed || byId.get(v[0] as string)!.partner === v[1])
  // Points: a scored game has two valid, different scores; Winner only (T9.3): its `winner` and no scores.
  const scoresOk = (g: Record<string, unknown>) =>
    g.status === 'scored'
      ? winnerOnly
        ? (g.winner === 'A' || g.winner === 'B') && g.scoreA === undefined && g.scoreB === undefined
        : g.winner === undefined &&
          typeof g.scoreA === 'number' &&
          typeof g.scoreB === 'number' &&
          validScore(g.scoreA) &&
          validScore(g.scoreB) &&
          g.scoreA !== g.scoreB
      : g.scoreA === undefined && g.scoreB === undefined && g.winner === undefined
  // A pair on court plays as one team: locks are made off court.
  const pairsTogether = (g: Record<string, unknown>) =>
    g.status !== 'playing' ||
    [g.teamA as string[], g.teamB as string[]].every((team) =>
      team.every((id) => {
        const partner = byId.get(id)!.partner
        return partner === undefined || team.includes(partner)
      }),
    )
  // T9.5: who left a game mid-play, from version 4: unique known players not in its teams.
  const replacedOk = (g: Record<string, unknown>) =>
    g.replaced === undefined ||
    ((data.version === V4 || data.version === V5 || data.version === SESSION_VERSION) &&
      Array.isArray(g.replaced) &&
      g.replaced.length > 0 &&
      g.replaced.every((id) => isStr(id) && byId.has(id) && !(g.teamA as string[]).includes(id) && !(g.teamB as string[]).includes(id)) &&
      new Set(g.replaced).size === g.replaced.length)
  // T10.1: the order four solos stood in line, from version 5: exactly the game's four players.
  const orderOk = (g: Record<string, unknown>) =>
    g.order === undefined ||
    ((data.version === V5 || data.version === SESSION_VERSION) &&
      perSide === 2 &&
      Array.isArray(g.order) &&
      g.order.length === 4 &&
      new Set(g.order).size === 4 &&
      [...(g.teamA as string[]), ...(g.teamB as string[])].every((id) => (g.order as unknown[]).includes(id)))
  // T10.2: when a game went on court, from version 6: epoch ms.
  const startedOk = (g: Record<string, unknown>) =>
    g.startedAt === undefined || (data.version === SESSION_VERSION && Number.isSafeInteger(g.startedAt) && (g.startedAt as number) >= 0)
  const gamesOk = s.games.every(
    (g) =>
      isObj(g) &&
      isStr(g.id) &&
      Number.isInteger(g.court) &&
      (g.court as number) >= 1 &&
      // A finished game may sit on a court removed later (T9.4); a playing game is on a court in use.
      (g.court as number) <= (g.status === 'playing' ? courts : MAX_COURTS) &&
      isTeam(g.teamA) &&
      isTeam(g.teamB) &&
      new Set([...g.teamA, ...g.teamB]).size === perSide * 2 &&
      GAME_STATUSES.includes(g.status as string) &&
      scoresOk(g) &&
      replacedOk(g) &&
      orderOk(g) &&
      startedOk(g) &&
      pairsTogether(g),
  )
  if (!gamesOk) return null
  if (new Set((s.games as Game[]).map((g) => g.id)).size !== s.games.length) return null
  // Closed and closing courts: court numbers in use so far, lowest first, each once.
  const courtList = (v: unknown): v is number[] =>
    Array.isArray(v) && v.length > 0 && v.every((c, i) => Number.isInteger(c) && c >= 1 && c <= courts && (i === 0 || c > v[i - 1]))
  const busy = (court: number) => (s.games as Game[]).some((g) => g.status === 'playing' && g.court === court)
  // Any court can be closed, from version 6 (2026-12-24); the highest number in use is an open court, and nobody plays on a closed one.
  if ('closed' in s && !(data.version === SESSION_VERSION && courtList(s.closed) && !s.closed.includes(courts) && !s.closed.some(busy))) return null
  // T9.4: courts that close after their game, from version 4: `true`, for the last court, before 2026-12-24. One court stays.
  if ('closing' in s) {
    if (data.version !== V4 && data.version !== V5 && data.version !== SESSION_VERSION) return null
    const closing: unknown = s.closing === true ? [courts] : data.version === SESSION_VERSION ? s.closing : null
    const open = openCourts({ courts, closed: s.closed as number[] | undefined })
    if (!courtList(closing) || !closing.every((c) => open.includes(c) && busy(c)) || closing.length >= open.length) return null
    s = { ...s, closing }
  }
  if ('matches' in s && !matchesOk(s.matches, s.format as Format, perSide, byId, line as string[])) return null
  return clone(s as unknown as Session)
}
