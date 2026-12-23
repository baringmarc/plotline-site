// T10.8 (found on the LAN build): a court that refills shows "Just started" at once on the player's page, not at the
// clock's next 15-second tick.
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore } from '../engine'
import type { Session } from '../types'
import { PlayerView } from './PlayerView'
import { buildSnapshot } from './snapshot'
import type { ViewerState } from './viewer'

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))

const { board } = paddleStack
const T0 = Date.parse('2026-12-23T10:00:00Z')
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T0)
})
afterEach(() => {
  vi.useRealTimers()
})

const ready = (s: Session): ViewerState => ({
  kind: 'ready',
  view: { title: s.title, courts: s.courts, snapshot: buildSnapshot(s), version: 1, ended: false, expiresAt: '2026-12-24T12:00:00Z', venue: null },
  mode: 'live',
  updatedAt: new Date(),
})
const tree = () => (
  <MemoryRouter initialEntries={['/paddle-stack/live/AbC_123-x']}>
    <Routes>
      <Route path="paddle-stack/live/:code" element={<PlayerView />} />
    </Routes>
  </MemoryRouter>
)

it('shows the time of a game that went on since the last tick', () => {
  const first = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'] }), T0 - 10 * 60_000)
  useLiveViewer.mockReturnValue(ready(first))
  const { rerender } = render(tree())
  const court = () => screen.getByRole('region', { name: `${board.court} 1` })
  expect(court()).toHaveTextContent(board.minutes(10))

  act(() => void vi.advanceTimersByTime(5_000))
  const playing = first.games.find((g) => g.status === 'playing')!
  useLiveViewer.mockReturnValue(ready(fillCourts(recordScore(first, playing.id, 11, 7), Date.now())))
  rerender(tree())
  act(() => void vi.advanceTimersByTime(1))
  expect(court()).toHaveTextContent(board.justStarted)
})
