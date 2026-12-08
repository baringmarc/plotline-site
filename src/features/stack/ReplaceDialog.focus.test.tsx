// T9.5 review findings: after a replacement the name that opened the dialog is gone, so focus goes to the court's
// heading instead of being lost; and a pair going off with a lone solo at the front gets the waiting pair offered.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts } from './engine'
import { StackPage } from './StackPage'
import { saveStack } from './storage'
import type { Session } from './types'

vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board } = paddleStack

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
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function renderWith(session: Session) {
  saveStack({ session, ended: false })
  render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}

const court1 = () => screen.getByRole('region', { name: `${board.court} 1` })

describe('ReplaceDialog after the review (T9.5)', () => {
  it('after a replacement, focus goes to the court heading', async () => {
    const user = userEvent.setup()
    renderWith(fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'] })))
    await user.click(within(court1()).getByRole('button', { name: board.replaceLabel('Ana') }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: board.replaceFront }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(court1()).getByRole('heading', { name: `${board.court} 1` })).toHaveFocus()
  })

  it('a pair going off with a lone solo at the front: the waiting pair is next in line', async () => {
    const user = userEvent.setup()
    const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Gus', 'Hal']
    const locks: [string, string][] = [
      ['Ana', 'Ben'],
      ['Gus', 'Hal'],
    ]
    renderWith(fillCourts(createSession({ format: 'fair', courts: 1, names, locks })))
    await user.click(within(court1()).getByRole('button', { name: board.replaceLabel('Ana & Ben') }))
    const select = within(screen.getByRole('dialog')).getByRole('combobox', { name: board.replaceIn })
    expect(within(select).getAllByRole('option')[0]).toHaveTextContent(board.replaceNext(['Gus', 'Hal']))
  })
})
