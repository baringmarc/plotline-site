// T8.7 Share cards: the layout data (TASKS.md T8.7 Acceptance: "tests cover each card's layout data (long names cut,
// no title, a player with no scored games, streak maths)"). Plan gate, SPEC §6 "T8.7 plan gate" (2026-11-18):
// story 1080×1920 and post 1080×1350; the best win streak is the longest run of wins over the player's scored games in
// order (skipped and cancelled games don't break it).
//
// T9.1 (TASKS.md Milestone 9; SPEC §6 2026-12-07): the group card shows every player again, no "+N more". Rows shrink
// as the list grows; past what one column holds (18 on a story, 11 on a post) the list splits into two columns, left
// column first; only past two full columns at the smallest row height does the list go on to a second image (third,
// …), each with the header and footer. Acceptance: "tests cover 1, 11, 12, 18, 19, 24, 40 and the overflow count on
// both sizes (every player drawn exactly once, in place order, one or two columns as above, no "+N more" anywhere, a
// second image only past the two-column limit, long names still cut with "…")".
//
// Contract the tests rely on (the plan's names):
// - `CARD_SIZES = { story: { width: 1080, height: 1920 }, post: { width: 1080, height: 1350 } }`, `CardSize`;
// - `MAX_CARD_NAME`: names longer than this many characters (code points) are cut to at most that many, ending "…";
// - `bestStreak(session, playerId)`;
// - `playerCardData(session, playerId, { date })` → `PlayerCardData | null` (null for an unknown or removed player):
//   `{ name, place, of, wins, losses, games, record, winRate, streak, diff, title, date, footer }` where `of` is the
//   number of players in the standings, `record` "W–L" (en dash), `winRate` a whole percent (rounded) or null with no
//   scored games, `diff` signed with "+" / "−" (U+2212) / "0", `title` the trimmed session title or '' when there is
//   none, `date` the en-PH short date like the T5.5 image, `footer` `share.footer`;
// - T9.1: `groupCardPages(session, { date, size })` → `GroupCardData[]`, one per image, in order; each
//   `{ title, date, rows: { place, name, record, diff }[], columns: 1 | 2, rowHeight, page, pages, footer }` (no
//   `more`); `title` falls back to `share.defaultTitle`; `page` is 1-based, `pages` the number of images;
// - `groupLayout(count, size)` → `{ columns, rowHeight }` for a page of `count` rows: one column at
//   `GROUP_ROW_HEIGHT[size]` while count ≤ 18 (story) / 11 (post); above that two columns, row height
//   min(GROUP_ROW_HEIGHT, rows area / ceil(count / 2)), never below `GROUP_MIN_ROW_HEIGHT`;
// - `GROUP_ROW_HEIGHT = { story: 68, post: 62 }`, `GROUP_MIN_ROW_HEIGHT = 40`, `groupPageCapacity(size)` = the most
//   players one image holds (two columns at the minimum row height: 64 on a story, 36 on a post).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { paddleStack } from '../../../config/site'
import { standings } from '../engine'
import type { Game, Player, Session } from '../types'
import {
  CARD_SIZES,
  GROUP_MIN_ROW_HEIGHT,
  GROUP_ROW_HEIGHT,
  MAX_CARD_NAME,
  bestStreak,
  groupCardPages,
  groupLayout,
  groupPageCapacity,
  playerCardData,
  type CardSize,
  type GroupCardData,
} from './cardData'

const { share } = paddleStack
const MINUS = '−'
const EN_DASH = '–'
const NOON_UTC = new Date('2026-11-12T12:00:00Z') // Thu 12 Nov 2026 from UTC−12 to UTC+11
const THU_12_NOV = /^Thu, (12 Nov|Nov 12,) 2026$/

// ---------- hand-built sessions ----------

const player = (id: string, name = id, status: Player['status'] = 'waiting'): Player => ({ id, name, status })

let gameNo = 0
/** A game between two sides; `a` and `b` are the scores (A wins when a > b). */
function scored(teamA: string[], teamB: string[], a: number, b: number): Game {
  return { id: `g${++gameNo}`, court: 1, teamA: teamA as Game['teamA'], teamB: teamB as Game['teamB'], status: 'scored', scoreA: a, scoreB: b }
}
function ended(teamA: string[], teamB: string[], status: 'skipped' | 'cancelled' | 'playing'): Game {
  return { id: `g${++gameNo}`, court: 1, teamA: teamA as Game['teamA'], teamB: teamB as Game['teamB'], status }
}

function session(players: Player[], games: Game[] = [], title = ''): Session {
  return {
    title,
    play: 'singles',
    format: 'fair',
    courts: 1,
    players,
    line: players.filter((p) => p.status === 'waiting').map((p) => p.id),
    games,
  }
}

/** Singles results for `p1` against `p2`, in order: 'W' a win, 'L' a loss, 'S' skipped, 'C' cancelled. */
function run(results: string, extra: Player[] = []): Session {
  const games = Array.from(results).map((r) => {
    if (r === 'W') return scored(['p1'], ['p2'], 11, 7)
    if (r === 'L') return scored(['p1'], ['p2'], 6, 11)
    return ended(['p1'], ['p2'], r === 'S' ? 'skipped' : 'cancelled')
  })
  return session([player('p1', 'Andrew'), player('p2', 'Maria'), ...extra], games)
}

/** `n` players; player i (1-based) beats every player after them once, so places are 1..n with no ties. */
function ladder(n: number, title = ''): Session {
  const players = Array.from({ length: n }, (_, i) => player(`p${i + 1}`, `Player ${i + 1}`))
  const games: Game[] = []
  for (let i = 1; i <= n; i++) for (let j = i + 1; j <= n; j++) games.push(scored([`p${i}`], [`p${j}`], 11, 5))
  return session(players, games, title)
}

// ---------- sizes ----------

describe('CARD_SIZES (plan gate: story and post)', () => {
  it('story is 1080×1920 and post is 1080×1350', () => {
    expect(CARD_SIZES).toEqual({ story: { width: 1080, height: 1920 }, post: { width: 1080, height: 1350 } })
  })

  it('MAX_CARD_NAME is a whole number of characters a 1080-wide card can carry', () => {
    expect(Number.isInteger(MAX_CARD_NAME)).toBe(true)
    expect(MAX_CARD_NAME).toBeGreaterThanOrEqual(12)
    expect(MAX_CARD_NAME).toBeLessThanOrEqual(40)
  })

  it('MAX_CARD_NAME is 24 (SPEC §2: the name is cut to 24 characters with "…")', () => {
    expect(MAX_CARD_NAME).toBe(24)
  })
})

// ---------- streak maths ----------

describe('bestStreak: the longest run of wins over the player’s scored games, in order', () => {
  it('is 0 for a player with no games', () => {
    expect(bestStreak(session([player('p1'), player('p2')]), 'p1')).toBe(0)
  })

  it('is 0 for a player who only lost', () => {
    expect(bestStreak(run('LLL'), 'p1')).toBe(0)
  })

  it('is 1 for a single win', () => {
    expect(bestStreak(run('W'), 'p1')).toBe(1)
    expect(bestStreak(run('LWL'), 'p1')).toBe(1)
  })

  it('takes the longest run, not the latest or the total: W W L W W W L W → 3', () => {
    expect(bestStreak(run('WWLWWWLW'), 'p1')).toBe(3)
  })

  it('counts a run at the start as well as one at the end', () => {
    expect(bestStreak(run('WWWWLW'), 'p1')).toBe(4)
    expect(bestStreak(run('LWLWWW'), 'p1')).toBe(3)
  })

  it('is the opponent’s streak from the other side of the same games', () => {
    // p2 wins every game p1 loses.
    expect(bestStreak(run('WWLWWWLW'), 'p2')).toBe(1)
    expect(bestStreak(run('LLLWL'), 'p2')).toBe(3)
  })

  it('does not break a run on a skipped game (W S W → 2)', () => {
    expect(bestStreak(run('WSW'), 'p1')).toBe(2)
    expect(bestStreak(run('WSSSWW'), 'p1')).toBe(3)
  })

  it('does not break a run on a cancelled game (W C W → 2)', () => {
    expect(bestStreak(run('WCW'), 'p1')).toBe(2)
    expect(bestStreak(run('WCSCW'), 'p1')).toBe(2)
  })

  it('does not count a skipped or cancelled game as a win', () => {
    expect(bestStreak(run('SSCC'), 'p1')).toBe(0)
    expect(bestStreak(run('WSCL'), 'p1')).toBe(1)
  })

  it('ignores a game still being played', () => {
    const s = run('WW')
    s.games.push(ended(['p1'], ['p2'], 'playing'))
    expect(bestStreak(s, 'p1')).toBe(2)
  })

  it('only looks at the player’s own games: other courts’ games in between don’t break it', () => {
    const s = session([player('p1'), player('p2'), player('p3'), player('p4')], [
      scored(['p1'], ['p2'], 11, 3),
      scored(['p3'], ['p4'], 11, 9),
      scored(['p4'], ['p3'], 11, 9),
      scored(['p2'], ['p1'], 4, 11),
      scored(['p3'], ['p4'], 11, 2),
      scored(['p1'], ['p3'], 11, 8),
    ])
    expect(bestStreak(s, 'p1')).toBe(3)
    expect(bestStreak(s, 'p3')).toBe(1)
  })

  it('counts wins on either side of the net and with a partner in doubles', () => {
    const players = ['a', 'b', 'c', 'd', 'e'].map((id) => player(id))
    const s: Session = {
      ...session(players, [
        scored(['a', 'b'], ['c', 'd'], 11, 6), // a wins (team A)
        scored(['c', 'e'], ['a', 'd'], 9, 11), // a wins (team B)
        scored(['a', 'c'], ['b', 'e'], 11, 10), // a wins
        scored(['b', 'c'], ['a', 'e'], 11, 4), // a loses
      ]),
      play: 'doubles',
    }
    expect(bestStreak(s, 'a')).toBe(3)
    expect(bestStreak(s, 'c')).toBe(2) // L, L, W (with a), W (with b)
    expect(bestStreak(s, 'e')).toBe(0)
  })

  it('is 0 for an unknown player', () => {
    expect(bestStreak(run('WWW'), 'nobody')).toBe(0)
  })
})

// ---------- player card ----------

describe('playerCardData: the player card’s layout data', () => {
  it('carries name, place of N, W–L, games, win %, best streak, signed point difference, title, date and footer', () => {
    const s = { ...run('WWLW', [player('p3', 'Juan')]), title: 'Saturday open play' }
    const data = playerCardData(s, 'p1', { date: NOON_UTC })
    expect(data).toEqual({
      name: 'Andrew',
      place: 1,
      of: 3,
      wins: 3,
      losses: 1,
      games: 4,
      record: `3${EN_DASH}1`,
      winRate: 75,
      streak: 2,
      diff: '+7', // 11+11+6+11 = 39 for, 7+7+11+7 = 32 against
      title: 'Saturday open play',
      date: expect.stringMatching(THU_12_NOV),
      footer: share.footer,
    })
  })

  it('takes place and the field size from the standings (removed players don’t count in “of”)', () => {
    const s = ladder(5)
    s.players.push(player('gone', 'Left early', 'removed'))
    const rows = standings(s)
    for (const r of rows) {
      const data = playerCardData(s, r.playerId, { date: NOON_UTC })!
      expect(data.place, r.name).toBe(r.place)
      expect(data.of, r.name).toBe(5)
    }
    expect(playerCardData(s, 'p5', { date: NOON_UTC })!.place).toBe(5)
  })

  it('gives tied players the same shared place', () => {
    // p1 and p2 each beat p3 once by the same score: equal on wins, rate, difference and points.
    const s = session([player('p1'), player('p2'), player('p3')], [scored(['p1'], ['p3'], 11, 5), scored(['p2'], ['p3'], 11, 5)])
    expect(playerCardData(s, 'p1', { date: NOON_UTC })!.place).toBe(1)
    expect(playerCardData(s, 'p2', { date: NOON_UTC })!.place).toBe(1)
    expect(playerCardData(s, 'p3', { date: NOON_UTC })!.place).toBe(3)
  })

  it('rounds the win rate to a whole percent (2 of 3 → 67, 1 of 3 → 33)', () => {
    expect(playerCardData(run('WWL'), 'p1', { date: NOON_UTC })!.winRate).toBe(67)
    expect(playerCardData(run('WWL'), 'p2', { date: NOON_UTC })!.winRate).toBe(33)
    expect(playerCardData(run('WWW'), 'p1', { date: NOON_UTC })!.winRate).toBe(100)
    expect(playerCardData(run('LLL'), 'p1', { date: NOON_UTC })!.winRate).toBe(0)
  })

  it('uses the minus sign (U+2212) for a negative difference and "0" for none', () => {
    const neg = playerCardData(run('L'), 'p1', { date: NOON_UTC })!
    expect(neg.diff).toBe(`${MINUS}5`)
    expect(neg.diff).not.toContain('-')
    const even = session([player('p1'), player('p2')], [scored(['p1'], ['p2'], 11, 5), scored(['p1'], ['p2'], 5, 11)])
    expect(playerCardData(even, 'p1', { date: NOON_UTC })!.diff).toBe('0')
  })

  it('handles a player with no scored games: 0–0, no win rate, no streak, a difference of 0', () => {
    const s = run('WS', [player('p3', 'Late Arrival')])
    const data = playerCardData(s, 'p3', { date: NOON_UTC })!
    expect(data).not.toBeNull()
    expect(data.name).toBe('Late Arrival')
    expect(data.wins).toBe(0)
    expect(data.losses).toBe(0)
    expect(data.games).toBe(0)
    expect(data.record).toBe(`0${EN_DASH}0`)
    expect(data.winRate).toBeNull()
    expect(data.streak).toBe(0)
    expect(data.diff).toBe('0')
    expect(data.of).toBe(3)
    expect(data.place).toBe(standings(s).find((r) => r.playerId === 'p3')!.place)
  })

  it('treats only skipped games as no scored games', () => {
    const data = playerCardData(run('SS'), 'p1', { date: NOON_UTC })!
    expect(data.games).toBe(0)
    expect(data.winRate).toBeNull()
    expect(data.record).toBe(`0${EN_DASH}0`)
  })

  it('uses the best streak, not the current one', () => {
    expect(playerCardData(run('WWWLW'), 'p1', { date: NOON_UTC })!.streak).toBe(3)
    expect(playerCardData(run('WSWCW'), 'p1', { date: NOON_UTC })!.streak).toBe(3)
  })

  it('returns null for an unknown player', () => {
    expect(playerCardData(run('W'), 'nobody', { date: NOON_UTC })).toBeNull()
  })

  it('returns null for a removed player', () => {
    const s = run('WW', [player('p3', 'Gone', 'removed')])
    expect(playerCardData(s, 'p3', { date: NOON_UTC })).toBeNull()
  })

  describe('no title', () => {
    it('has an empty title when the session has none, not the standings heading', () => {
      const data = playerCardData(run('W'), 'p1', { date: NOON_UTC })!
      expect(data.title).toBe('')
    })

    it('trims the session title', () => {
      const s = { ...run('W'), title: '  Friday night  ' }
      expect(playerCardData(s, 'p1', { date: NOON_UTC })!.title).toBe('Friday night')
    })

    it('treats a blank title as none', () => {
      const s = { ...run('W'), title: '   ' }
      expect(playerCardData(s, 'p1', { date: NOON_UTC })!.title).toBe('')
    })

    it('keeps a full 60-character title whole', () => {
      const title = 'Sunday Open Play (ALL LEVELS) at Claudex Courts, Quezon City'
      expect(title).toHaveLength(60)
      expect(playerCardData({ ...run('W'), title }, 'p1', { date: NOON_UTC })!.title).toBe(title)
    })
  })

  describe('long names cut', () => {
    const named = (name: string) => playerCardData(session([player('p1', name), player('p2')], [scored(['p1'], ['p2'], 11, 3)]), 'p1', { date: NOON_UTC })!

    it('keeps a name of exactly MAX_CARD_NAME characters as typed', () => {
      const name = 'A'.repeat(MAX_CARD_NAME)
      expect(named(name).name).toBe(name)
    })

    it('cuts a name one character over the limit, ending with "…"', () => {
      const name = 'B'.repeat(MAX_CARD_NAME + 1)
      const cut = named(name).name
      expect(cut).not.toBe(name)
      expect(cut.endsWith('…')).toBe(true)
      expect(Array.from(cut).length).toBeLessThanOrEqual(MAX_CARD_NAME)
    })

    it('keeps the start of a long name as typed', () => {
      const name = 'Maria Clara de los Santos Villanueva y Gonzales del Rosario' // 59
      const cut = named(name).name
      expect(cut.endsWith('…')).toBe(true)
      const kept = cut.slice(0, -1)
      expect(name.startsWith(kept.trimEnd())).toBe(true)
      expect(Array.from(kept.trimEnd()).length).toBeGreaterThanOrEqual(MAX_CARD_NAME - 3)
      expect(Array.from(cut).length).toBeLessThanOrEqual(MAX_CARD_NAME)
    })

    it('counts characters, not UTF-16 units, so an emoji or ñ is never split', () => {
      const short = '🏓'.repeat(MAX_CARD_NAME) // MAX characters, twice as many UTF-16 units
      expect(named(short).name).toBe(short)
      const cut = named(`Señor ${'🏓'.repeat(MAX_CARD_NAME)}`).name
      expect(cut.endsWith('…')).toBe(true)
      expect(cut).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/)
      expect(Array.from(cut).length).toBeLessThanOrEqual(MAX_CARD_NAME)
    })
  })

  it('formats the date for en-PH as weekday, day, month and year', () => {
    expect(playerCardData(run('W'), 'p1', { date: NOON_UTC })!.date).toMatch(THU_12_NOV)
  })

  it('carries the Paddle Stack link as the footer, and just the link (T8.7c)', () => {
    const data = playerCardData(run('W'), 'p1', { date: NOON_UTC })!
    expect(data.footer).toBe(share.footer)
    expect(data.footer).toBe('plotline.fit/paddle-stack')
    expect(data.footer).toContain('plotline.fit/paddle-stack')
  })

  describe('in Manila (UTC+8)', () => {
    let savedTz: string | undefined
    beforeEach(() => {
      savedTz = process.env.TZ
      process.env.TZ = 'Asia/Manila'
    })
    afterEach(() => {
      if (savedTz === undefined) delete process.env.TZ
      else process.env.TZ = savedTz
    })

    it('dates a 7:30 AM session to that day, though it is still the day before in UTC', () => {
      const morning = new Date('2026-11-11T23:30:00Z')
      expect(playerCardData(run('W'), 'p1', { date: morning })!.date).toMatch(THU_12_NOV)
      expect(groupCardPages(run('W'), { date: morning, size: 'post' })[0].date).toMatch(THU_12_NOV)
    })

    it('dates an 11:30 PM session to that day, not the next', () => {
      const night = new Date('2026-11-12T15:30:00Z')
      expect(playerCardData(run('W'), 'p1', { date: night })!.date).toMatch(THU_12_NOV)
      expect(groupCardPages(run('W'), { date: night, size: 'story' })[0].date).toMatch(THU_12_NOV)
    })
  })
})

// ---------- group card (T9.1: every player) ----------

const SIZES: CardSize[] = ['story', 'post']
/** Rows one column holds (SPEC §6 2026-12-07: "today 18 on a story, 11 on a post"). */
const ONE_COLUMN: Record<CardSize, number> = { story: 18, post: 11 }
/** Players one image holds (the plan gate: two columns at the minimum row height). */
const CAPACITY: Record<CardSize, number> = { story: 64, post: 36 }
/**
 * The rows area a column has, as implied by the capacity: ceil(capacity / 2) rows of GROUP_MIN_ROW_HEIGHT fit, one
 * more doesn't. A two-column page's row height is min(GROUP_ROW_HEIGHT, area / rows per column).
 */
const area = (size: CardSize) => ({ min: (CAPACITY[size] / 2) * 40, max: (CAPACITY[size] / 2 + 1) * 40 })

const pagesOf = (n: number, size: CardSize, title = '') => groupCardPages(ladder(n, title), { date: NOON_UTC, size })
const allRows = (pages: GroupCardData[]) => pages.flatMap((p) => p.rows)

/** Every player exactly once, in place order, across all the images. */
function expectEveryPlayerOnce(pages: GroupCardData[], s: Session, label: string) {
  const want = standings(s)
  const rows = allRows(pages)
  expect(rows.map((r) => r.name), `${label}: every player, in place order`).toEqual(want.map((r) => r.name))
  expect(rows.map((r) => r.place), `${label}: places in order`).toEqual(want.map((r) => r.place))
  expect(new Set(rows.map((r) => r.name)).size, `${label}: nobody twice`).toBe(want.length)
}

/** Each image: numbered 1..pages, full but for the last, laid out by groupLayout for its own rows, header and footer on it. */
function expectPagesWellFormed(pages: GroupCardData[], n: number, size: CardSize, label: string) {
  const cap = groupPageCapacity(size)
  pages.forEach((p, i) => {
    const at = `${label}, image ${i + 1}`
    expect(p.page, at).toBe(i + 1)
    expect(p.pages, at).toBe(pages.length)
    expect(p.rows.length, at).toBe(i < pages.length - 1 ? cap : n - cap * (pages.length - 1))
    expect({ columns: p.columns, rowHeight: p.rowHeight }, at).toEqual(groupLayout(p.rows.length, size))
    expect(p, `${at}: no "+N more"`).not.toHaveProperty('more')
    expect(p.date, at).toMatch(THU_12_NOV)
    expect(p.footer, at).toBe(share.footer)
    expect(p.title, at).toBe(pages[0].title)
  })
}

describe('group card sizes (T9.1 plan gate)', () => {
  it('GROUP_ROW_HEIGHT is today’s row step: 68 on a story, 62 on a post', () => {
    expect(GROUP_ROW_HEIGHT).toEqual({ story: 68, post: 62 })
  })

  it('GROUP_MIN_ROW_HEIGHT is 40 card pixels', () => {
    expect(GROUP_MIN_ROW_HEIGHT).toBe(40)
  })

  it('groupPageCapacity: one image holds 64 players on a story and 36 on a post (two columns at the smallest rows)', () => {
    expect(groupPageCapacity('story')).toBe(CAPACITY.story)
    expect(groupPageCapacity('post')).toBe(CAPACITY.post)
    // Two columns at GROUP_MIN_ROW_HEIGHT: an even number of rows.
    for (const size of SIZES) expect(groupPageCapacity(size) % 2, size).toBe(0)
  })

  it('the old one-column cut is gone (groupCardData, groupRowsFit and share.more)', async () => {
    const mod = await import('./cardData')
    expect(mod).not.toHaveProperty('groupCardData')
    expect(mod).not.toHaveProperty('groupRowsFit')
    expect(share).not.toHaveProperty('more')
  })
})

describe('groupLayout: one or two columns, rows that shrink as the list grows', () => {
  for (const size of SIZES) {
    it(`${size}: one column at the full row height up to ${ONE_COLUMN[size]} players`, () => {
      for (let count = 1; count <= ONE_COLUMN[size]; count++) {
        expect(groupLayout(count, size), `${count} players`).toEqual({ columns: 1, rowHeight: GROUP_ROW_HEIGHT[size] })
      }
    })

    it(`${size}: two columns from ${ONE_COLUMN[size] + 1} players up to the image’s capacity`, () => {
      for (let count = ONE_COLUMN[size] + 1; count <= CAPACITY[size]; count++) {
        expect(groupLayout(count, size).columns, `${count} players`).toBe(2)
      }
    })

    it(`${size}: in two columns the row height is min(GROUP_ROW_HEIGHT, rows area / rows per column), never below 40`, () => {
      const { min, max } = area(size)
      for (let count = ONE_COLUMN[size] + 1; count <= CAPACITY[size]; count++) {
        const perColumn = Math.ceil(count / 2)
        const { rowHeight } = groupLayout(count, size)
        expect(rowHeight, `${count} players: at least the minimum`).toBeGreaterThanOrEqual(GROUP_MIN_ROW_HEIGHT)
        expect(rowHeight, `${count} players: at most the full row height`).toBeLessThanOrEqual(GROUP_ROW_HEIGHT[size])
        expect(rowHeight * perColumn, `${count} players: the column fits the rows area`).toBeLessThanOrEqual(max)
        // As big as the area allows (one pixel of rounding).
        expect(rowHeight, `${count} players: no smaller than it needs to be`).toBeGreaterThanOrEqual(Math.min(GROUP_ROW_HEIGHT[size], min / perColumn) - 1)
      }
    })

    it(`${size}: rows never grow as the list grows`, () => {
      let last = Infinity
      for (let count = 1; count <= CAPACITY[size]; count++) {
        const { rowHeight } = groupLayout(count, size)
        expect(rowHeight, `${count} players`).toBeLessThanOrEqual(last)
        last = rowHeight
      }
    })
  }

  it('keeps the full row height while two columns still have room: 19 and 24 on a story, 12, 18 and 19 on a post', () => {
    expect(groupLayout(19, 'story')).toEqual({ columns: 2, rowHeight: 68 })
    expect(groupLayout(24, 'story')).toEqual({ columns: 2, rowHeight: 68 })
    expect(groupLayout(12, 'post')).toEqual({ columns: 2, rowHeight: 62 })
    expect(groupLayout(18, 'post')).toEqual({ columns: 2, rowHeight: 62 })
    expect(groupLayout(19, 'post')).toEqual({ columns: 2, rowHeight: 62 })
  })

  it('shrinks the rows for a long list: 40 on a story (20 per column) and 36 on a post (18 per column)', () => {
    const story40 = groupLayout(40, 'story').rowHeight
    expect(story40).toBeGreaterThanOrEqual(63)
    expect(story40).toBeLessThanOrEqual(66)
    const post36 = groupLayout(36, 'post').rowHeight
    expect(post36).toBeGreaterThanOrEqual(GROUP_MIN_ROW_HEIGHT)
    expect(post36).toBeLessThanOrEqual(42.3)
  })

  it('at capacity the rows are at least the minimum height (64 on a story, 36 on a post)', () => {
    expect(groupLayout(64, 'story').rowHeight).toBeGreaterThanOrEqual(GROUP_MIN_ROW_HEIGHT)
    expect(groupLayout(64, 'story').rowHeight).toBeLessThan(41.25 + 0.01)
    expect(groupLayout(36, 'post').rowHeight).toBeGreaterThanOrEqual(GROUP_MIN_ROW_HEIGHT)
  })
})

describe('groupCardPages: every player on the group card (T9.1)', () => {
  // TASKS.md T9.1 Acceptance: 1, 11, 12, 18, 19, 24, 40 and the overflow count on both sizes.
  const cases: { n: number; story: { pages: number; columns: (1 | 2)[] }; post: { pages: number; columns: (1 | 2)[] } }[] = [
    { n: 1, story: { pages: 1, columns: [1] }, post: { pages: 1, columns: [1] } },
    { n: 11, story: { pages: 1, columns: [1] }, post: { pages: 1, columns: [1] } },
    { n: 12, story: { pages: 1, columns: [1] }, post: { pages: 1, columns: [2] } },
    { n: 18, story: { pages: 1, columns: [1] }, post: { pages: 1, columns: [2] } },
    { n: 19, story: { pages: 1, columns: [2] }, post: { pages: 1, columns: [2] } },
    { n: 24, story: { pages: 1, columns: [2] }, post: { pages: 1, columns: [2] } },
    // 40 is past a post's two columns (36): 36 on the first image, 4 on the second (one column).
    { n: 40, story: { pages: 1, columns: [2] }, post: { pages: 2, columns: [2, 1] } },
  ]

  for (const c of cases) {
    for (const size of SIZES) {
      const want = c[size]
      it(`${c.n} player${c.n === 1 ? '' : 's'} on a ${size}: ${want.pages} image${want.pages === 1 ? '' : 's'}, ${want.columns.join(' then ')} column(s), everyone exactly once in place order`, () => {
        const s = ladder(c.n)
        const pages = groupCardPages(s, { date: NOON_UTC, size })
        expect(pages, 'images').toHaveLength(want.pages)
        expect(pages.map((p) => p.columns), 'columns').toEqual(want.columns)
        expectEveryPlayerOnce(pages, s, `${c.n} on ${size}`)
        expectPagesWellFormed(pages, c.n, size, `${c.n} on ${size}`)
      })
    }
  }

  for (const size of SIZES) {
    it(`${size}: a second image only past the two-column limit (${CAPACITY[size]} on one image, ${CAPACITY[size] + 1} on two)`, () => {
      const cap = CAPACITY[size]
      const full = groupCardPages(ladder(cap), { date: NOON_UTC, size })
      expect(full, `${cap} players`).toHaveLength(1)
      expect(full[0].rows, `${cap} players`).toHaveLength(cap)
      expect(full[0]).toMatchObject({ columns: 2, page: 1, pages: 1 })

      const over = ladder(cap + 1)
      const pages = groupCardPages(over, { date: NOON_UTC, size })
      expect(pages, `${cap + 1} players`).toHaveLength(2)
      expect(pages[0].rows).toHaveLength(cap)
      expect(pages[1].rows).toHaveLength(1)
      expect(pages[1].rows[0]).toMatchObject({ place: cap + 1, name: `Player ${cap + 1}` })
      expect(pages.map((p) => [p.page, p.pages])).toEqual([
        [1, 2],
        [2, 2],
      ])
      // The second image is laid out for its own rows: one player, one column at the full height.
      expect({ columns: pages[1].columns, rowHeight: pages[1].rowHeight }).toEqual({ columns: 1, rowHeight: GROUP_ROW_HEIGHT[size] })
      expectEveryPlayerOnce(pages, over, `${cap + 1} on ${size}`)
      expectPagesWellFormed(pages, cap + 1, size, `${cap + 1} on ${size}`)
    })

    it(`${size}: a third image past two full images (${2 * CAPACITY[size] + 1} players)`, () => {
      const n = 2 * CAPACITY[size] + 1
      const s = ladder(n)
      const pages = groupCardPages(s, { date: NOON_UTC, size })
      expect(pages).toHaveLength(3)
      expect(pages.map((p) => p.rows.length)).toEqual([CAPACITY[size], CAPACITY[size], 1])
      expectEveryPlayerOnce(pages, s, `${n} on ${size}`)
      expectPagesWellFormed(pages, n, size, `${n} on ${size}`)
    })

    it(`${size}: a second image with more than one column’s worth is laid out in two columns by the same rule`, () => {
      const n = CAPACITY[size] + ONE_COLUMN[size] + 2
      const pages = groupCardPages(ladder(n), { date: NOON_UTC, size })
      expect(pages).toHaveLength(2)
      expect(pages[1].rows).toHaveLength(ONE_COLUMN[size] + 2)
      expect({ columns: pages[1].columns, rowHeight: pages[1].rowHeight }).toEqual(groupLayout(ONE_COLUMN[size] + 2, size))
      expect(pages[1].columns).toBe(2)
    })
  }

  it('no image carries a "+N more" count, at any size or length', () => {
    for (const size of SIZES) {
      for (const n of [1, 17, 18, 19, 40, CAPACITY[size] + 7]) {
        for (const p of pagesOf(n, size)) {
          expect(p, `${n} on ${size}`).not.toHaveProperty('more')
          expect(JSON.stringify(p), `${n} on ${size}`).not.toMatch(/\+\s?\d+\s+more/i)
        }
      }
    }
  })

  it('maps each standings row to place, name, W–L record and signed difference, in standings order', () => {
    const s = session([player('p1', 'Andrew'), player('p2', 'Maria'), player('p3', 'Juan'), player('p4', 'Jose')], [
      scored(['p1'], ['p4'], 11, 7),
      scored(['p2'], ['p3'], 11, 0),
      scored(['p1'], ['p3'], 11, 9),
    ])
    const pages = groupCardPages(s, { date: NOON_UTC, size: 'post' })
    expect(pages).toHaveLength(1)
    expect(pages[0].rows).toEqual(
      standings(s).map((r) => ({
        place: r.place,
        name: r.name,
        record: `${r.wins}${EN_DASH}${r.losses}`,
        diff: r.pointsFor - r.pointsAgainst > 0 ? `+${r.pointsFor - r.pointsAgainst}` : r.pointsFor === r.pointsAgainst ? '0' : `${MINUS}${r.pointsAgainst - r.pointsFor}`,
      })),
    )
    expect(pages[0].rows[0]).toEqual({ place: 1, name: 'Andrew', record: `2${EN_DASH}0`, diff: '+6' })
  })

  it('keeps shared places for tied players across the page break', () => {
    // Everyone 0–0: all tied on place 1, so each image's rows carry place 1.
    const players = Array.from({ length: CAPACITY.post + 3 }, (_, i) => player(`p${i + 1}`, `Waiting ${i + 1}`))
    const s = session(players)
    const pages = groupCardPages(s, { date: NOON_UTC, size: 'post' })
    expect(pages).toHaveLength(2)
    expect(allRows(pages).map((r) => r.place)).toEqual(standings(s).map((r) => r.place))
    expectEveryPlayerOnce(pages, s, 'tied')
  })

  it('leaves removed players out of every image', () => {
    const s = ladder(26)
    s.players[1] = { ...s.players[1], status: 'removed' }
    s.players[20] = { ...s.players[20], status: 'removed' }
    const pages = groupCardPages(s, { date: NOON_UTC, size: 'post' })
    const names = allRows(pages).map((r) => r.name)
    expect(names).not.toContain('Player 2')
    expect(names).not.toContain('Player 21')
    expect(names).toHaveLength(24)
    expect(pages[0].columns).toBe(2)
    expectEveryPlayerOnce(pages, s, 'removed')
  })

  it('lists players with no scored games too (they are in the standings)', () => {
    const s = run('W', [player('p3', 'Late Arrival')])
    const late = groupCardPages(s, { date: NOON_UTC, size: 'post' })[0].rows.find((r) => r.name === 'Late Arrival')
    expect(late).toEqual({ place: expect.any(Number), name: 'Late Arrival', record: `0${EN_DASH}0`, diff: '0' })
  })

  describe('long names still cut with "…"', () => {
    const long = (i: number) => `Maria Clara de los Santos Villanueva ${i}` // 38+ characters

    it('cuts long names on the rows the same way as the player card', () => {
      const s = session([player('p1', long(1)), player('p2')], [scored(['p1'], ['p2'], 11, 3)])
      const row = groupCardPages(s, { date: NOON_UTC, size: 'story' })[0].rows[0]
      expect(row.name.endsWith('…')).toBe(true)
      expect(Array.from(row.name).length).toBeLessThanOrEqual(MAX_CARD_NAME)
      expect(row.name).toBe(playerCardData(s, 'p1', { date: NOON_UTC })!.name)
    })

    for (const size of SIZES) {
      it(`${size}: cuts every long name in two columns and on a second image`, () => {
        const n = CAPACITY[size] + 4
        const players = Array.from({ length: n }, (_, i) => player(`p${i + 1}`, long(i + 1)))
        const s = session(players)
        const pages = groupCardPages(s, { date: NOON_UTC, size })
        expect(pages).toHaveLength(2)
        expect(pages[0].columns).toBe(2)
        for (const r of allRows(pages)) {
          expect(r.name.endsWith('…'), r.name).toBe(true)
          expect(Array.from(r.name).length, r.name).toBeLessThanOrEqual(MAX_CARD_NAME)
          expect(long(0).startsWith(r.name.slice(0, -1).trimEnd().slice(0, 20)), r.name).toBe(true)
        }
        expect(allRows(pages)).toHaveLength(n)
      })
    }
  })

  it('puts the trimmed session title, or the default heading, on every image', () => {
    const titled = groupCardPages({ ...ladder(CAPACITY.post + 1), title: '  Saturday open play ' }, { date: NOON_UTC, size: 'post' })
    expect(titled).toHaveLength(2)
    for (const p of titled) expect(p.title).toBe('Saturday open play')
    for (const p of pagesOf(CAPACITY.post + 1, 'post')) expect(p.title).toBe(share.defaultTitle)
    expect(groupCardPages({ ...ladder(3), title: '   ' }, { date: NOON_UTC, size: 'post' })[0].title).toBe(share.defaultTitle)
  })

  it('makes one empty image for a session with no players', () => {
    const pages = groupCardPages(session([]), { date: NOON_UTC, size: 'story' })
    expect(pages).toHaveLength(1)
    expect(pages[0].rows).toEqual([])
    expect(pages[0]).toMatchObject({ page: 1, pages: 1, columns: 1 })
    expect(pages[0]).not.toHaveProperty('more')
  })

  it('carries the date and the footer on every image', () => {
    for (const p of pagesOf(CAPACITY.story + 1, 'story')) {
      expect(p.date).toMatch(THU_12_NOV)
      expect(p.footer).toBe(share.footer)
    }
  })
})

