// T10.6a Players' live view: the rest of the page (TASKS.md Milestone 10, T10.6a; SPEC §4 "Player view").
// Do: "Then the courts, their own games today, Full standings and Make my card … The venue's header and Book a court, the
// status, Reconnecting and view-only rules stay."
//
// Plan names: the site's menu and footer are hidden while the board runs and back once ended (`useHideSiteChrome`, as in
// src/routes/siteChrome.t103a.test.tsx); courts with minutes (`board.justStarted`, `board.minutes(n)`) and streaks
// (`tv.streak(n)`); a region `viewer.games.title` with the player's own games (only with a name; `games.empty`,
// `games.record(won, lost)`); a region `board.upNext` with the line and who is on a break; the button
// `viewer.fullStandings` opens a sheet named `standings.title` with the T10.3b table, names without buttons; once ended
// the recap has it, with names that open a card (T10.6b). Make my card is in ShareMyCard.test.tsx, the place card in
// PlayerView.place.t106a.test.tsx.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, RouterProvider, Routes, createMemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { Layout } from '../../../routes/Layout'
import { createSession, fillCourts, recordScore, recordWinner, standings, timeOut } from '../engine'
import type { Session } from '../types'
import type { LiveStackView } from './api'
import { clearMyName, saveMyName } from './myName'
import { PlayerView } from './PlayerView'
import { buildSnapshot, type LiveSnapshot } from './snapshot'
import type { ViewerState } from './viewer'

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))

const { board, tv, standings: st, share } = paddleStack
/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const copy = () => paddleStack.viewer

const CODE = 'AbC_123-x'
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']

class MemoryStorage {
  #items = new Map<string, string>()
  getItem(k: string) {
    return this.#items.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
}

let savedTz: string | undefined
beforeEach(() => {
  useLiveViewer.mockReset()
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  clearMyName(CODE)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  savedTz = process.env.TZ
})
afterEach(() => {
  if (savedTz === undefined) delete process.env.TZ
  else process.env.TZ = savedTz
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

const start = (count: number, more: Partial<Parameters<typeof createSession>[0]> = {}, now?: number) =>
  fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES.slice(0, count), title: 'Tuesday Open Play', ...more }), now)
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const on = (s: Session) => s.games.find((g) => g.status === 'playing')!
const score = (s: Session, a: number, b: number) => fillCourts(recordScore(s, on(s).id, a, b))

const ready = (s: Session, over: Partial<LiveStackView> = {}, mode: 'live' | 'polling' = 'live'): ViewerState => ({
  kind: 'ready',
  view: { title: s.title, courts: s.courts, snapshot: buildSnapshot(s), version: 5, ended: false, expiresAt: '2026-12-24T12:00:00Z', venue: null, ...over },
  mode,
  updatedAt: new Date('2026-12-23T04:30:00Z'),
})
const tree = () => (
  <MemoryRouter initialEntries={[`/paddle-stack/live/${CODE}`]}>
    <Routes>
      <Route path="paddle-stack/live/:code" element={<PlayerView />} />
    </Routes>
  </MemoryRouter>
)
function open(state: ViewerState) {
  useLiveViewer.mockReturnValue(state)
  return render(tree())
}
/** Opens the page with this player's name already picked on this phone. */
function openAs(name: string, s: Session, over: Partial<LiveStackView> = {}) {
  saveMyName(CODE, idOf(s, name))
  return open(ready(s, over))
}

const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
const games = () => screen.queryByRole('region', { name: copy().games.title })
const fullStandings = () => screen.getByRole('button', { name: copy().fullStandings })
function openStandings() {
  fireEvent.click(fullStandings())
  return screen.getByRole('dialog', { name: st.title })
}
const isBefore = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
/** What a screen reader gets from a cell: its text without anything `aria-hidden`. */
function spoken(cell: Element): string {
  const clone = cell.cloneNode(true) as Element
  clone.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove())
  return clone.textContent!.trim()
}
/** A cell without the Win % under W–L (T12.2; PlayerView.standings.t122.test.tsx has it). */
function own(cell: Element): Element {
  const clone = cell.cloneNode(true) as Element
  clone.querySelectorAll('.st-rate-under').forEach((el) => el.remove())
  return clone
}
const headers = (el: HTMLElement) => within(el).getAllByRole('columnheader').map((h) => own(h).textContent!.trim())
const rows = (el: HTMLElement) =>
  within(within(el).getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell').map((c) => spoken(own(c))))

// ---------- the site's menu and footer ----------

describe('the site’s menu and footer (T10.6a)', () => {
  const siteNav = () => screen.queryByRole('navigation', { name: 'Main' })
  const siteFooter = () => screen.queryAllByRole('contentinfo').find((el) => within(el).queryByRole('link', { name: 'Terms' })) ?? null
  function openInSite(state: ViewerState) {
    useLiveViewer.mockReturnValue(state)
    const router = createMemoryRouter([{ element: <Layout />, children: [{ path: '/paddle-stack/live/:code', element: <PlayerView /> }] }], {
      initialEntries: [`/paddle-stack/live/${CODE}`],
    })
    render(<RouterProvider router={router} />)
  }

  it.each(['live', 'polling'] as const)('are hidden while the board runs (%s)', (mode) => {
    openInSite(ready(start(8), {}, mode))
    expect(court(1)).toBeInTheDocument()
    expect(siteNav()).toBeNull()
    expect(siteFooter()).toBeNull()
  })

  it('are back once the stack has ended', () => {
    openInSite(ready(score(start(8), 11, 7), { ended: true }))
    expect(siteNav()).toBeInTheDocument()
    expect(siteFooter()).toBeInTheDocument()
  })

  it('are there when the link is gone', () => {
    openInSite({ kind: 'not_found' })
    expect(siteNav()).toBeInTheDocument()
    expect(siteFooter()).toBeInTheDocument()
  })
})

// ---------- the header ----------

describe('the header (T10.6a)', () => {
  it.each([
    ['live', 'live'],
    ['polling', 'polling'],
  ] as const)('has the title and the status (%s)', (mode, key) => {
    open(ready(start(8), {}, mode))
    expect(screen.getByRole('heading', { level: 1, name: 'Tuesday Open Play' })).toBeInTheDocument()
    expect(screen.getByRole('status', { name: copy().statusLabel })).toHaveTextContent(copy()[key])
  })
})

// ---------- the order ----------

describe('the order of the page (T10.6a)', () => {
  it('where they stand, the courts, their games, then Full standings and Make my card', () => {
    openAs('Ana', score(start(12, { courts: 1 }), 11, 7))
    const parts = [
      screen.getByRole('region', { name: copy().me.label }),
      court(1),
      games()!,
      fullStandings(),
      screen.getByRole('button', { name: copy().myCard.button }),
    ]
    for (let i = 1; i < parts.length; i++) expect(isBefore(parts[i - 1], parts[i]), `part ${i} before part ${i + 1}`).toBe(true)
  })
})

// ---------- the courts ----------

describe('the courts (T10.6a)', () => {
  it('late at night in Manila: the minutes on court run past midnight, and go on with no new board', () => {
    process.env.TZ = 'Asia/Manila'
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T00:04:00+08:00'))
    open(ready(start(8, {}, Date.parse('2026-12-23T23:55:00+08:00'))))
    expect(court(1)).toHaveTextContent(board.minutes(9))
    act(() => {
      vi.advanceTimersByTime(5 * 60_000)
    })
    expect(court(1)).toHaveTextContent(board.minutes(14))
  })

  it('early morning in Manila (the day before in UTC): a game that just went on', () => {
    process.env.TZ = 'Asia/Manila'
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T07:00:20+08:00'))
    open(ready(start(8, {}, Date.parse('2026-12-24T07:00:00+08:00'))))
    expect(court(1)).toHaveTextContent(board.justStarted)
  })

  it('no start time (an older organizer page): the names, and no time at all', () => {
    const snapshot = JSON.parse(JSON.stringify(buildSnapshot(start(8, {}, Date.now())))) as LiveSnapshot
    for (const g of snapshot.games) delete g.startedAt
    open(ready(start(8), { snapshot }))
    for (const name of ['Ana', 'Ben', 'Cy', 'Dee']) expect(court(1)).toHaveTextContent(name)
    expect(court(1)).not.toHaveTextContent(/NaN|undefined|\bmin\b/)
    expect(court(1)).not.toHaveTextContent(board.justStarted)
    // The board with times has them, so leaving them out here is this stack's doing.
    expect(board.minutes(3)).toMatch(/\bmin\b/)
  })

  it('a team that keeps winning has its streak', () => {
    // Two locked pairs, so the same teams play every game.
    let s = start(4, { locks: [['Ana', 'Ben'], ['Cy', 'Dee']] })
    s = score(score(s, 11, 7), 11, 5)
    open(ready(s))
    expect(court(1)).toHaveTextContent(tv.streak(2))
  })

  it('an empty court says who it waits for, in singles and doubles', () => {
    const { unmount } = open(ready(start(5, { courts: 2 })))
    expect(court(2)).toHaveTextContent(board.waiting)
    unmount()
    open(ready(start(3, { courts: 2, play: 'singles' })))
    expect(court(2)).toHaveTextContent(board.waitingSingles)
  })
})

// ---------- their own games ----------

describe('their own games today (T10.6a)', () => {
  it('are there only once a name is picked', () => {
    const s = score(start(8), 11, 7)
    const { unmount } = open(ready(s))
    expect(court(1)).toBeInTheDocument()
    expect(games()).toBeNull()
    unmount()
    openAs('Ana', s)
    expect(games()).toBeInTheDocument()
  })

  it('newest first, with their own points first and their wins and losses', () => {
    // Singles: Ana beats Ben 11–5, then loses to Cy 8–11.
    let s = start(3, { play: 'singles' })
    s = score(s, 11, 5)
    expect([on(s).teamA, on(s).teamB].flat()).toEqual([idOf(s, 'Cy'), idOf(s, 'Ana')])
    s = score(s, 11, 8)
    openAs('Ana', s)
    const text = games()!.textContent!
    expect(games()).toHaveTextContent(copy().games.record(1, 1))
    expect(text.indexOf('Cy')).toBeGreaterThanOrEqual(0)
    expect(text.indexOf('Cy')).toBeLessThan(text.indexOf('Ben'))
    expect(text).toMatch(/\b8\D{1,3}11/)
    expect(text).toMatch(/11\D{1,3}5/)
    expect(text).not.toMatch(/undefined|null|NaN/)
  })

  it('doubles: with and against whom', () => {
    openAs('Dee', score(start(8), 11, 7))
    for (const name of ['Ben', 'Ana', 'Cy']) expect(games()).toHaveTextContent(name)
    expect(games()).not.toHaveTextContent('Eli')
    expect(games()).toHaveTextContent(copy().games.record(0, 1))
  })

  it('a Winner only stack: no score', () => {
    const s = start(8, { scoring: 'winner' })
    openAs('Ana', fillCourts(recordWinner(s, on(s).id, 'A')))
    expect(games()).toHaveTextContent(copy().games.record(1, 0))
    expect(games()).toHaveTextContent('Ben')
    expect(games()).not.toHaveTextContent(/undefined|null|NaN/)
  })

  it('says so when they have none yet', () => {
    openAs('Eli', score(start(8), 11, 7))
    expect(games()).toHaveTextContent(copy().games.empty)
  })
})

// ---------- up next ----------

describe('Up next (T10.6a)', () => {
  it('has the line, front first, then who is on a break', () => {
    const s = start(10)
    open(ready(timeOut(s, idOf(s, 'Fay'))))
    const text = screen.getByRole('region', { name: board.upNext }).textContent!
    const parts = ['Eli', 'Gus', 'Hal', 'Ida', 'Jo', board.onBreak, 'Fay'].map((x) => text.indexOf(x))
    expect(parts).not.toContain(-1)
    expect(parts).toEqual([...parts].sort((a, b) => a - b))
  })

  it('says nobody is waiting, with no break list, when both are empty', () => {
    open(ready(start(4)))
    const upNext = screen.getByRole('region', { name: board.upNext })
    expect(upNext).toHaveTextContent(board.lineEmpty)
    expect(upNext).not.toHaveTextContent(board.onBreak)
  })
})

// ---------- the standings ----------

describe('Full standings (T10.6a)', () => {
  it('are in a sheet, not on the live board', () => {
    open(ready(score(start(8), 11, 7)))
    expect(screen.queryByRole('table')).toBeNull()
    expect(within(openStandings()).getByRole('table')).toBeInTheDocument()
  })

  it('show place, player, last games, W–L, Win % (T12.2) and +/−, with nothing to tap in the table', () => {
    // Singles: Ana beats Ben 11–5, Cy beats Ana 11–8, Ben beats Cy 11–4.
    let s = start(3, { play: 'singles' })
    s = score(score(score(s, 11, 5), 11, 8), 11, 4)
    open(ready(s))
    const sheet = openStandings()
    const table = within(sheet).getByRole('table')
    expect(headers(table)).toEqual([st.place, st.player, st.last, st.record, st.winRate, st.diff])
    expect(rows(sheet)).toEqual([
      ['1', 'Ana', st.recent(['W', 'L']), '1–1', '50%', '+3'],
      ['2', 'Ben', st.recent(['L', 'W']), '1–1', '50%', '+1'],
      ['3', 'Cy', st.recent(['W', 'L']), '1–1', '50%', '−4'],
    ])
    expect(within(table).queryByRole('button')).toBeNull()
    expect(sheet).not.toHaveTextContent(st.tip)
    expect(screen.queryByRole('button', { name: share.button })).toBeNull()
  })

  it('say so when nothing is scored yet', () => {
    open(ready(start(8)))
    const sheet = openStandings()
    expect(sheet).toHaveTextContent(st.empty)
    expect(within(sheet).queryByRole('table')).toBeNull()
  })

  it('follow the board while open, and close back to the button', () => {
    let s = score(start(8), 11, 7)
    const { rerender } = open(ready(s))
    fullStandings().focus()
    // No game yet, so behind the two winners and ahead of the two who lost.
    expect(rows(openStandings()).find((r) => r[1] === 'Eli')).toEqual(['3', 'Eli', '', '0–0', '—', '0'])
    s = score(s, 11, 2)
    useLiveViewer.mockReturnValue(ready(s, { version: 6 }))
    rerender(tree())
    const sheet = screen.getByRole('dialog', { name: st.title })
    expect(rows(sheet)[0]).toEqual(['1', 'Eli', st.recent(['W']), '1–0', '100%', '+9'])
    fireEvent.keyDown(sheet, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(fullStandings()).toHaveFocus()
  })

  it('once ended, are in the recap’s sheet, where a name opens that player’s card (T10.6b)', () => {
    const s = score(start(8), 11, 7)
    open(ready(s, { ended: true }))
    expect(screen.queryByRole('table')).toBeNull()
    const name = paddleStack.recap.standings
    fireEvent.click(within(screen.getByRole('region', { name: paddleStack.ended.title })).getByRole('button', { name }))
    const sheet = screen.getByRole('dialog', { name })
    const table = within(sheet).getByRole('table')
    expect(headers(table)).toEqual([st.place, st.player, st.last, st.record, st.winRate, st.diff])
    expect(rows(sheet).map((r) => r[1])).toEqual(standings(s).map((r) => r.name))
    for (const r of standings(s)) expect(within(table).getByRole('button', { name: share.cardButtonFor(r.name) })).toBeInTheDocument()
  })
})
