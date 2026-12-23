// T10.5 TV board, the page's part (TASKS.md Milestone 10; SPEC §3 `/paddle-stack` row). Acceptance: "the `?tv=1` window
// following a change"; the minutes on court and the venue's name and logo show on the TV.
// Plan: "`now` (epoch ms) for the minutes, `venue` (`LiveVenue`) for a stack a venue handed over, both passed by
// `StackPage` for TV mode and the `?tv=1` window". The venue comes from the live key saved on this device, which the
// `?tv=1` window follows through `storage` events, like its join QR (T6.6).
// The board itself is in TvBoard.t105.test.tsx; the banner, voice and full screen in StackPage.tv.test.tsx.
// The live API is mocked (never the network).
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { supabase } from '../../lib/supabase'
import { createSession, fillCourts, recordScore } from './engine'
import { venueLogoUrl } from './live/handoff'
import { clearLiveKey, LIVE_KEY_STORAGE_KEY, saveLiveKey } from './live/liveKey'
import { StackPage } from './StackPage'
import { loadStack, saveStack, STACK_STORAGE_KEY } from './storage'

vi.mock('./live/api', async () => {
  const actual = await vi.importActual<typeof import('./live/api')>('./live/api')
  return { ...actual, goLive: vi.fn(), publishLiveStack: vi.fn(), getLiveStack: vi.fn(), subscribeLiveStack: vi.fn(() => () => {}) }
})
vi.mock('qr-creator', () => ({ default: { render: vi.fn() } }))
vi.mock('../../components/Turnstile', () => ({ Turnstile: () => null }))
vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board, session: menu, tv } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu', 'Mo', 'Ned']
const MIN = 60_000
const LOGO = 'venue-1/logo.webp'
const VENUE = { name: 'Claudex Courts', logoPath: LOGO }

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
  vi.spyOn(supabase, 'channel')
  vi.useFakeTimers()
  // Past midnight is five minutes away in Manila.
  vi.setSystemTime(Date.parse('2026-12-23T23:55:00+08:00'))
})
afterEach(() => {
  expect(supabase.channel).not.toHaveBeenCalled()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ---------- helpers ----------

/** Fair rotation: Ana & Cy against Ben & Dee on court 1, Eli & Gus against Fay & Hal on court 2. */
function saveSession(courts: number, count: number, startedAt = Date.now()) {
  saveStack({ session: fillCourts(createSession({ format: 'fair', courts, names: NAMES.slice(0, count) }), startedAt), ended: false })
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <StackPage />
    </MemoryRouter>,
  )
}

/** The TV board, in TV mode on the organizer's page or in the `?tv=1` window. */
const SCREENS: [string, () => HTMLElement][] = [
  [
    'TV mode',
    () => {
      const { container } = renderAt('/paddle-stack')
      fireEvent.click(screen.getByRole('button', { name: menu.menu }))
      fireEvent.click(within(screen.getByRole('dialog', { name: menu.menu })).getByRole('button', { name: tv.open }))
      return container
    },
  ],
  ['the ?tv=1 window', () => renderAt('/paddle-stack?tv=1').container],
]

const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const court = (n: number) => screen.getByRole('region', { name: `${tv.court} ${n}` })
const time = (n: number) => text(court(n).querySelector('.stack-tv-time'))
const drawn = (n: number) => [...court(n).querySelectorAll('.stack-tv-name')].map(text)
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

function fireStorage(key: string) {
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) }))
  })
}

/** The organizer's window scores court `n` and refills it. */
function otherWindowScores(n: number) {
  const cur = loadStack()!
  const g = cur.session.games.find((x) => x.status === 'playing' && x.court === n)!
  saveStack({ ...cur, session: fillCourts(recordScore(cur.session, g.id, 11, 5), Date.now()) })
  fireStorage(STACK_STORAGE_KEY)
}

// ---------- the minutes ----------

describe('T10.5 the minutes on the TV', () => {
  it.each(SCREENS)('%s: "Just started", then the minutes, with nobody touching it', (_, open) => {
    saveSession(1, 6)
    open()
    expect(time(1)).toBe(board.justStarted)
    // As on the board (T10.3a), the time moves on at least every 30 s, so 90 s in it has passed the first minute.
    wait(1.5 * MIN)
    expect(time(1)).toBe(board.minutes(1))
    wait(8 * MIN)
    expect(time(1)).toBe(board.minutes(9))
  })
})

// ---------- following the other window ----------

describe('T10.5 the ?tv=1 window follows a change', () => {
  it('a score in the organizer’s window: the next four go on, the band moves on, and only that court’s time starts again', () => {
    saveSession(2, 14, Date.now() - 12 * MIN)
    renderAt('/paddle-stack?tv=1')
    const next = () => screen.getByRole('region', { name: tv.upNext })
    expect(drawn(1)).toEqual(['Ana', 'Cy', 'Ben', 'Dee'])
    expect([time(1), time(2)]).toEqual([board.minutes(12), board.minutes(12)])
    expect(within(next()).getByRole('heading', { name: board.nextGame })).toBeInTheDocument()
    expect(next()).toHaveTextContent('Ida')
    expect(screen.getByRole('region', { name: tv.then })).toHaveTextContent('Mo')

    otherWindowScores(1)
    expect(drawn(1)).toEqual(['Ida', 'Kit', 'Jo', 'Lu'])
    expect(drawn(2)).toEqual(['Eli', 'Gus', 'Fay', 'Hal'])
    expect(text(court(1).querySelector('.stack-tv-last'))).toBe(tv.lastGame(11, 5))
    expect([time(1), time(2)]).toEqual([board.justStarted, board.minutes(12)])
    expect(document.body).toHaveTextContent(`${tv.nowOn} 1`)
    // Mo and Ned were after them; now they are at the front, with two of the four who came off.
    expect(next()).not.toHaveTextContent('Ida')
    expect(next()).toHaveTextContent('Mo')
    expect(next()).toHaveTextContent('Ned')
  })
})

// ---------- the venue ----------

describe('T10.5 the venue on the TV', () => {
  const venueEl = (container: HTMLElement) => container.querySelector('.stack-tv .stack-tv-venue')

  it.each(SCREENS)('%s: a stack a venue handed over shows its name and logo', (_, open) => {
    saveSession(1, 6)
    saveLiveKey({ code: 'VENUECODE', secret: 'VENUESECRET', version: 3, venue: VENUE })
    const container = open()
    expect(venueEl(container)).toHaveTextContent('Claudex Courts')
    expect(venueEl(container)!.querySelector('img')).toHaveAttribute('src', venueLogoUrl(LOGO))
  })

  it.each(SCREENS)('%s: a live stack of the organizer’s own shows no venue', (_, open) => {
    saveSession(1, 6)
    saveLiveKey({ code: 'OWNCODE', secret: 'OWNSECRET', version: 3 })
    const container = open()
    expect(container.querySelector('.stack-tv')).not.toBeNull()
    expect(container.querySelector('.stack-tv-venue')).toBeNull()
  })

  it('the ?tv=1 window follows the key: a hand-off brings the venue, a cleared key takes it away', () => {
    saveSession(1, 6)
    const { container } = renderAt('/paddle-stack?tv=1')
    expect(venueEl(container)).toBeNull()
    saveLiveKey({ code: 'VENUECODE', secret: 'VENUESECRET', version: 0, venue: VENUE })
    fireStorage(LIVE_KEY_STORAGE_KEY)
    expect(venueEl(container)).toHaveTextContent('Claudex Courts')
    clearLiveKey()
    fireStorage(LIVE_KEY_STORAGE_KEY)
    expect(venueEl(container)).toBeNull()
  })
})
