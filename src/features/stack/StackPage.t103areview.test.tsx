// T10.3a review: TV mode ends the message after a result, so an old score and its Undo don't come back on leaving it.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { saveStack } from './storage'

const { board, session, tv } = paddleStack

beforeEach(() => {
  const items = new Map<string, string>()
  const storage = {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  }
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
})
afterEach(() => vi.unstubAllGlobals())

it('TV mode ends the message: it isn’t there on the way back', async () => {
  const user = userEvent.setup()
  saveStack({ session: fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay'] })), ended: false })
  render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
  await user.click(screen.getByRole('button', { name: board.sideWon('Ana & Cy', 1) }))
  await user.click(screen.getByRole('button', { name: board.score.points(7) }))
  const message = board.score.won('Ana & Cy', 11, 7)
  expect(screen.getByText(message)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: session.menu }))
  await user.click(within(screen.getByRole('dialog', { name: session.menu })).getByRole('button', { name: tv.open }))
  await user.click(screen.getByRole('button', { name: tv.exit }))
  expect(screen.getByRole('region', { name: `${board.court} 1` })).toBeInTheDocument()
  expect(screen.queryByText(message)).toBeNull()
})
