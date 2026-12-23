// T10.6b: a card open when the stack ends has no button to go back to, so closing it puts focus on the page's title.
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/paddleStack'
import { createSession, fillCourts, recordScore } from '../engine'
import type { Session } from '../types'
import { PlayerView } from './PlayerView'
import { ShareMyCard } from './ShareMyCard'
import { buildSnapshot } from './snapshot'

vi.mock('../shareCards/ShareCardDialog', () => ({
  ShareCardDialog: ({ onClose }: { onClose: () => void }) => (
    <div role="dialog" aria-label="card">
      <button type="button" onClick={onClose}>
        Close card
      </button>
    </div>
  ),
}))

function Page({ session, ended }: { session: Session; ended: boolean }) {
  const title = useRef<HTMLHeadingElement>(null)
  return (
    <>
      <h1 ref={title} tabIndex={-1}>
        Sunday
      </h1>
      <ShareMyCard session={session} me="p1" ended={ended} endedFocus={title} />
    </>
  )
}

const played = () => {
  const s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee'] }))
  return recordScore(s, s.games[0].id, 11, 4)
}

/** The live page for this stack, as `useLiveViewer` gives it. */
const viewer = vi.hoisted(() => vi.fn())
vi.mock('./useLiveViewer', () => ({ useLiveViewer: viewer }))
const live = (session: Session, ended: boolean) => ({
  kind: 'ready',
  mode: 'live',
  updatedAt: new Date('2026-12-23T10:00:00Z'),
  view: { title: 'Sunday', courts: 1, version: ended ? 2 : 1, ended, expiresAt: '2026-12-24T10:00:00Z', venue: null, snapshot: buildSnapshot(session) },
})

describe('Make my card when the stack ends (T10.6b)', () => {
  it('keeps the open card without the button, and closing it moves focus to the title', async () => {
    const user = userEvent.setup()
    const session = played()
    const { rerender } = render(<Page session={session} ended={false} />)
    await user.click(screen.getByRole('button', { name: paddleStack.viewer.myCard.button }))
    act(() => rerender(<Page session={session} ended />))
    expect(screen.getByRole('dialog', { name: 'card' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: paddleStack.viewer.myCard.button })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Close card' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Sunday' })).toHaveFocus()
  })

  it.each([paddleStack.viewer.myCard.button, paddleStack.viewer.fullStandings])('a sheet open from %s goes, and focus moves to the title', async (button) => {
    const user = userEvent.setup()
    const session = played()
    const page = () => (
      <MemoryRouter>
        <PlayerView />
      </MemoryRouter>
    )
    viewer.mockReturnValue(live(session, false))
    const { rerender } = render(page())
    await user.click(screen.getByRole('button', { name: button }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    viewer.mockReturnValue(live(session, true))
    act(() => rerender(page()))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Sunday' })).toHaveFocus()
  })
})
