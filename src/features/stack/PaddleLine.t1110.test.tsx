// T11.10 Paddle Stack becomes PaddleLine (TASKS.md Milestone 11): the name where a visitor meets it on the pages: the
// heading before, during and after a session with no title of its own, the guide, the TV board and the player view.
// The copy itself, the link previews and what stays as it was: src/config/paddleLine.t1110.test.ts. The words are written
// out here on purpose: the config is what changes.
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore, serialize } from './engine'
import { PlayerView } from './live/PlayerView'
import type { ViewerState } from './live/viewer'
import { StackPage } from './StackPage'

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./live/useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))
vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

// Node 25's own `localStorage` global has no methods in this test environment, so use an in-memory one.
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
  useLiveViewer.mockReset()
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

/** A session saved on this device before the rename, under the key it had then. */
function saveSession(title: string, ended: boolean) {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'], title }))
  s = fillCourts(recordScore(s, s.games[0].id, 11, 7))
  localStorage.setItem('plotline.paddle-stack', JSON.stringify({ ended, session: serialize(s) }))
}

const openPage = (path = '/paddle-stack') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <StackPage />
    </MemoryRouter>,
  )
const headings = () => screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)

describe('the page is headed PaddleLine (T11.10)', () => {
  it('on the start page, with the guide under it', () => {
    openPage()
    expect(headings()).toEqual(['PaddleLine'])
    expect(screen.getByRole('heading', { level: 2, name: 'How to run open play with PaddleLine' })).toBeInTheDocument()
  })

  it('while a session with no title runs, and that session was saved before the rename', () => {
    saveSession('', false)
    openPage()
    expect(screen.getByRole('region', { name: `${paddleStack.board.court} 1` })).toBeInTheDocument()
    expect(headings()).toEqual(['PaddleLine'])
  })

  it('once a session with no title has ended', () => {
    saveSession('', true)
    openPage()
    expect(screen.getByRole('region', { name: paddleStack.ended.title })).toBeInTheDocument()
    expect(headings()).toEqual(['PaddleLine'])
  })

  it.each([
    ['runs', false],
    ['has ended', true],
  ])('but by its own title when a session that %s has one', (_, ended) => {
    saveSession('Sunday Open Play', ended)
    openPage()
    expect(headings()).toEqual(['Sunday Open Play'])
  })
})

describe('the TV board’s footer (T11.10)', () => {
  it('reads "PaddleLine by Plotline · free at plotline.fit/paddle-stack"', () => {
    saveSession('', false)
    openPage('/paddle-stack?tv=1')
    expect(screen.getByRole('region', { name: `${paddleStack.tv.court} 1` })).toBeInTheDocument()
    expect(screen.getByText('PaddleLine by Plotline · free at plotline.fit/paddle-stack')).toBeInTheDocument()
  })
})

describe('the player view (T11.10)', () => {
  it('an old or ended link still says "This stack has ended", and offers PaddleLine at the same address', () => {
    useLiveViewer.mockReturnValue({ kind: 'not_found' })
    render(
      <MemoryRouter initialEntries={['/paddle-stack/live/k7m2q9']}>
        <Routes>
          <Route path="paddle-stack/live/:code" element={<PlayerView />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(headings()).toEqual(['Live stack'])
    expect(screen.getByText(/^This stack has ended\./)).toBeInTheDocument()
    const offer = within(screen.getByRole('complementary'))
    expect(offer.getByText('Run your own open play with PaddleLine, free.')).toBeInTheDocument()
    expect(offer.getByRole('link', { name: 'Open PaddleLine' })).toHaveAttribute('href', '/paddle-stack')
  })
})
