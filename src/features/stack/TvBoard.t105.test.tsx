// T10.5 TV board (TASKS.md Milestone 10; SPEC §3 `/paddle-stack` row, §4 "Next game"; SPEC §6 row of 2026-12-23).
// Do: "the courts are drawn as in T10.3a and fill the screen, with names as large as fit and the minutes on court; the
// bottom band shows the next game as paddles, who comes after, players on a break and the join QR while live. Win
// streaks, the last score, the 'Next up on Court' banner, the venue's name and logo, call-outs and Exit TV mode stay."
// Acceptance: "tests cover 1, 2, 4 and 12 courts, singles, long names, an empty court, streaks, the last score, a break
// list, live and not live".
//
// Plan names:
// - `TvBoard({ session, nowOn, onExit, joinCode, now?, venue? })`: `now` epoch ms, `venue` a `LiveVenue`;
// - a court region `${tv.court} n` with `.stack-tv-band` (heading, `.stack-tv-last`, `.stack-tv-time`: `board.minutes(n)`
//   or `board.justStarted`) and `.stack-tv-pitch` (the drawn court, one `.stack-tv-name` per player, `aria-hidden`, and
//   `.stack-tv-streak`); the teams are also one hidden sentence for screen readers, "Ana & Ben vs Carla & Dino";
// - region `tv.upNext`: with a settled next game, heading `board.nextGame`, `tv.getReady` and paddles by team (list
//   items: team A then team B); otherwise heading `tv.upNext`, `tv.frontOfLine` and the front of the line in order;
// - region `tv.then` (`.stack-tv-then`): who comes after, at most a court's worth, only when someone does;
// - `.stack-tv-venue`: the venue's name and logo beside the title.
// The banner, Exit and Escape are in TvBoard.test.tsx, the last score, single streaks, the break list and the footer in
// TvBoard.t86.test.tsx, the join QR in TvBoard.join.test.tsx, the drawn lines in CourtLines.t105.test.tsx, the page's
// part (`now`, `venue`, the `?tv=1` window) in StackPage.tv.t105.test.tsx. Sizes and overlaps are Playwright's.
import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { addMatch, createSession, fillCourts, nextGame, recordScore, timeOut } from './engine'
import { venueLogoUrl } from './live/handoff'
import type { LiveVenue } from './live/liveKey'
import { shortJoinLink } from './live/joinLink'
import { TvBoard } from './TvBoard'
import type { Format, Game, Level, Session, Team } from './types'

// qr-creator draws on a real canvas, which jsdom lacks.
const qrRender = vi.fn()
vi.mock('qr-creator', () => ({ default: { render: (...a: unknown[]) => qrRender(...a) } }))

const { board, tv } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned']
const MIN = 60_000

beforeEach(() => {
  qrRender.mockReset()
})

// ---------- helpers ----------

type CreateInput = Parameters<typeof createSession>[0]

const start = (format: Format, courts: number, count: number, more: Partial<CreateInput> = {}, now?: number) =>
  fillCourts(createSession({ format, courts, names: NAMES.slice(0, count), ...more }), now)

function renderTv(session: Session, props: { now?: number; venue?: LiveVenue; joinCode?: string | null; nowOn?: number | null } = {}) {
  const { nowOn = null, ...rest } = props
  return render(<TvBoard session={session} nowOn={nowOn} onExit={vi.fn()} {...rest} />)
}

const court = (n: number) => screen.getByRole('region', { name: `${tv.court} ${n}` })
const courts = () => screen.getAllByRole('region', { name: new RegExp(`^${tv.court} \\d+$`) })
const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const hidden = (el: Element) => el.closest('[aria-hidden="true"]') !== null

/** The names drawn on a court, in page order. */
const drawn = (n: number) => [...court(n).querySelectorAll('.stack-tv-pitch .stack-tv-name')].map(text)

/** What a screen reader gets from an element: its text without the decoration. */
function spoken(el: Element): string {
  const copy = el.cloneNode(true) as Element
  copy.querySelectorAll('[aria-hidden="true"]').forEach((x) => x.remove())
  return text(copy)
}

const nameOf = (s: Session, id: string) => s.players.find((p) => p.id === id)!.name
const names = (s: Session, ids: readonly string[]) => ids.map((id) => nameOf(s, id))
const ids = (s: Session, ...list: string[]) => list.map((n) => s.players.find((p) => p.name === n)!.id) as Team
const on = (s: Session, n: number) => s.games.find((g) => g.court === n && g.status === 'playing')
const sentence = (s: Session, g: Game) => `${names(s, g.teamA).join(' & ')} ${tv.vs} ${names(s, g.teamB).join(' & ')}`

const upNext = () => screen.getByRole('region', { name: tv.upNext })
const items = () => within(upNext()).queryAllByRole('listitem')
const shownNext = () => items().map(spoken)
const thenRegion = () => screen.queryByRole('region', { name: tv.then })
/** The players named in "then", in the order they are read. */
const shownThen = () => {
  const region = thenRegion()
  return region ? [...spoken(region).replace(tv.then, '').matchAll(new RegExp(NAMES.join('|'), 'g'))].map((m) => m[0]) : []
}

// ---------- copy ----------

describe('T10.5 copy in paddleStack.tv', () => {
  it('getReady, frontOfLine and then are set, each its own words', () => {
    const copy = [tv.getReady, tv.frontOfLine, tv.then]
    for (const c of copy) {
      expect(typeof c).toBe('string')
      expect(c.trim()).not.toBe('')
    }
    expect(new Set(copy).size).toBe(3)
  })
})

// ---------- the courts ----------

describe('T10.5 the courts, drawn with their players (1, 2, 4 and 12 courts)', () => {
  it.each([1, 2, 4, 12])('%i court(s): one each, in order, with every player’s name once, team A then team B', (n) => {
    const many = Array.from({ length: n * 4 + 2 }, (_, i) => `Player ${i + 1}`)
    const s = fillCourts(createSession({ format: 'fair', courts: n, names: many }))
    renderTv(s)
    expect(courts().map((r) => r.getAttribute('aria-label'))).toEqual(Array.from({ length: n }, (_, i) => `${tv.court} ${i + 1}`))
    for (let c = 1; c <= n; c++) {
      const g = on(s, c)!
      expect(drawn(c), `court ${c}`).toEqual(names(s, [...g.teamA, ...g.teamB]))
      expect(within(court(c)).getByText(sentence(s, g)), `court ${c}, read aloud`).toBeInTheDocument()
    }
  })

  it('screen readers get the teams once, as one sentence: the drawn names are decoration', () => {
    renderTv(start('fair', 1, 6))
    const line = within(court(1)).getByText(`Ana & Cy ${tv.vs} Ben & Dee`)
    expect(hidden(line), 'the sentence').toBe(false)
    const drawnNames = [...court(1).querySelectorAll('.stack-tv-name')]
    expect(drawnNames).toHaveLength(4)
    for (const el of drawnNames) expect(hidden(el), `${text(el)} drawn`).toBe(true)
    expect(spoken(court(1)).match(/Ana/g)).toHaveLength(1)
  })

  it('singles: one name a side', () => {
    const s = start('fair', 2, 6, { play: 'singles' })
    renderTv(s)
    expect(drawn(1)).toEqual(['Ana', 'Ben'])
    expect(drawn(2)).toEqual(['Cy', 'Dee'])
    expect(within(court(1)).getByText(`Ana ${tv.vs} Ben`)).toBeInTheDocument()
  })

  it('long names are written in full', () => {
    const long = ['Maria Consolacion dela Cruz-Villanueva', 'Bartholomew Christopher Santos III', 'Jo', 'Alexandrina Montgomery-Reyes', 'Niño']
    renderTv(fillCourts(createSession({ format: 'fair', courts: 1, names: long })))
    expect(drawn(1)).toEqual([long[0], long[2], long[1], long[3]])
  })

  it('an empty court says how many it waits for, with no names, no time and no streak', () => {
    const { unmount } = renderTv(start('fair', 2, 6, {}, 0), { now: 5 * MIN })
    expect(drawn(1)).toHaveLength(4)
    expect(court(2)).toHaveTextContent(tv.waiting)
    for (const cls of ['.stack-tv-name', '.stack-tv-time', '.stack-tv-streak']) expect(court(2).querySelector(cls), cls).toBeNull()
    unmount()
    renderTv(start('fair', 2, 3, { play: 'singles' }))
    expect(drawn(1)).toHaveLength(2)
    expect(court(2)).toHaveTextContent(tv.waitingSingles)
    expect(court(2).querySelector('.stack-tv-name')).toBeNull()
  })
})

// ---------- the minutes ----------

describe('T10.5 the minutes on court', () => {
  const time = (n: number) => {
    const el = court(n).querySelector('.stack-tv-band .stack-tv-time')
    return el && text(el)
  }

  it.each([
    ['late at night, past midnight in Manila', '2026-12-23T23:55:00+08:00'],
    ['early in the morning, the day before in UTC', '2026-12-24T06:55:00+08:00'],
  ])('%s: "Just started" for the first minute, then whole minutes', (_, iso) => {
    const at = Date.parse(iso)
    const s = start('fair', 1, 6, {}, at)
    const { rerender } = renderTv(s, { now: at })
    const move = (ms: number) => rerender(<TvBoard session={s} nowOn={null} onExit={vi.fn()} now={at + ms} />)
    expect(time(1)).toBe(board.justStarted)
    move(MIN - 1)
    expect(time(1)).toBe(board.justStarted)
    move(MIN)
    expect(time(1)).toBe(board.minutes(1))
    move(10 * MIN - 1)
    expect(time(1)).toBe(board.minutes(9))
    move(75 * MIN)
    expect(time(1)).toBe(board.minutes(75))
  })

  it('each court has its own time; none without a start time (an older stack) or with a clock behind it', () => {
    const now = Date.parse('2026-12-23T23:55:00+08:00')
    const s = fillCourts(createSession({ format: 'fair', courts: 4, names: Array.from({ length: 18 }, (_, i) => `P${i + 1}`) }), now - 12 * MIN)
    on(s, 2)!.startedAt = now - 30_000
    delete on(s, 3)!.startedAt
    on(s, 4)!.startedAt = now + MIN
    renderTv(s, { now })
    expect([1, 2, 3, 4].map(time)).toEqual([board.minutes(12), board.justStarted, null, null])
  })

  it('stands in the band beside the last score', () => {
    let s = start('fair', 1, 8, {}, 0)
    s = fillCourts(recordScore(s, on(s, 1)!.id, 7, 11), 20 * MIN)
    renderTv(s, { now: 23 * MIN })
    const band = court(1).querySelector('.stack-tv-band')
    expect(text(band!.querySelector('.stack-tv-last'))).toBe(tv.lastGame(11, 7))
    expect(text(band!.querySelector('.stack-tv-time'))).toBe(board.minutes(3))
  })
})

// ---------- streaks ----------

describe('T10.5 win streaks on the drawn court', () => {
  it('both sides on a streak: team A’s chip, then team B’s, on the court and read aloud', () => {
    const base = start('fair', 1, 6)
    const won = (id: string, winners: Team, losers: Team): Game => ({ id, court: 1, teamA: winners, teamB: losers, status: 'scored', scoreA: 11, scoreB: 5 })
    const [a, b, others] = [ids(base, 'Ana', 'Cy'), ids(base, 'Ben', 'Dee'), ids(base, 'Eli', 'Fay')]
    const s: Session = {
      ...base,
      games: [won('w1', a, others), won('w2', b, others), won('w3', a, others), won('w4', b, others), won('w5', b, others), ...base.games],
    }
    renderTv(s)
    const chips = [...court(1).querySelectorAll('.stack-tv-pitch .stack-tv-streak')]
    expect(chips.map(text)).toEqual([tv.streak(2), tv.streak(3)])
    for (const c of chips) expect(hidden(c), 'the chip reaches screen readers').toBe(false)
  })
})

// ---------- the next game ----------

describe('T10.5 bottom band: the next game, once the line settles it', () => {
  /** Region `tv.upNext` shows this game: its heading, "get ready", and a paddle per player, team A then team B. */
  function expectNext(teamA: string[], teamB: string[]) {
    expect(within(upNext()).getByRole('heading', { name: board.nextGame })).toBeInTheDocument()
    expect(within(upNext()).queryByRole('heading', { name: tv.upNext })).toBeNull()
    expect(upNext()).toHaveTextContent(tv.getReady)
    expect(upNext()).not.toHaveTextContent(tv.frontOfLine)
    expect(shownNext()).toEqual([...teamA, ...teamB])
    // The board's paddles (Paddle.tsx), a tone per team.
    const tones = items().map((li) => ['a', 'b', 'plain'].find((t) => li.querySelector('.sb-paddle')?.classList.contains(t)))
    expect(tones).toEqual([...teamA.map(() => 'a'), ...teamB.map(() => 'b')])
  }

  it('Fair rotation: Eli & Gus, then Fay & Hal', () => {
    renderTv(start('fair', 1, 8))
    expectNext(['Eli', 'Gus'], ['Fay', 'Hal'])
  })

  it('singles: one against one', () => {
    renderTv(start('fair', 1, 6, { play: 'singles' }))
    expectNext(['Cy'], ['Dee'])
  })

  it('a locked pair and a fixed match stand as they will play', () => {
    const { unmount } = renderTv(start('fair', 1, 8, { locks: [['Eli', 'Fay']] }))
    expectNext(['Eli', 'Fay'], ['Gus', 'Hal'])
    unmount()
    const s = start('fair', 1, 8)
    renderTv(addMatch(s, ids(s, 'Eli', 'Hal'), ids(s, 'Fay', 'Gus')))
    expectNext(['Eli', 'Hal'], ['Fay', 'Gus'])
  })

  it.each(['americano', 'mexicano'] as const)('%s, now that a court refills at once (T10.6c); nobody is named after it', (format) => {
    const s = start(format, 1, 12)
    const next = nextGame(s)
    expect([...names(s, [...next!.teamA, ...next!.teamB])].sort()).toEqual(['Eli', 'Fay', 'Gus', 'Hal'])
    renderTv(s)
    expectNext(names(s, next!.teamA), names(s, next!.teamB))
    expect(thenRegion()).toBeNull()
    expect(upNext()).not.toHaveTextContent(/\brounds?\b/i)
  })

  it.each(['fair', 'americano', 'mexicano'] as const)('%s: is the game that then goes on court', (format) => {
    const s = start(format, 1, 10)
    const { rerender } = renderTv(s)
    const shown = shownNext()
    expect(shown).toHaveLength(4)
    const after = fillCourts(recordScore(s, on(s, 1)!.id, 11, 6))
    rerender(<TvBoard session={after} nowOn={1} onExit={vi.fn()} />)
    expect(drawn(1)).toEqual(shown)
    expect(shownNext()).not.toEqual(shown)
  })
})

describe('T10.5 bottom band: the front of the line, when the next game isn’t settled', () => {
  function expectFront(list: string[]) {
    expect(within(upNext()).getByRole('heading', { name: tv.upNext })).toBeInTheDocument()
    expect(within(upNext()).queryByRole('heading', { name: board.nextGame })).toBeNull()
    expect(upNext()).toHaveTextContent(tv.frontOfLine)
    expect(upNext()).not.toHaveTextContent(tv.getReady)
    expect(shownNext(), 'in line order').toEqual(list)
  }

  it('too few waiting: shows who is', () => {
    renderTv(start('fair', 1, 7))
    expectFront(['Eli', 'Fay', 'Gus'])
  })

  it('Winners stay: the first four of the line', () => {
    const s = start('winners-split', 1, 12)
    expect(nextGame(s)).toBeNull()
    renderTv(s)
    expectFront(names(s, s.line.slice(0, 4)))
  })

  it.each(['americano', 'mexicano'] as const)('%s, with too few waiting: who is (T10.6c)', (format) => {
    const s = start(format, 1, 7)
    expect(nextGame(s)).toBeNull()
    renderTv(s)
    expectFront(['Eli', 'Fay', 'Gus'])
  })

  it('singles: the first two at most', () => {
    // Skill groups, 2 courts: Eli (Advanced) plays Ana or Ben if court 1 ends first, or Fay if court 2 does.
    const levels: Level[] = [3, 3, 1, 1, 3, 1, 2]
    const s = start('skill-groups', 2, 7, { play: 'singles', names: levels.map((level, i) => ({ name: NAMES[i], level })) })
    expect(nextGame(s)).toBeNull()
    expect(s.line).toHaveLength(3)
    renderTv(s)
    expectFront(['Eli', 'Fay'])
  })

  it('nobody waiting: says so, promises no game and shows nobody after', () => {
    renderTv(start('fair', 1, 4))
    expect(within(upNext()).getByText(tv.lineEmpty)).toBeInTheDocument()
    expect(within(upNext()).getByRole('heading', { name: tv.upNext })).toBeInTheDocument()
    expect(upNext()).not.toHaveTextContent(tv.getReady)
    expect(items()).toHaveLength(0)
    expect(thenRegion()).toBeNull()
  })
})

// ---------- who comes after ----------

describe('T10.5 bottom band: who comes after', () => {
  it('shows the next court’s worth after the next game, in line order, in .stack-tv-then', () => {
    // 14 players, 1 court: Eli, Fay, Gus and Hal are next, then Ida, Jo, Kit and Lu; Mo and Ned wait longer.
    renderTv(start('fair', 1, 14))
    expect(thenRegion()).toHaveClass('stack-tv-then')
    expect(shownThen()).toEqual(['Ida', 'Jo', 'Kit', 'Lu'])
  })

  it('shows fewer when fewer come after, and isn’t there when nobody does', () => {
    const { unmount } = renderTv(start('fair', 1, 9))
    expect(shownThen()).toEqual(['Ida'])
    unmount()
    const { container } = renderTv(start('fair', 1, 8))
    expect(thenRegion()).toBeNull()
    expect(container.querySelector('.stack-tv-then')).toBeNull()
  })

  it('singles: the next two at most', () => {
    // Ana plays Ben; Cy and Dee are next.
    renderTv(start('fair', 1, 8, { play: 'singles' }))
    expect(shownThen()).toEqual(['Eli', 'Fay'])
  })

  it('leaves nobody out when the next game skips someone in the line', () => {
    // Skill groups: Fay (Intermediate) stands second, but the next four Beginners play first.
    const level = (n: string): Level => (n === 'Fay' || n === 'Jo' ? 2 : 1)
    const { unmount } = renderTv(
      fillCourts(createSession({ format: 'skill-groups', courts: 1, names: NAMES.slice(0, 10).map((name) => ({ name, level: level(name) })) })),
    )
    expect(shownNext()).toEqual(['Eli', 'Hal', 'Gus', 'Ida'])
    expect(shownThen()).toEqual(['Fay', 'Jo'])
    unmount()
    // Hal and Ida are a pair with one place left, so Jo plays before them.
    renderTv(start('fair', 1, 10, { locks: [['Hal', 'Ida']] }))
    expect(shownNext()).toEqual(['Eli', 'Gus', 'Fay', 'Jo'])
    expect(shownThen()).toEqual(['Hal', 'Ida'])
  })

  it('Winners stay: who stands behind the front of the line', () => {
    const s = start('winners-split', 1, 14)
    renderTv(s)
    expect(shownThen()).toEqual(names(s, s.line.slice(4, 8)))
  })
})

// ---------- the whole band, live and not ----------

describe('T10.5 bottom band, live and not live', () => {
  const withBreak = () => {
    const s = start('fair', 1, 11)
    return timeOut(s, ids(s, 'Jo')[0])
  }

  it.each([
    ['live', 'PAGECODE'],
    ['not live', null],
  ])('%s: the next game, who comes after and the break list all show', (_, joinCode) => {
    const { container } = renderTv(withBreak(), { joinCode })
    expect(shownNext()).toEqual(['Eli', 'Gus', 'Fay', 'Hal'])
    expect(shownThen()).toEqual(['Ida', 'Kit'])
    const brk = container.querySelector('.stack-tv-break')
    expect(brk).toHaveTextContent(`${tv.onBreak} Jo`)
    const slot = container.querySelector('.stack-tv-qr')
    if (joinCode) expect(slot).toHaveTextContent(shortJoinLink(joinCode))
    else expect(slot).toBeEmptyDOMElement()
    expect(qrRender).toHaveBeenCalledTimes(joinCode ? 1 : 0)
  })
})

// ---------- the venue ----------

describe('T10.5 the venue’s name and logo', () => {
  const LOGO = 'venue-1/logo.webp'
  const venueEl = (container: HTMLElement) => container.querySelector('.stack-tv-head .stack-tv-venue')

  it('stand in the header beside the title', () => {
    const { container } = renderTv(start('fair', 1, 6, { title: 'Sunday Open Play' }), { venue: { name: 'Claudex Courts', logoPath: LOGO } })
    expect(venueEl(container)).toHaveTextContent('Claudex Courts')
    // The name is beside it, so the logo itself says nothing.
    expect(venueEl(container)!.querySelector('img')).toHaveAttribute('src', venueLogoUrl(LOGO))
    expect(venueEl(container)!.querySelector('img')).toHaveAttribute('alt', '')
    expect(text(screen.getByRole('heading', { level: 1 }))).toBe('Sunday Open Play')
  })

  it('show without a title too, and a venue with no logo shows its name alone', () => {
    const { container } = renderTv(start('fair', 1, 6), { venue: { name: 'Claudex Courts', logoPath: null } })
    expect(venueEl(container)).toHaveTextContent('Claudex Courts')
    expect(venueEl(container)!.querySelector('img')).toBeNull()
  })

  it('aren’t there for a stack no venue handed over; Plotline’s logo always is', () => {
    const { container } = renderTv(start('fair', 1, 6))
    expect(container.querySelector('.stack-tv-venue')).toBeNull()
    expect(container.querySelector('.stack-tv-logo img[src="/logo.svg"]')).not.toBeNull()
  })
})
