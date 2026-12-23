// T10.8: a court that closes takes its card, and the button that opened its menu, off the board. Focus then goes to how
// many courts are open, instead of falling back to the start of the page.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { saveStack } from './storage'

const { board } = paddleStack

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

it('focus goes to the count of open courts when a court’s card goes, and to its menu button while the card stays', async () => {
  const user = userEvent.setup()
  // Nine players on three courts: courts 1 and 2 are busy and court 3 is free.
  const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida']
  saveStack({ session: fillCourts(createSession({ format: 'fair', courts: 3, names })), ended: false })
  render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
  const pick = async (court: number, item: string) => {
    await user.click(screen.getByRole('button', { name: board.courtOptions(court) }))
    await user.click(within(screen.getByRole('dialog', { name: board.courtMenu(court) })).getByRole('button', { name: item }))
  }

  await pick(3, board.closeCourt(3))
  expect(screen.getByText(board.courtsOpen(2))).toHaveFocus()
  await pick(1, board.closeCourt(1))
  expect(screen.getByRole('button', { name: board.courtOptions(1) })).toHaveFocus()
  await pick(1, board.score.none)
  expect(screen.queryByRole('region', { name: `${board.court} 1` })).toBeNull()
  expect(screen.getByText(board.courtsOpen(1))).toHaveFocus()
})
