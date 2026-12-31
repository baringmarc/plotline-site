// T12.7 The Full standings popup is wider on a wide screen: a player's phone page (TASKS.md Milestone 12, the user's
// change of 2026-12-31). Acceptance: "the Full standings popup is wider on a wide screen, in the recap and on a player's
// phone page (the same button on both) … Every other popup keeps its width".
//
// Plan names: the sheet `viewer.fullStandings` opens has the class `st-full`, as the recap's has once the session ends.
// How wide the class makes a sheet at each width is in ../../../styles/stack.t127.test.tsx.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import type { Session } from '../types'
import { PlayerView } from './PlayerView'
import { buildSnapshot } from './snapshot'
import type { ViewerState } from './viewer'

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))

const { viewer, standings, recap, ended } = paddleStack

beforeEach(() => {
  useLiveViewer.mockReset()
})

/** Ana beat Ben 11–5. */
const session: Session = {
  title: 'Friday Open Play',
  play: 'singles',
  format: 'fair',
  courts: 1,
  players: ['Ana', 'Ben'].map((name) => ({ id: name, name, status: 'waiting' as const })),
  line: ['Ana', 'Ben'],
  games: [{ id: 'g1', court: 1, teamA: ['Ana'], teamB: ['Ben'], status: 'scored', scoreA: 11, scoreB: 5 }],
}
function open(isEnded: boolean) {
  useLiveViewer.mockReturnValue({
    kind: 'ready',
    view: { title: session.title, courts: 1, snapshot: buildSnapshot(session), version: 5, ended: isEnded, expiresAt: '2027-01-01T12:00:00Z', venue: null },
    mode: 'live',
    updatedAt: new Date('2026-12-31T04:30:00Z'),
  })
  render(
    <MemoryRouter initialEntries={['/paddle-stack/live/CODE127']}>
      <Routes>
        <Route path="paddle-stack/live/:code" element={<PlayerView />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('which of the popups on a player’s phone page is the wide one (T12.7)', () => {
  it('Full standings is, while live', () => {
    open(false)
    fireEvent.click(screen.getByRole('button', { name: viewer.fullStandings }))
    expect(screen.getByRole('dialog', { name: standings.title })).toHaveClass('sb-sheet', 'st-full')
  })

  it('Full standings is, once ended', () => {
    open(true)
    fireEvent.click(within(screen.getByRole('region', { name: ended.title })).getByRole('button', { name: recap.standings }))
    expect(screen.getByRole('dialog', { name: recap.standings })).toHaveClass('sb-sheet', 'st-full')
  })

  it('the one that asks for a name, for a card, isn’t', () => {
    open(false)
    fireEvent.click(screen.getByRole('button', { name: viewer.myCard.button }))
    const sheet = screen.getByRole('dialog', { name: viewer.myCard.pickTitle })
    expect(sheet).toHaveClass('sb-sheet')
    expect(sheet).not.toHaveClass('st-full')
  })
})
