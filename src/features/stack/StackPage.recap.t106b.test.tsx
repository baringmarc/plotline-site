// T10.6b Session recap on the organizer's page, and the same one on the players' live link (TASKS.md Milestone 10,
// T10.6b; SPEC §4 "The board", "Player view").
// Do: "when a session ends, the organizer's page and the players' live link show a recap in place of the bare final
// standings … The organizer also gets Start a new session, and the site's menu and venue pitch return." (The menu and
// the pitch are in src/routes/siteChrome.t103a.test.tsx.)
//
// Plan: the page is headed by the session's title once ended (or "Paddle stack"), with no lead; the recap (region
// `ended.title`) holds `ended.again`; its date is when the last game went on court, or today for a session saved without
// times. What the recap shows is in Recap.t106b.test.tsx.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore, recordWinner, removePlayer } from './engine'
import { PlayerView } from './live/PlayerView'
import { buildSnapshot } from './live/snapshot'
import type { ViewerState } from './live/viewer'
import { StackPage } from './StackPage'
import { loadStack, saveStack } from './storage'
import type { Session } from './types'

const useLiveViewer = vi.fn<(code: string) => ViewerState>()
vi.mock('./live/useLiveViewer', () => ({ useLiveViewer: (code: string) => useLiveViewer(code) }))
vi.mock('./voice', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./voice')>()
  return { ...actual, canSpeak: vi.fn(() => false), announce: vi.fn(() => false), requestWakeLock: vi.fn(() => Promise.resolve(() => {})) }
})

const { board, end, ended, session: menu, start } = paddleStack
/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const copy = () => paddleStack.recap
const DAY = 24 * 60 * 60 * 1000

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

let savedTz: string | undefined
beforeEach(() => {
  useLiveViewer.mockReset()
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  savedTz = process.env.TZ
})
afterEach(() => {
  if (savedTz === undefined) delete process.env.TZ
  else process.env.TZ = savedTz
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// ---------- helpers ----------

const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal']
const on = (s: Session) => s.games.find((g) => g.status === 'playing')!
type Options = Partial<Parameters<typeof createSession>[0]>

/** One court in Fair rotation; `times` is when each game went on (undefined: not known). The last one is still on court. */
function played(times: (number | undefined)[], opts: Options = {}): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES, title: 'Friday night', ...opts }), times[0])
  for (const [i, at] of times.slice(1).entries()) {
    s = opts.scoring === 'winner' ? recordWinner(s, on(s).id, i % 2 ? 'B' : 'A') : recordScore(s, on(s).id, 11, 5 + i)
    s = fillCourts(s, at)
  }
  return s
}

function openPage(session: Session, isEnded = true) {
  saveStack({ session, ended: isEnded })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
}
/** The players' link once the session has ended, last changed at `changed`. */
function openLink(session: Session, changed: number) {
  useLiveViewer.mockReturnValue({
    kind: 'ready',
    view: { title: session.title, courts: session.courts, snapshot: buildSnapshot(session), version: 9, ended: true, expiresAt: new Date(changed + DAY).toISOString(), venue: null },
    mode: 'live',
    updatedAt: new Date(changed),
  })
  return render(
    <MemoryRouter initialEntries={['/paddle-stack/live/AbC_123-x']}>
      <Routes>
        <Route path="paddle-stack/live/:code" element={<PlayerView />} />
      </Routes>
    </MemoryRouter>,
  )
}

const recap = () => screen.getByRole('region', { name: ended.title })
/** The day in the recap's summary: its text up to (or from) the counts. */
function day(players: number, games: number, courts: number): string {
  const [before, after] = copy().summary('|', players, games, courts).split('|')
  const text = recap().textContent!
  const from = text.indexOf(before)
  expect(from).toBeGreaterThanOrEqual(0)
  const to = after ? text.indexOf(after, from + before.length) : from + before.length + 40
  expect(to).toBeGreaterThan(from)
  return text.slice(from + before.length, to)
}
const dayNumber = (n: number) => new RegExp(`(?<!\\d)${n}(?!\\d)`)

// ---------- the page ----------

describe('the organizer’s page once ended (T10.6b)', () => {
  it('is headed by the session’s title, with the recap and no lead', () => {
    openPage(played([undefined, undefined], { title: 'Sunday Open Play (ALL LEVELS)' }))
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Sunday Open Play (ALL LEVELS)'])
    expect(recap()).toHaveTextContent('Ana')
    expect(screen.queryByText(paddleStack.lead)).toBeNull()
  })

  it('a session with no title is headed "Paddle stack", with no lead either', () => {
    openPage(played([undefined, undefined], { title: '' }))
    expect(screen.getByRole('heading', { level: 1, name: paddleStack.title })).toBeInTheDocument()
    expect(recap()).toBeInTheDocument()
    expect(screen.queryByText(paddleStack.lead)).toBeNull()
  })

  it('End session goes to the recap', () => {
    openPage(played([undefined, undefined]), false)
    fireEvent.click(screen.getByRole('button', { name: menu.menu }))
    fireEvent.click(within(screen.getByRole('dialog', { name: menu.menu })).getByRole('button', { name: end.button }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: end.yes }))
    expect(screen.queryByRole('region', { name: `${board.court} 1` })).toBeNull()
    expect(within(recap()).getByRole('searchbox', { name: copy().find })).toBeInTheDocument()
    expect(recap()).toHaveTextContent(copy().place(1))
  })

  it('Start a new session is in the recap, and goes back to setup with the title and lead', () => {
    openPage(played([undefined, undefined]))
    fireEvent.click(within(recap()).getByRole('button', { name: ended.again }))
    expect(screen.queryByRole('region', { name: ended.title })).toBeNull()
    expect(screen.getByRole('button', { name: start.submit })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: paddleStack.title })).toBeInTheDocument()
    expect(screen.getByText(paddleStack.lead)).toBeInTheDocument()
    expect(loadStack()).toBeNull()
  })
})

// ---------- the date ----------

describe('the recap’s date on the organizer’s page (T10.6b)', () => {
  beforeEach(() => {
    process.env.TZ = 'Asia/Manila'
    vi.setSystemTime(new Date('2026-12-26T09:00:00+08:00'))
  })
  const at = (time: string) => Date.parse(`2026-12-${time}:00+08:00`)

  it('is the day the last game went on court, not the day it’s opened', () => {
    openPage(played([at('22T21:00'), at('22T21:15')]))
    expect(day(8, 1, 1)).toMatch(/Dec/)
    expect(day(8, 1, 1)).toMatch(dayNumber(22))
  })

  it('late at night: play past midnight in Manila is the new day', () => {
    openPage(played([at('22T23:40'), at('23T00:05')]))
    expect(day(8, 1, 1)).toMatch(dayNumber(23))
  })

  it('early morning in Manila (the day before in UTC) is that morning', () => {
    openPage(played([at('23T06:30'), at('23T06:45')]))
    expect(day(8, 1, 1)).toMatch(dayNumber(23))
  })

  it('a session saved without times: today', () => {
    vi.setSystemTime(new Date('2026-12-24T07:00:00+08:00'))
    openPage(played([undefined, undefined]))
    expect(day(8, 1, 1)).toMatch(dayNumber(24))
  })

  it('only the later games have a time (saved before the times came in): theirs', () => {
    openPage(played([undefined, undefined, at('22T21:15')]))
    expect(day(8, 2, 1)).toMatch(dayNumber(22))
  })
})

// ---------- the same on both ----------

describe('the same recap on both pages (T10.6b)', () => {
  const T = Date.parse('2026-12-23T19:00:00+08:00')
  const times = [0, 15, 30, 45, 60, 75].map((m) => T + m * 60_000)
  const withLocks = () => played(times, { locks: [['Ana', 'Ben'], ['Cy', 'Dee']], names: NAMES.map((name, i) => ({ name, level: i % 2 ? (3 as const) : (1 as const) })) })
  const CASES: [string, () => Session][] = [
    ['doubles with pairs and levels, which the link doesn’t carry', withLocks],
    ['a player who left', () => { const s = played(times); return removePlayer(s, s.players[0].id) }],
    ['Winner only', () => played(times, { scoring: 'winner' })],
    ['singles', () => played(times, { play: 'singles' })],
    ['no scored games', () => played([T])],
  ]

  /** The recap's text (without the organizer's own button), then its two sheets' and one player's. */
  function everything(): string[] {
    const again = within(recap()).queryByRole('button', { name: ended.again })
    const page = recap().cloneNode(true) as HTMLElement
    if (again) for (const b of page.querySelectorAll('button')) if (b.textContent === again.textContent) b.remove()
    const out = [page.textContent!]
    const sheet = (name: string) => {
      out.push(screen.getByRole('dialog', { name }).textContent!)
      fireEvent.keyDown(window, { key: 'Escape' })
    }
    for (const name of [copy().standings, copy().games]) {
      const button = within(recap()).queryByRole('button', { name })
      if (!button || (button as HTMLButtonElement).disabled) continue
      fireEvent.click(button)
      sheet(name)
    }
    const box = within(recap()).queryByRole('searchbox', { name: copy().find })
    if (box) {
      fireEvent.change(box, { target: { value: 'Ben' } })
      const ben = within(recap()).getAllByRole('button').find((b) => b.textContent!.includes('Ben'))!
      fireEvent.click(ben)
      sheet('Ben')
    }
    return out
  }

  it.each(CASES)('%s', (_, make) => {
    const session = make()
    openPage(session)
    const organizer = everything()
    expect(within(recap()).getByRole('button', { name: ended.again })).toBeInTheDocument()
    cleanup()
    // The link last changed when the session ended, the same evening.
    openLink(session, T + 90 * 60_000)
    expect(within(recap()).queryByRole('button', { name: ended.again })).toBeNull()
    expect(everything()).toEqual(organizer)
  })
})
