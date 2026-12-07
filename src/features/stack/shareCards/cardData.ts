/**
 * What the share cards show (T8.7, SPEC §6 "T8.7 plan gate"): the player card's stats and the group card's rows,
 * at story 1080×1920 or post 1080×1350. Pure: drawing is in drawCard.ts.
 */
import { paddleStack } from '../../../config/paddleStack'
import { gameWinner, scoringOf, standings } from '../engine'
import type { Game, Session } from '../types'

const { share } = paddleStack

export type CardSize = 'story' | 'post'

export const CARD_SIZES: Record<CardSize, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1350 },
}

/** Longest name (in characters) a card prints whole; longer ones end in "…". */
export const MAX_CARD_NAME = 24

export interface PlayerCardData {
  name: string
  place: number
  /** Players in the standings (removed players don't count). */
  of: number
  wins: number
  losses: number
  games: number
  /** "W–L". */
  record: string
  /** Whole percent, or null with no scored games. */
  winRate: number | null
  /** Best win streak (`bestStreak`). */
  streak: number
  /** Point difference: "+7", "−5" or "0". */
  diff: string
  /** The trimmed session title, or '' (the player card then has no title line). */
  title: string
  date: string
  footer: string
}

export interface GroupCardRow {
  place: number
  name: string
  record: string
  diff: string
}

export interface GroupCardData {
  /** The session title, or `share.defaultTitle`. */
  title: string
  date: string
  /** This image's rows, in place order (the left column first when there are two). */
  rows: GroupCardRow[]
  /** One column, or two once the rows don't fit one at the full row height (T9.1). */
  columns: 1 | 2
  /** Row step in card pixels: `GROUP_ROW_HEIGHT` down to `GROUP_MIN_ROW_HEIGHT`. */
  rowHeight: number
  /** This image's number, from 1, and how many images the standings take. */
  page: number
  pages: number
  /** False in a Winner only session (T9.3): no +/− column. `groupCardPages` always sets it; absent counts as true. */
  points?: boolean
  footer: string
}

/** Cuts a name to MAX_CARD_NAME characters (code points, so ñ or an emoji is never split). */
function cut(name: string): string {
  const chars = Array.from(name)
  return chars.length <= MAX_CARD_NAME ? name : `${chars.slice(0, MAX_CARD_NAME - 1).join('').trimEnd()}…`
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')

const formatDate = (date: Date) =>
  new Intl.DateTimeFormat('en-PH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(date)

const won = (g: Game, playerId: string): boolean | null => {
  const inA = (g.teamA as string[]).includes(playerId)
  const inB = (g.teamB as string[]).includes(playerId)
  if (!inA && !inB) return null
  const winner = gameWinner(g)
  return inA ? winner === 'A' : winner === 'B'
}

/** The longest run of wins over the player's scored games, in order; skipped, cancelled and live games don't count or break it. */
export function bestStreak(session: Session, playerId: string): number {
  let best = 0
  let run = 0
  for (const g of session.games) {
    if (g.status !== 'scored') continue
    const w = won(g, playerId)
    if (w === null) continue
    run = w ? run + 1 : 0
    best = Math.max(best, run)
  }
  return best
}

export function playerCardData(session: Session, playerId: string, opts: { date: Date }): PlayerCardData | null {
  const rows = standings(session)
  const row = rows.find((r) => r.playerId === playerId)
  if (!row) return null
  return {
    name: cut(row.name),
    place: row.place,
    of: rows.length,
    wins: row.wins,
    losses: row.losses,
    games: row.games,
    record: `${row.wins}–${row.losses}`,
    winRate: row.games > 0 ? Math.round((row.wins / row.games) * 100) : null,
    streak: bestStreak(session, playerId),
    diff: signed(row.pointsFor - row.pointsAgainst),
    title: session.title.trim(),
    date: formatDate(opts.date),
    footer: share.footer,
  }
}

/**
 * The group card's rows (T9.1, SPEC §6 2026-12-07): every player is on it. One column at the full row height while it
 * fits; then two columns, the rows shrinking to `GROUP_MIN_ROW_HEIGHT`; past that, the standings go on to another image.
 */
export const GROUP_ROW_HEIGHT: Record<CardSize, number> = { story: 68, post: 62 }
export const GROUP_MIN_ROW_HEIGHT = 40

/** The rows' area in card pixels: under the column labels (drawCard.ts's `GROUP_ROWS_TOP`) to above the footer's rule. */
export const GROUP_ROWS_TOP = 460
const GROUP_ROWS_BOTTOM_GAP = 170
const rowsArea = (size: CardSize) => CARD_SIZES[size].height - GROUP_ROWS_BOTTOM_GAP - GROUP_ROWS_TOP

/** Rows one column holds at a row height. */
const columnFit = (size: CardSize, rowHeight: number) => Math.floor(rowsArea(size) / rowHeight)

/** The most players one image holds: two columns at the smallest row height (64 on a story, 36 on a post). */
export function groupPageCapacity(size: CardSize): number {
  return 2 * columnFit(size, GROUP_MIN_ROW_HEIGHT)
}

/** Columns and row height for an image of `count` rows (at most `groupPageCapacity`). */
export function groupLayout(count: number, size: CardSize): { columns: 1 | 2; rowHeight: number } {
  const full = GROUP_ROW_HEIGHT[size]
  if (count <= columnFit(size, full)) return { columns: 1, rowHeight: full }
  const perColumn = Math.ceil(count / 2)
  return { columns: 2, rowHeight: Math.max(GROUP_MIN_ROW_HEIGHT, Math.min(full, Math.floor(rowsArea(size) / perColumn))) }
}

/** The group card's images, in order: one unless the standings outgrow two full columns. */
export function groupCardPages(session: Session, opts: { date: Date; size: CardSize }): GroupCardData[] {
  const all = standings(session).map((r) => ({
    place: r.place,
    name: cut(r.name),
    record: `${r.wins}–${r.losses}`,
    diff: signed(r.pointsFor - r.pointsAgainst),
  }))
  const capacity = groupPageCapacity(opts.size)
  const chunks: GroupCardRow[][] = []
  for (let i = 0; i < all.length; i += capacity) chunks.push(all.slice(i, i + capacity))
  if (chunks.length === 0) chunks.push([])
  const title = session.title.trim() || share.defaultTitle
  const date = formatDate(opts.date)
  return chunks.map((rows, i) => ({
    title,
    date,
    rows,
    ...groupLayout(rows.length, opts.size),
    page: i + 1,
    pages: chunks.length,
    points: scoringOf(session) === 'points',
    footer: share.footer,
  }))
}
