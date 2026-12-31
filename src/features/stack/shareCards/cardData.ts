/**
 * What the share cards show (T8.7, T10.7a): the player card's stats and last games, and the standings card's podium
 * and rows, at story 1080×1920 or post 1080×1350. Pure: drawing is in drawCard.ts.
 */
import { paddleStack } from '../../../config/paddleStack'
import { gameWinner, recentResults, scoringOf, standings, winPercent } from '../engine'
import type { Game, Session } from '../types'

const { share } = paddleStack

export type CardSize = 'story' | 'post'

export const CARD_SIZES: Record<CardSize, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1350 },
}

/** The sticker's picture: the tilted card and nothing around it (T10.7b). */
export const STICKER_SIZE = { width: 1000, height: 820 }

/** The most games the row of dots shows. */
export const MAX_RESULTS = 8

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
  /** The last `MAX_RESULTS` games, oldest first. */
  results: ('W' | 'L')[]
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
  /** Whole percent, or null with no scored games (T12.2). */
  winRate: number | null
  diff: string
}

export interface GroupCardData {
  /** The session title, or `share.defaultTitle`. */
  title: string
  date: string
  /** Up to three players at the top of the standings, drawn as paddles: on the first image, once games have been played. */
  podium: GroupCardRow[]
  /** This image's rows after them, in place order (the left column first when there are two). */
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
  /** The rows have a Win % column (T12.2), the same on every image of one list; absent counts as false. The podium always says it. */
  rates?: boolean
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
    results: recentResults(session, playerId, MAX_RESULTS),
    record: `${row.wins}–${row.losses}`,
    winRate: winPercent(row),
    streak: bestStreak(session, playerId),
    diff: signed(row.pointsFor - row.pointsAgainst),
    title: session.title.trim(),
    date: formatDate(opts.date),
    footer: share.footer,
  }
}

/** Where the standings card's pieces go, in card pixels (drawCard.ts draws from the same numbers). */
export const GROUP_SPOTS = {
  story: { pad: 72, logo: 120, logoSize: 90, title: 350, titleSize: 121, paddle: 1, podiumBottom: 883, rowsUnderPodium: 931, rowsTop: 433, panelBottom: 1722, link: 1812 },
  post: { pad: 72, logo: 60, logoSize: 72, title: 240, titleSize: 96, paddle: 0.62, podiumBottom: 582, rowsUnderPodium: 618, rowsTop: 302, panelBottom: 1262, link: 1312 },
} as const

/**
 * The standings card's rows (T9.1, T10.7a): every player is on it. One column while its rows stay
 * `GROUP_ONE_COLUMN_MIN` high or more, so names keep their room; then two, the rows shrinking to
 * `GROUP_MIN_ROW_HEIGHT`; past that, the standings go on to another image.
 * The podium takes the first image's top, so that one holds fewer rows.
 */
export const GROUP_ROW_HEIGHT: Record<CardSize, number> = { story: 69, post: 60 }
export const GROUP_ONE_COLUMN_MIN = 46
export const GROUP_MIN_ROW_HEIGHT = 40

/** Rows one column holds at a row height, under the podium or without one. */
const columnFit = (size: CardSize, rowHeight: number, podium: boolean) => {
  const at = GROUP_SPOTS[size]
  return Math.floor((at.panelBottom - 12 - (podium ? at.rowsUnderPodium : at.rowsTop)) / rowHeight)
}

/** The most rows one image holds: two columns at the smallest row height. */
export const groupPageCapacity = (size: CardSize, podium: boolean) => 2 * columnFit(size, GROUP_MIN_ROW_HEIGHT, podium)

/** Columns and row height for an image of `count` rows (at most `groupPageCapacity`). */
export function groupLayout(count: number, size: CardSize, podium: boolean): { columns: 1 | 2; rowHeight: number } {
  const columns = count <= columnFit(size, GROUP_ONE_COLUMN_MIN, podium) ? 1 : 2
  let rowHeight = GROUP_ROW_HEIGHT[size]
  while (rowHeight > GROUP_MIN_ROW_HEIGHT && columnFit(size, rowHeight, podium) < Math.ceil(count / columns)) rowHeight--
  return { columns, rowHeight }
}

/** The standings card's images, in order: one unless the rows outgrow two full columns. */
export function groupCardPages(session: Session, opts: { date: Date; size: CardSize }): GroupCardData[] {
  const table = standings(session)
  const all = table.map((r) => ({
    place: r.place,
    name: cut(r.name),
    record: `${r.wins}–${r.losses}`,
    winRate: winPercent(r),
    diff: signed(r.pointsFor - r.pointsAgainst),
  }))
  // Someone who has only waited can stand between two who have played.
  const top = table.flatMap((r, i) => (r.games > 0 && r.place <= 3 ? [i] : [])).slice(0, 3)
  const onPodium = top.length
  const podium = top.map((i) => all[i])
  const rest = all.filter((_, i) => !top.includes(i))
  const chunks = [rest.splice(0, groupPageCapacity(opts.size, onPodium > 0))]
  while (rest.length > 0) chunks.push(rest.splice(0, groupPageCapacity(opts.size, false)))
  const title = session.title.trim() || share.defaultTitle
  const date = formatDate(opts.date)
  const points = scoringOf(session) === 'points'
  const layouts = chunks.map((rows, i) => groupLayout(rows.length, opts.size, i === 0 && onPodium > 0))
  // Two columns of rows have room for one number after W–L: +/−, or Win % in a Winner only session (T12.2). One rule for
  // the whole list, so a short last image has the same columns as the ones before it.
  const rates = !points || layouts.every((l) => l.columns === 1)
  return chunks.map((rows, i) => ({
    title,
    date,
    podium: i === 0 ? podium : [],
    rows,
    ...layouts[i],
    page: i + 1,
    pages: chunks.length,
    points,
    rates,
    footer: share.footer,
  }))
}
