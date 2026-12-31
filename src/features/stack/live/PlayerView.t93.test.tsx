// T9.3 Winner-only scoring: the player view (TASKS.md Milestone 9; SPEC §4 "Live stacks"; SPEC §6 rows of 2026-12-07).
// Do: "the points columns are hidden on the board, the TV, the player view and both share cards in a Winner only
// session". Acceptance: "points columns hidden in each view …, v2 rebuilt on the player view with the right winners".
// Plan names: `PlayerView` (useLiveViewer mocked, as in PlayerView.test.tsx) rebuilds the board with
// `sessionFromSnapshot`; its standings have no +/− column (`paddleStack.standings.diff` header) for a Winner only
// board; a Points board keeps it. Since T10.6a they are the T10.3b table: the last games, then W–L in one column.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore, recordWinner, standings } from '../engine'
import type { Session } from '../types'
import type { LiveStackView } from './api'
import { PlayerView } from './PlayerView'
import { buildSnapshot } from './snapshot'
import type { ViewerState } from './viewer'

const st = paddleStack.standings

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay']
const playingOn = (s: Session) => s.games.find((g) => g.status === 'playing')!

/** Winner only, one court: Ben & Dee beat Ana & Cy, then Eli & Ana beat Fay & Ben. */
function winnerPlayed(): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, title: 'Friday Open Play', names: NAMES, scoring: 'winner' }))
  s = fillCourts(recordWinner(s, playingOn(s).id, 'B'))
  s = fillCourts(recordWinner(s, playingOn(s).id, 'A'))
  return s
}

function pointsPlayed(): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, title: 'Friday Open Play', names: NAMES }))
  s = fillCourts(recordScore(s, playingOn(s).id, 5, 11))
  s = fillCourts(recordScore(s, playingOn(s).id, 11, 3))
  return s
}

function viewOf(s: Session, over: Partial<LiveStackView> = {}): LiveStackView {
  return { title: s.title, courts: s.courts, snapshot: buildSnapshot(s), version: 5, ended: false, expiresAt: '2026-12-08T12:00:00Z', venue: null, ...over }
}

function renderView(view: LiveStackView) {
  useLiveViewer.mockReturnValue({ kind: 'ready', view, mode: 'live', updatedAt: new Date('2026-12-07T04:30:00Z') })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack/live/CODE123']}>
      <Routes>
        <Route path="paddle-stack/live/:code" element={<PlayerView />} />
      </Routes>
    </MemoryRouter>,
  )
}

/** T10.6a: the live board's standings are in a sheet; the final ones are in the recap's (T10.6b). */
const openStandings = () => fireEvent.click(screen.getByRole('button', { name: paddleStack.viewer.fullStandings }))
/** A cell's text without the Win % under W–L (T12.2; PlayerView.standings.t122.test.tsx has it). */
function own(cell: Element): string {
  const clone = cell.cloneNode(true) as Element
  clone.querySelectorAll('.st-rate-under').forEach((el) => el.remove())
  return clone.textContent!.trim()
}
const headers = () => within(screen.getByRole('table')).getAllByRole('columnheader').map(own)
/** Each body row's cells as text. */
const bodyRows = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell').map(own))

beforeEach(() => {
  useLiveViewer.mockReset()
})

describe('PlayerView standings for a Winner only board (T9.3)', () => {
  it('the snapshot it shows is a v2 board', () => {
    expect(buildSnapshot(winnerPlayed())).toMatchObject({ v: 2, scoring: 'winner' })
  })

  it('has no +/− column while live: #, Player, Last games, W–L and Win % (T12.2) only', () => {
    renderView(viewOf(winnerPlayed()))
    openStandings()
    expect(headers()).toEqual([st.place, st.player, st.last, st.record, st.winRate])
    expect(screen.queryByRole('columnheader', { name: st.diff })).toBeNull()
  })

  it('shows the right winners: places, last games, wins and losses from the winner of each game', () => {
    const s = winnerPlayed()
    renderView(viewOf(s))
    openStandings()
    // Dee and Eli 1–0 share 1st; Ana and Ben 1–1 share 3rd; Cy and Fay 0–1 share 5th.
    expect(bodyRows()).toEqual([
      ['1', 'Dee', st.recent(['W']), '1–0', '100%'],
      ['1', 'Eli', st.recent(['W']), '1–0', '100%'],
      ['3', 'Ana', st.recent(['L', 'W']), '1–1', '50%'],
      ['3', 'Ben', st.recent(['W', 'L']), '1–1', '50%'],
      ['5', 'Cy', st.recent(['L']), '0–1', '0%'],
      ['5', 'Fay', st.recent(['L']), '0–1', '0%'],
    ])
    expect(bodyRows()).toHaveLength(standings(s).length)
  })

  it('has no +/− column in the final standings either', () => {
    renderView(viewOf(winnerPlayed(), { ended: true }))
    // In the recap's sheet since T10.6b.
    const recap = within(screen.getByRole('region', { name: paddleStack.ended.title }))
    fireEvent.click(recap.getByRole('button', { name: paddleStack.recap.standings }))
    expect(headers()).toEqual([st.place, st.player, st.last, st.record, st.winRate])
  })

  it('a Points board keeps its +/− column', () => {
    renderView(viewOf(pointsPlayed()))
    openStandings()
    expect(headers()).toEqual([st.place, st.player, st.last, st.record, st.winRate, st.diff])
  })
})
