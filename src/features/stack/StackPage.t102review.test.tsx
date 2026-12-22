// T10.2 review: an undo leaves nothing behind from the later game: a half-typed score closes, and the `?tv=1` window
// drops its "Next up on Court" banner.
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore } from './engine'
import { StackPage } from './StackPage'
import { STACK_STORAGE_KEY, saveStack } from './storage'

const { board, tv } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal']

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

const page = (url: string) => (
  <MemoryRouter initialEntries={[url]}>
    <StackPage />
  </MemoryRouter>
)
const first = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES }))
const second = () => {
  const s = first()
  return fillCourts(recordScore(s, s.games[0].id, 11, 7))
}

describe('after an undo (T10.2 review)', () => {
  it('a score half typed for the later game is gone, not carried to the earlier one', async () => {
    const user = userEvent.setup()
    saveStack({ session: first(), ended: false })
    render(page('/paddle-stack'))
    const court = () => within(screen.getByRole('region', { name: `${board.court} 1` }))
    const type = async (a: string, b: string) => {
      await user.click(court().getByRole('button', { name: board.enterScore }))
      const boxes = court().getAllByRole('textbox')
      await user.type(boxes[0], a)
      await user.type(boxes[1], b)
    }
    await type('11', '3')
    await user.click(court().getByRole('button', { name: board.saveScore }))
    await type('11', '7')
    await user.click(screen.getByRole('button', { name: board.undo }))
    expect(court().queryAllByRole('textbox')).toEqual([])
    await user.click(court().getByRole('button', { name: board.enterScore }))
    for (const box of court().getAllByRole('textbox')) expect(box).toHaveValue('')
  })

  it('the TV window drops its banner when the organizer undoes the game it announced', () => {
    saveStack({ session: first(), ended: false })
    render(page('/paddle-stack?tv=1'))
    const change = (session: ReturnType<typeof first>) =>
      act(() => {
        saveStack({ session, ended: false })
        window.dispatchEvent(new StorageEvent('storage', { key: STACK_STORAGE_KEY }))
      })
    change(second())
    expect(screen.getByText(`${tv.nowOn} 1`)).toBeInTheDocument()
    change(first())
    expect(screen.queryByText(`${tv.nowOn} 1`)).toBeNull()
  })
})
