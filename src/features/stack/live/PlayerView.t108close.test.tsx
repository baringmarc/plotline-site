// T10.8 Close any court: the players' link (TASKS.md Milestone 10, T10.8, Acceptance (user, 2026-12-24)): "the others keep
// their numbers, games and colours; … the … player link, recap … after Court 1 closes; … live boards from before still
// load". Plan: the player link draws a court for each of `openCourts`; the closing marks aren't in the snapshot; the
// recap's court count is how many are open. The page gets each board through the snapshot, as from the database.
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { addCourt, closeCourt, createSession, fillCourts, recordScore } from '../engine'
import type { Session } from '../types'
import type { LiveStackView } from './api'
import { clearMyName, saveMyName } from './myName'
import { PlayerView } from './PlayerView'
import { buildSnapshot, readSnapshot } from './snapshot'
import type { ViewerState } from './viewer'

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))

const { board, ended, viewer } = paddleStack
const CODE = 'AbC_123-x'
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned']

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
  vi.restoreAllMocks()
})

// ---------- helpers ----------

/** Fair rotation, three busy courts: Ana to Dee on 1, Eli to Hal on 2, Ida to Lu on 3; Mo and Ned wait. */
const three = () => fillCourts(createSession({ format: 'fair', courts: 3, names: NAMES, title: 'Tuesday Open Play' }))
const playingOn = (s: Session, court: number) => s.games.find((g) => g.court === court && g.status === 'playing')!
const score = (s: Session, court: number) => fillCourts(recordScore(s, playingOn(s, court).id, 11, 5))
/** Court 1 closed after its game: Mo, Ned, Ana, Ben, Cy and Dee wait. */
const closedOne = () => score(closeCourt(three(), 1), 1)

const ready = (s: Session, over: Partial<LiveStackView> = {}): ViewerState => ({
  kind: 'ready',
  view: {
    title: s.title,
    courts: 3,
    snapshot: readSnapshot(JSON.parse(JSON.stringify(buildSnapshot(s)))),
    version: 5,
    ended: false,
    expiresAt: '2026-12-26T12:00:00Z',
    venue: null,
    ...over,
  },
  mode: 'live',
  updatedAt: new Date('2026-12-24T12:30:00Z'),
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
  const view = render(tree())
  /** The next board arrives. */
  const update = (next: ViewerState) => {
    useLiveViewer.mockReturnValue(next)
    view.rerender(tree())
  }
  return { ...view, update }
}
const pickName = (s: Session, name: string) => saveMyName(CODE, s.players.find((p) => p.name === name)!.id)

const court = (n: number) => screen.getByRole('region', { name: `${board.court} ${n}` })
const shown = () =>
  screen
    .queryAllByRole('region', { name: new RegExp(`^${board.court} \\d+$`) })
    .map((r) => within(r).getAllByRole('heading')[0].textContent?.trim())
const courtsNamed = (...numbers: number[]) => numbers.map((n) => `${board.court} ${n}`)

// ---------- the courts ----------

describe('the players’ link when a court closes (T10.8)', () => {
  it('Court 1 goes from the page once its game is over; Courts 2 and 3 keep their numbers, games and colours', () => {
    const before = closeCourt(three(), 1)
    const { update } = open(ready(before))
    expect(shown()).toEqual(courtsNamed(1, 2, 3))
    update(ready(score(before, 1)))
    expect(shown()).toEqual(courtsNamed(2, 3))
    for (const name of ['Eli', 'Fay', 'Gus', 'Hal']) expect(court(2)).toHaveTextContent(name)
    for (const name of ['Ida', 'Jo', 'Kit', 'Lu']) expect(court(3)).toHaveTextContent(name)
    for (const n of [2, 3]) expect(court(n)).toHaveClass(`tone-${n}`)
  })

  it('comes back when the organizer opens it again', () => {
    const s = closedOne()
    const { update } = open(ready(s))
    expect(shown()).toEqual(courtsNamed(2, 3))
    update(ready(fillCourts(addCourt(s))))
    expect(shown()).toEqual(courtsNamed(1, 2, 3))
    for (const name of ['Mo', 'Ned', 'Ana', 'Ben']) expect(court(1)).toHaveTextContent(name)
  })

  it('a middle court closed: Courts 1 and 3', () => {
    open(ready(score(closeCourt(three(), 2), 2)))
    expect(shown()).toEqual(courtsNamed(1, 3))
  })

  it('courts that are closing show as usual, with nothing about closing', () => {
    open(ready(closeCourt(closeCourt(three(), 1), 3)))
    expect(shown()).toEqual(courtsNamed(1, 2, 3))
    for (const words of [board.courtClosing, board.closeCourtHint, board.keepCourt]) expect(screen.queryByText(words)).toBeNull()
  })

  it('a board from before, with no closed courts in it, shows them all', () => {
    const { closed, ...old } = buildSnapshot(closedOne())
    expect(closed).toEqual([1])
    open(ready(closedOne(), { snapshot: old }))
    expect(shown()).toEqual(courtsNamed(1, 2, 3))
    expect(court(1)).toHaveTextContent(board.waiting)
  })
})

// ---------- the player ----------

describe('a player on the link after Court 1 closes (T10.8)', () => {
  const me = () => screen.getByRole('region', { name: viewer.me.label })

  it('on court: the number painted on it, Court 2', () => {
    const s = closedOne()
    pickName(s, 'Eli')
    open(ready(s))
    expect(me()).toHaveTextContent(viewer.me.onCourt(2))
  })

  it('off the closed court: back in line, with the game they played there', () => {
    const s = closedOne()
    pickName(s, 'Ana')
    open(ready(s))
    expect(me()).toHaveTextContent(viewer.me.inLine(3))
    expect(me()).toHaveTextContent(viewer.me.ahead(0))
    expect(screen.getByRole('region', { name: viewer.games.title })).toHaveTextContent(viewer.games.record(1, 0))
  })
})

// ---------- the recap ----------

describe('the recap on the link (T10.8)', () => {
  it('counts the courts still open: 2, not 3', () => {
    open(ready(closedOne(), { ended: true }))
    const recap = screen.getByRole('region', { name: ended.title })
    expect(recap).toHaveTextContent('1 game, 2 courts')
    expect(recap).not.toHaveTextContent('3 courts')
  })
})
