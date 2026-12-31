// T12.4 The live session carries all a host needs: the players' phones (TASKS.md Milestone 12, T12.4). Acceptance: "the
// player view shows nothing new". My choices there: "a player's phone still shows no levels or pairs".
//
// Each page is opened twice, with the board as it is published now and with the same board without what this task added
// (what production's page publishes), and must be the same page. Plan names: `LiveSnapshot.save`, `.closing`, `.matches`;
// `SnapshotPlayer.level`, `.partner`; `SnapshotGame.replaced`, `.order`, `.wentOnAt`.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { addMatch, closeCourt, createSession, fillCourts, matchCandidates, recordScore, recordWinner, replacePlayer, skipGame } from '../engine'
import type { Level, Session, Team } from '../types'
import type { LiveStackView } from './api'
import { clearMyName, saveMyName } from './myName'
import { PlayerView } from './PlayerView'
import { buildSnapshot, readSnapshot, type LiveSnapshot } from './snapshot'
import type { ViewerState } from './viewer'

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))

const { board, ended, recap, standings, start, viewer } = paddleStack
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

const NOW = Date.parse('2026-12-30T22:30:00+08:00')

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  useLiveViewer.mockReset()
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  clearMyName(CODE)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- boards ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned', 'Oli', 'Pam', 'Quin', 'Ray']
const minutesAgo = (n: number) => NOW - n * 60_000

/**
 * Doubles on two courts, everyone with a level: Ana & Ben and Mo & Ned are locked pairs. Six games over, the first with
 * someone replaced; then a fixed match waits and Court 2 closes after its game.
 */
function busyNight(scoring: 'points' | 'winner' = 'points'): Session {
  let s = fillCourts(
    createSession({
      format: 'fair',
      courts: 2,
      title: 'Tuesday Open Play',
      names: NAMES.map((name, i) => ({ name, level: ((i % 3) + 1) as Level })),
      locks: [['Ana', 'Ben'], ['Mo', 'Ned']],
      scoring,
    }),
    minutesAgo(90),
  )
  s = replacePlayer(s, 'g1', 'p3', undefined, 'front')
  for (let i = 0; i < 6; i++) {
    const g = s.games.filter((x) => x.status === 'playing')[0]
    const over = i === 3 ? skipGame(s, g.id) : scoring === 'winner' ? recordWinner(s, g.id, i % 2 ? 'B' : 'A') : recordScore(s, g.id, i % 2 ? 6 : 11, i % 2 ? 11 : 4)
    s = fillCourts(over, minutesAgo(75 - 12 * i))
  }
  const solos = matchCandidates(s).filter((side) => side.length === 1).map((side) => side[0])
  s = addMatch(s, solos.slice(0, 2) as Team, solos.slice(2, 4) as Team)
  return closeCourt(s, 2)
}

/** Singles on one court, with levels and a fixed match. */
function singlesNight(): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, play: 'singles', title: 'Singles', names: NAMES.slice(0, 7).map((name) => ({ name, level: 2 as const })) }), minutesAgo(40))
  s = fillCourts(recordScore(s, 'g1', 11, 8), minutesAgo(20))
  return addMatch(s, [s.line[1]], [s.line[3]])
}

const published = (s: Session): LiveSnapshot => readSnapshot(JSON.parse(JSON.stringify(buildSnapshot(s))))!
/** The board without what this task added to it: what production's page publishes for the same session. */
function asBefore(now: LiveSnapshot): LiveSnapshot {
  const old = JSON.parse(JSON.stringify(now)) as LiveSnapshot
  for (const k of ['save', 'closing', 'matches'] as const) delete old[k]
  for (const p of old.players) for (const k of ['level', 'partner'] as const) delete p[k]
  for (const g of old.games) for (const k of ['replaced', 'order', 'wentOnAt'] as const) delete g[k]
  return old
}

// ---------- the page ----------

function open(snapshot: LiveSnapshot, over: Partial<LiveStackView> = {}, pickedId?: string) {
  clearMyName(CODE)
  if (pickedId) saveMyName(CODE, pickedId)
  useLiveViewer.mockReturnValue({
    kind: 'ready',
    view: { title: snapshot.title, courts: snapshot.courts, snapshot, version: 5, ended: false, expiresAt: '2026-12-31T14:00:00Z', venue: null, ...over },
    mode: 'live',
    updatedAt: new Date(NOW),
  })
  return render(
    <MemoryRouter initialEntries={[`/paddle-stack/live/${CODE}`]}>
      <Routes>
        <Route path="paddle-stack/live/:code" element={<PlayerView />} />
      </Routes>
    </MemoryRouter>,
  )
}

/** The page as HTML; the ids React makes up differ from one render to the next, so they are numbered from the top. */
function html(): string {
  const ids = new Map<string, string>()
  return document.body.innerHTML.replace(/[_:«]r[_:]?[0-9a-z]+[_:»]/g, (id) => ids.get(id) ?? ids.set(id, `#${ids.size}`).get(id)!)
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const tableText = () => screen.getByRole('table').textContent!

/** Opens the page with each board, does the same on both, and gives what each then is. */
function both(s: Session, over: Partial<LiveStackView>, pickedId: string | undefined, act: () => void = () => {}): [now: string, before: string] {
  const now = published(s)
  const pages = [now, asBefore(now)].map((snapshot) => {
    open(snapshot, over, pickedId)
    act()
    const out = html()
    cleanup()
    return out
  })
  return pages as [string, string]
}

const BOARDS: [string, () => Session][] = [
  ['doubles with pairs, levels, a match, a replaced player and a closing court', () => busyNight()],
  ['the same, Winner only', () => busyNight('winner')],
  ['singles with levels and a match', singlesNight],
]

describe('a player’s phone shows nothing new (T12.4)', () => {
  it('the boards compared do hold what a host needs', () => {
    const doubles = published(busyNight())
    expect(doubles.save).toBe(6)
    expect(doubles.closing).toEqual([2])
    expect(doubles.matches).toHaveLength(1)
    expect(doubles.players.filter((p) => p.partner)).toHaveLength(4)
    expect(doubles.players.every((p) => p.level)).toBe(true)
    expect(doubles.games[0].replaced).toEqual(['p3'])
    expect(doubles.games[0].wentOnAt).toBe(minutesAgo(90))
    expect(published(singlesNight())).toMatchObject({ save: 6, matches: [{ teamA: [expect.any(String)], teamB: [expect.any(String)] }] })
  })

  describe.each(BOARDS)('%s', (_label, make) => {
    it.each<[string, (s: Session) => string | undefined]>([
      ['before a name is picked', () => undefined],
      ['for a player on court', (s) => s.games.find((g) => g.status === 'playing')!.teamA[0]],
      ['for the first in line', (s) => s.line[0]],
      ['for a player in the fixed match', (s) => s.matches![0].teamA[0]],
    ])('the board is the same page as today, %s', (_who, who) => {
      const s = make()
      const [now, before] = both(s, {}, who(s))
      expect(published(s).save).toBe(6)
      expect(now).toContain(board.upNext)
      expect(now).toBe(before)
    })

    it('so are the full standings', () => {
      const s = make()
      expect(published(s).save).toBe(6)
      const read: string[] = []
      const [now, before] = both(s, {}, undefined, () => {
        press(viewer.fullStandings)
        read.push(tableText())
      })
      expect(read[0]).toContain(standings.winRate)
      expect(now).toBe(before)
    })

    it('and the recap once it has ended', () => {
      const s = make()
      expect(published(s).save).toBe(6)
      const [now, before] = both(s, { ended: true }, undefined)
      expect(now).toContain(ended.title)
      expect(now).toContain(recap.find)
      expect(now).toBe(before)
    })
  })

  it('no level, closing mark or fixed match is on the page', () => {
    const s = busyNight()
    expect(published(s).save).toBe(6)
    for (const pickedId of [undefined, 'p1', s.matches![0].teamA[0]]) {
      const page = open(published(s), {}, pickedId)
      for (const { label } of start.levels) expect(page.container).not.toHaveTextContent(label)
      for (const words of [board.courtClosing, board.matchButton, board.matchCancel]) expect(page.container).not.toHaveTextContent(words)
      page.unmount()
    }
  })
})
