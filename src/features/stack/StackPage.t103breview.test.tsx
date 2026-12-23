// T10.3b review: turning a tablet crosses the wide layout's 900 px, and must not lose what's being done on the board.
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { saveStack } from './storage'

const { board } = paddleStack

let wide = true
let listeners = new Set<() => void>()
const turn = (to: boolean) => {
  wide = to
  act(() => [...listeners].forEach((fn) => fn()))
}

beforeEach(() => {
  wide = true
  listeners = new Set()
  vi.stubGlobal('matchMedia', (query: string) => ({
    media: query,
    get matches() {
      return query === '(min-width: 900px)' && wide
    },
    addEventListener: (_: string, fn: () => void) => void listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => void listeners.delete(fn),
  }))
  const items = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  })
  saveStack({ session: fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eve', 'Faye'] })), target: 11, ended: false })
  render(
    <MemoryRouter>
      <StackPage />
    </MemoryRouter>,
  )
})
afterEach(() => vi.unstubAllGlobals())

describe('turning a tablet (T10.3b review)', () => {
  it('keeps names half typed into Add players, there and back', async () => {
    const box = () => screen.getByRole('textbox', { name: board.addLabel, hidden: true })
    await userEvent.type(box(), 'Gab, Ha')
    turn(false)
    expect(box()).toHaveValue('Gab, Ha')
    turn(true)
    expect(box()).toHaveValue('Gab, Ha')
  })

  it('keeps a player’s menu open', async () => {
    await userEvent.click(screen.getByRole('button', { name: board.playerOptions(['Eve']) }))
    turn(false)
    expect(within(screen.getByRole('dialog', { name: 'Eve' })).getByRole('button', { name: board.takeBreak })).toBeInTheDocument()
  })
})
