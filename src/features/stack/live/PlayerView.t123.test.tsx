// T12.3 More about each player: a player's phone (TASKS.md Milestone 12, the user's calls, 2026-12-30; SPEC §4 "Player
// view"). Do: "a player's own page gets Average points, Best partner and Best win streak. The page is the one behind their
// name in the recap (Find your name) and "Your games today" on their own phone. Not in the standings table". Acceptance:
// "the same numbers in the recap and on the phone for the same games; on the phone they move with the board".
//
// Plan names: `MyStats` (a `dl`) in the region `viewer.games.title`; copy `myStats`. The phone works from the snapshot,
// the organizer's recap from the session itself. How each stat reads and is left out is in MyStats.t123.test.tsx, what
// it's worked out from in ../recapData.t123.test.ts.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { Recap } from '../Recap'
import type { Game, Session, Team } from '../types'
import type { LiveStackView } from './api'
import { clearMyName, saveMyName } from './myName'
import { PlayerView } from './PlayerView'
import { buildSnapshot } from './snapshot'
import type { ViewerState } from './viewer'

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const copy = () => paddleStack.myStats
const labels = () => [copy().average, copy().partner, copy().streak]
const { board, recap, standings, viewer } = paddleStack
const CODE = 'AbC_123-x'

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

beforeEach(() => {
  useLiveViewer.mockReset()
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  clearMyName(CODE)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

// ---------- helpers ----------

type Result = [number, number] | 'A' | 'B' | 'skipped' | 'cancelled' | 'playing'
/** `replaced`: who left the game mid-play; the teams are the ones that finished it. */
type Row = [teamA: string[], teamB: string[], result: Result, replaced?: string[]]

/** A running session with exactly these games; a player's id is their name. */
function sessionOf(names: string[], rows: Row[], over: Partial<Session> & { removed?: string[]; onBreak?: string[] } = {}): Session {
  const { removed = [], onBreak = [], ...more } = over
  const playing = rows.filter((r) => r[2] === 'playing').flatMap(([a, b]) => [...a, ...b])
  const players = names.map((name) => ({
    id: name,
    name,
    status: removed.includes(name) ? ('removed' as const) : onBreak.includes(name) ? ('out' as const) : playing.includes(name) ? ('playing' as const) : ('waiting' as const),
  }))
  const games = rows.map(([a, b, result, replaced], i): Game => {
    const game = { id: `g${i + 1}`, court: 1, teamA: a as Team, teamB: b as Team, ...(replaced ? { replaced } : {}) }
    if (result === 'A' || result === 'B') return { ...game, status: 'scored', winner: result }
    if (typeof result === 'string') return { ...game, status: result }
    return { ...game, status: 'scored', scoreA: result[0], scoreB: result[1] }
  })
  return {
    title: 'Friday Open Play',
    play: rows.some(([a]) => a.length === 2) ? 'doubles' : 'singles',
    format: 'fair',
    courts: 1,
    players,
    line: players.filter((p) => p.status === 'waiting').map((p) => p.id),
    games,
    ...more,
  }
}

const ready = (s: Session, over: Partial<LiveStackView> = {}): ViewerState => ({
  kind: 'ready',
  view: { title: s.title, courts: s.courts, snapshot: buildSnapshot(s), version: 5, ended: false, expiresAt: '2026-12-31T12:00:00Z', venue: null, ...over },
  mode: 'live',
  updatedAt: new Date('2026-12-30T04:30:00Z'),
})
const tree = () => (
  <MemoryRouter initialEntries={[`/paddle-stack/live/${CODE}`]}>
    <Routes>
      <Route path="paddle-stack/live/:code" element={<PlayerView />} />
    </Routes>
  </MemoryRouter>
)
/** Opens the live link; with a name, it's the one already picked on this phone. */
function open(s: Session, name?: string, over: Partial<LiveStackView> = {}) {
  if (name) saveMyName(CODE, name)
  useLiveViewer.mockReturnValue(ready(s, over))
  const page = render(tree())
  let version = 5
  return {
    ...page,
    /** The organizer's next board. */
    move(next: Session) {
      useLiveViewer.mockReturnValue(ready(next, { version: ++version }))
      page.rerender(tree())
    },
  }
}
const myGames = () => screen.getByRole('region', { name: viewer.games.title })

const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ').trim()
type Line = [label: string, value: string]
/** The stats in this part of the page, as they read. */
function statsIn(el: HTMLElement): Line[] {
  const values = [...el.querySelectorAll('dd')].map(text)
  const terms = [...el.querySelectorAll('dt')].map(text)
  expect(values).toHaveLength(terms.length)
  return terms.map((t, i): Line => [t, values[i]])
}
/** What the recap on this page says of a player, behind Find your name. */
function inRecap(name: string): Line[] {
  const box = screen.getByRole('searchbox', { name: recap.find })
  fireEvent.change(box, { target: { value: name } })
  fireEvent.submit(box.closest('form')!)
  return statsIn(screen.getByRole('dialog', { name }))
}

// ---------- their own games ----------

describe('Your games today: their stats (T12.3)', () => {
  /** Ana & Ben win 11–7, lose 8–11, then win 11–6 and 11–5, against Cy & Dee. */
  const rows: Row[] = ([[11, 7], [8, 11], [11, 6], [11, 5]] as Result[]).map((r) => [['Ana', 'Ben'], ['Cy', 'Dee'], r])
  const five = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli']

  it('has average points, best partner and best win streak, beside their games', () => {
    // 41 and 29 points over 4 games: 10.25 and 7.25, halves up.
    open(sessionOf(five, rows), 'Ana')
    expect(statsIn(myGames())).toEqual([
      [copy().average, copy().averageOf(10.3, 7.3)],
      [copy().partner, copy().together('Ben', 3, 1)],
      [copy().streak, recap.inARow(2)],
    ])
    expect(within(myGames()).getAllByRole('listitem')).toHaveLength(4)
  })

  it('they are the picked player’s', () => {
    // Cy & Dee won one of four: an average, and nothing else to say.
    open(sessionOf(five, rows), 'Cy')
    expect(statsIn(myGames())).toEqual([[copy().average, copy().averageOf(7.3, 10.3)]])
  })

  it('aren’t anywhere before a name is picked', () => {
    const { container } = open(sessionOf(five, rows))
    expect(screen.getByRole('region', { name: `${board.court} 1` })).toBeInTheDocument()
    for (const label of labels()) expect(container).not.toHaveTextContent(label)
  })

  it('aren’t in the full standings', () => {
    open(sessionOf(five, rows), 'Ana')
    expect(statsIn(myGames())).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: viewer.fullStandings }))
    const sheet = screen.getByRole('dialog', { name: standings.title })
    expect(within(sheet).getByRole('table')).toBeInTheDocument()
    for (const label of labels()) expect(sheet).not.toHaveTextContent(label)
  })

  it('Winner only: the partner and the streak, no average', () => {
    const won: Row[] = [[['Ana', 'Ben'], ['Cy', 'Dee'], 'A'], [['Cy', 'Dee'], ['Ana', 'Ben'], 'B']]
    open(sessionOf(five, won, { scoring: 'winner' }), 'Ana')
    expect(statsIn(myGames())).toEqual([
      [copy().partner, copy().together('Ben', 2, 0)],
      [copy().streak, recap.inARow(2)],
    ])
  })
})

describe('their stats move with the board (T12.3)', () => {
  it('from none, a score at a time, and back when one is undone', () => {
    const names = ['Ana', 'Ben', 'Cy', 'Dee']
    const game = (result: Result): Row => [['Ana', 'Ben'], ['Cy', 'Dee'], result]
    const page = open(sessionOf(names, [game('playing')]), 'Ana')
    expect(myGames()).toHaveTextContent(viewer.games.empty)
    expect(myGames().querySelector('dl')).toBeNull()
    for (const label of labels()) expect(myGames()).not.toHaveTextContent(label)

    const one: Line[] = [[copy().average, copy().averageOf(11, 7)]]
    page.move(sessionOf(names, [game([11, 7]), game('playing')]))
    expect(statsIn(myGames())).toEqual(one)

    page.move(sessionOf(names, [game([11, 7]), game([11, 8]), game('playing')]))
    expect(statsIn(myGames())).toEqual([
      [copy().average, copy().averageOf(11, 7.5)],
      [copy().partner, copy().together('Ben', 2, 0)],
      [copy().streak, recap.inARow(2)],
    ])

    page.move(sessionOf(names, [game([11, 7]), game('playing')]))
    expect(statsIn(myGames())).toEqual(one)
  })
})

// ---------- the same in the recap ----------

describe('the same numbers on the phone and in the recap, for the same games (T12.3)', () => {
  const LONG = 'Maria Consolacion dela Cruz Villanueva'
  const HERE = ['Ana', 'Ben', 'Cy', 'Dee', 'Fay', 'Gus', LONG, 'Ida']
  /** Eli was removed and Gus is on a break; Cy came in for the long name in the ninth game; Ida hasn't played. */
  const night = () =>
    sessionOf(
      [...HERE, 'Eli'],
      [
        [['Ana', 'Ben'], ['Cy', 'Dee'], [11, 7]],
        [['Ana', 'Ben'], ['Eli', 'Fay'], [8, 11]],
        [['Gus', LONG], ['Ana', 'Ben'], [5, 11]],
        [['Ana', 'Cy'], ['Ben', 'Dee'], 'skipped'],
        [['Ana', 'Eli'], ['Cy', 'Dee'], [11, 4]],
        [['Ana', 'Eli'], ['Gus', LONG], [11, 9]],
        [['Ana', 'Eli'], ['Ben', 'Fay'], [12, 10]],
        [['Ana', 'Fay'], ['Cy', 'Eli'], 'cancelled'],
        [['Ana', 'Cy'], ['Ben', 'Dee'], [11, 6], [LONG]],
        [['Ana', 'Fay'], ['Cy', 'Dee'], 'playing'],
      ],
      { removed: ['Eli'], onBreak: ['Gus'] },
    )
  const phone = (name: string) => {
    const page = open(night(), name)
    const lines = statsIn(myGames())
    page.unmount()
    return lines
  }

  it('on the phone: Eli, the best partner, was removed, so Ben is; and a cancelled game breaks no streak', () => {
    // Ana: 75 and 52 points over 7 games; won 1, lost 1, then won 5.
    expect(phone('Ana')).toEqual([
      [copy().average, copy().averageOf(10.7, 7.4)],
      [copy().partner, copy().together('Ben', 2, 1)],
      [copy().streak, recap.inARow(5)],
    ])
    // The one replaced in the ninth game: 5–11 and 9–11 only.
    expect(phone(LONG)).toEqual([[copy().average, copy().averageOf(7, 11)]])
    expect(phone('Ida')).toEqual([])
  })

  it.each(HERE)('%s: the organizer’s recap and the link’s, once ended, say what the phone said', (name) => {
    const live = phone(name)
    const organizer = render(<Recap session={night()} date={new Date(2026, 11, 30, 21, 15)} />)
    expect(inRecap(name)).toEqual(live)
    organizer.unmount()
    open(night(), undefined, { ended: true })
    expect(inRecap(name)).toEqual(live)
    // Without this, a phone and a recap that both say nothing would agree.
    expect(live.map(([label]) => label).includes(copy().average)).toBe(name !== 'Ida')
  })
})
