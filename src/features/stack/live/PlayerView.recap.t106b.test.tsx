// T10.6b Session recap on the players' live link (TASKS.md Milestone 10, T10.6b; SPEC §4 "Player view";
// court-booking-system docs/PLATFORM.md §4: a stack lives until 24 hours after its last publish, `expires_at`).
//
// Plan: once ended, `PlayerView` shows `Recap` in place of the final standings and Make my card; its date is the link's
// last change, 24 hours before it runs out. The API is mocked, not the viewer, so a stack that ends while the page is
// open goes the whole way: a broadcast carries no expiry, only `{ version, snapshot, ended }`.
// What the recap shows is in ../Recap.t106b.test.tsx, and the same recap on both pages in ../StackPage.recap.t106b.test.tsx.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore } from '../engine'
import type { Session } from '../types'
import type { LiveHandlers, LiveStackView } from './api'
import { clearMyName, loadMyName } from './myName'
import { PlayerView } from './PlayerView'
import { buildSnapshot } from './snapshot'

const getLiveStack = vi.fn<(code: string) => Promise<LiveStackView | null>>()
const subscribeLiveStack = vi.fn<(code: string, handlers: LiveHandlers) => () => void>()
vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api')>()
  return {
    ...actual,
    getLiveStack: (code: string) => getLiveStack(code),
    subscribeLiveStack: (code: string, handlers: LiveHandlers) => subscribeLiveStack(code, handlers),
    publishLiveStack: vi.fn(),
    goLive: vi.fn(),
  }
})

const { board, ended, share, viewer } = paddleStack
/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const copy = () => paddleStack.recap
const CODE = 'AbC_123-x'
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

/** What the server has now, and the page's channel. */
let server: LiveStackView
let channel: LiveHandlers | null
let savedTz: string | undefined
beforeEach(() => {
  channel = null
  getLiveStack.mockReset().mockImplementation(() => Promise.resolve(server))
  subscribeLiveStack.mockReset().mockImplementation((_code, handlers) => {
    channel = handlers
    return () => {}
  })
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  clearMyName(CODE)
  savedTz = process.env.TZ
  process.env.TZ = 'Asia/Manila'
})
afterEach(() => {
  if (savedTz === undefined) delete process.env.TZ
  else process.env.TZ = savedTz
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// ---------- helpers ----------

function scored(): Session {
  const s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'], title: 'Friday night' }))
  return fillCourts(recordScore(s, s.games[0].id, 11, 7))
}
/** The stack as published at `changed`. */
const published = (s: Session, changed: string, over: Partial<LiveStackView> = {}): LiveStackView => ({
  title: s.title,
  courts: s.courts,
  snapshot: buildSnapshot(s),
  version: 5,
  ended: false,
  expiresAt: new Date(Date.parse(changed) + DAY).toISOString(),
  venue: null,
  ...over,
})
const open = () =>
  render(
    <MemoryRouter initialEntries={[`/paddle-stack/live/${CODE}`]}>
      <Routes>
        <Route path="paddle-stack/live/:code" element={<PlayerView />} />
      </Routes>
    </MemoryRouter>,
  )
const recap = () => screen.findByRole('region', { name: ended.title })
/** The recap's text before its counts, where the day is ("Final standings" and the day), or after them. */
function day(el: HTMLElement): string {
  const [before, after] = copy().summary('|', 5, 1, 1).split('|')
  const text = el.textContent!
  const from = text.indexOf(before) + before.length
  return after ? text.slice(from, text.indexOf(after, from)) : text.slice(from, from + 40)
}
const dayNumber = (n: number) => new RegExp(`(?<!\\d)${n}(?!\\d)`)

// ---------- the page ----------

describe('the players’ link once ended (T10.6b)', () => {
  it('has the recap, and no Make my card or Start a new session', async () => {
    server = published(scored(), '2026-12-23T21:00:00+08:00', { ended: true })
    open()
    const el = within(await recap())
    expect(el.getByRole('searchbox', { name: copy().find })).toBeInTheDocument()
    expect(el.getByRole('button', { name: share.button })).toBeEnabled()
    expect(screen.queryByRole('button', { name: viewer.myCard.button })).toBeNull()
    expect(screen.queryByRole('button', { name: ended.again })).toBeNull()
    expect(screen.queryByRole('region', { name: viewer.me.label })).toBeNull()
  })

  it('isn’t there while the board runs', async () => {
    server = published(scored(), '2026-12-23T21:00:00+08:00')
    open()
    expect(await screen.findByRole('region', { name: `${board.court} 1` })).toBeInTheDocument()
    expect(ended.title).toBe('Final standings')
    expect(screen.queryByRole('region', { name: ended.title })).toBeNull()
    expect(screen.getByRole('button', { name: viewer.myCard.button })).toBeInTheDocument()
  })

  it('finding a name there doesn’t keep it on the phone', async () => {
    const user = userEvent.setup()
    server = published(scored(), '2026-12-23T21:00:00+08:00', { ended: true })
    open()
    await user.type(within(await recap()).getByRole('searchbox', { name: copy().find }), 'Eli{Enter}')
    expect(screen.getByRole('dialog', { name: 'Eli' })).toBeInTheDocument()
    expect(loadMyName(CODE)).toBeNull()
  })
})

// ---------- the date ----------

describe('the recap’s date on the link (T10.6b)', () => {
  it.each([
    ['the evening before it’s opened', '2026-12-22T21:30:00+08:00', '2026-12-23T18:00:00+08:00', 22],
    ['late at night in Manila, just past midnight', '2026-12-23T00:20:00+08:00', '2026-12-23T19:00:00+08:00', 23],
    ['early morning in Manila, the day before in UTC', '2026-12-23T07:00:00+08:00', '2026-12-24T06:00:00+08:00', 23],
  ])('is its last change: %s', async (_, changed, opened, expected) => {
    vi.setSystemTime(new Date(opened))
    server = published(scored(), changed, { ended: true })
    open()
    const text = day(await recap())
    expect(text).toMatch(/Dec/)
    expect(text).toMatch(dayNumber(expected))
  })

  it('a session that ends past midnight with the page open: the new day, as it says after a reload', async () => {
    const s = scored()
    vi.setSystemTime(new Date('2026-12-22T22:00:00+08:00'))
    server = published(s, '2026-12-22T21:58:00+08:00')
    const first = open()
    expect(await screen.findByRole('region', { name: `${board.court} 1` })).toBeInTheDocument()

    vi.setSystemTime(new Date('2026-12-23T00:20:00+08:00'))
    server = published(s, '2026-12-23T00:20:00+08:00', { version: 6, ended: true })
    act(() => channel!.onSnapshot({ version: 6, snapshot: buildSnapshot(s), ended: true }))
    const el = await recap()
    await waitFor(() => expect(day(el)).toMatch(dayNumber(23)))

    first.unmount()
    open()
    expect(day(await recap())).toMatch(dayNumber(23))
  })
})
