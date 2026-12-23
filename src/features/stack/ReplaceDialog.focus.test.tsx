// T9.5 review findings: after a replacement focus stays on the court's card instead of being lost; and a pair going off
// with a lone solo at the front gets the waiting pair offered.
// Since T10.3a the dialog opens from the court's menu (`board.courtOptions(n)` → `board.replaceOpen` → the side).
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
async function openReplace(user: ReturnType<typeof userEvent.setup>, side: string) {
  await user.click(within(court1()).getByRole('button', { name: board.courtOptions(1) }))
  const menu = () => within(screen.getByRole('dialog', { name: board.courtMenu(1) }))
  await user.click(menu().getByRole('button', { name: board.replaceOpen }))
  await user.click(menu().getByRole('button', { name: side }))
}

describe('ReplaceDialog after the review (T9.5)', () => {
  it('after a replacement, focus is on the court card, not lost', async () => {
    const user = userEvent.setup()
    renderWith(fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'] })))
    await openReplace(user, 'Ana')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: board.replaceFront }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(court1()).toContainElement(document.activeElement as HTMLElement)
  })

  it('a pair going off with a lone solo at the front: the waiting pair is next in line', async () => {
    const user = userEvent.setup()
    const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Gus', 'Hal']
    const locks: [string, string][] = [
      ['Ana', 'Ben'],
      ['Gus', 'Hal'],
    ]
    renderWith(fillCourts(createSession({ format: 'fair', courts: 1, names, locks })))
    await openReplace(user, 'Ana & Ben')
    const select = within(screen.getByRole('dialog')).getByRole('combobox', { name: board.replaceIn })
    expect(within(select).getAllByRole('option')[0]).toHaveTextContent(board.replaceNext(['Gus', 'Hal']))
  })
})
