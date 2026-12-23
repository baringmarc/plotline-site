/** Paddle Stack session types. Rules: SPEC §4 "Paddle Stack rules". */

export type Format = 'fair' | 'winners-split' | 'americano' | 'round-robin' | 'mexicano' | 'skill-groups' | 'winners-losers'

/** Singles: one player a side (2 per court). Doubles: two a side (4 per court). Set for the whole session. */
export type Play = 'singles' | 'doubles'

/** Optional skill level; a player with none fits any group. */
export type Level = 1 | 2 | 3

/** How results are kept (T9.3): points, or just who won. Set for the whole session. */
export type Scoring = 'points' | 'winner'

/** One player a side in singles, two in doubles. */
export type Team = [string] | [string, string]

export type PlayerStatus = 'waiting' | 'playing' | 'out' | 'removed'

export interface Player {
  id: string
  name: string
  status: PlayerStatus
  level?: Level
  /** A pair lock (doubles; SPEC §4 "Pair locks"): the partner's player id, set on both partners. */
  partner?: string
}

export type GameStatus = 'playing' | 'scored' | 'skipped' | 'cancelled'

export interface Game {
  id: string
  /** 1-based court number. */
  court: number
  teamA: Team
  teamB: Team
  status: GameStatus
  scoreA?: number
  scoreB?: number
  /** A Winner only session's result (T9.3): the winning team, with no scores. */
  winner?: 'A' | 'B'
  /** T9.5: the players who left this game mid-play, in the order they left; absent when nobody did. */
  replaced?: string[]
  /** T10.1: four solos as they stood in line, when that isn't A1, B1, A2, B2; they go back in this order. */
  order?: string[]
  /** T10.2: when the game went on court, epoch ms; absent on games from before T10.2. */
  startedAt?: number
}

/** T9.6: a fixed match waiting its turn: the teams as the organizer picked them (a locked pair is one team). */
export interface FixedMatch {
  teamA: Team
  teamB: Team
}

export interface Session {
  /** Trimmed, at most 60 characters; '' when there is none. */
  title: string
  play: Play
  format: Format
  /** The highest court number in use; that court is always open. */
  courts: number
  /** Closed court numbers below `courts`, lowest first; absent when there are none. */
  closed?: number[]
  players: Player[]
  /** Waiting player ids, front of the line first. */
  line: string[]
  /** Every game in the order it went on court. */
  games: Game[]
  /** T9.3: 'winner' for a Winner only session; absent means Points (older saves and sessions). */
  scoring?: Scoring
  /** T9.4: the courts that close once their game ends, lowest first, each with a game on it; absent when there are none. */
  closing?: number[]
  /** T9.6: fixed matches waiting their turn, each standing together in the line; absent when there are none. */
  matches?: FixedMatch[]
}

export interface StandingRow {
  playerId: string
  name: string
  place: number
  wins: number
  losses: number
  games: number
  pointsFor: number
  pointsAgainst: number
}
