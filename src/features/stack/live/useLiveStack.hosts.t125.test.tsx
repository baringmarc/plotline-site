// T12.5 Several hosts on one live session: the page's live controller (TASKS.md Milestone 12; SPEC §4 "Several hosts";
// court-booking-system docs/PLATFORM.md §4 "Live stacks", Hosts).
// Do: "every device holding the key follows the live channel and shows the newest board". SPEC: "A page with a saved key
// reads the stack at once, each time its channel connects, and every 15 s while the channel is down". "A window opened
// before Go live takes the live key the same way [from `storage` events]". `?tv=1` isn't a host.
//
// Plan names: `useLiveStack({ joinChannel?, saved?, onBoard? })`: `saved()` is the session this device had saved, for a
// page opened with a key; `onBoard({ session, ended, dropped })` is the board the page must now show. After Go live or a
// hand-off nothing is read at once: the read comes when the channel connects.
//
// The API is mocked (never the network, never a real socket): the other host is what the channel's handlers and the reads
// are given. The publisher, the following and the key storage are the real ones.
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { supabase } from '../../../lib/supabase'
import { addPlayers, createSession, fillCourts, recordScore, serialize } from '../engine'
import type { Session } from '../types'
import type { ChannelStatus, LiveBroadcast, LiveHandlers, LiveStackView, PublishInput, PublishReply } from './api'
import type { Change } from './changes'
import { LIVE_KEY_STORAGE_KEY, loadLiveKey, saveLiveKey, type LiveKey } from './liveKey'
import type { HostBoard } from './publisher'
import { buildSnapshot, type LiveSnapshot } from './snapshot'
import { useLiveStack, type LiveStackOptions } from './useLiveStack'

const goLive = vi.fn()
const publishLiveStack = vi.fn<(input: PublishInput) => Promise<PublishReply>>()
const getLiveStack = vi.fn<(code: string) => Promise<LiveStackView | null>>()

/** Every join: the code, the handlers given, and the leave function handed back. */
type Join = { code: string; handlers: LiveHandlers; leave: Mock }
let joins: Join[] = []

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api')
  return {
    ...actual,
    goLive: (...a: unknown[]) => goLive(...a),
    publishLiveStack: (input: PublishInput) => publishLiveStack(input),
    getLiveStack: (code: string) => getLiveStack(code),
    subscribeLiveStack: (code: string, handlers: LiveHandlers) => {
      const leave = vi.fn()
      joins.push({ code, handlers, leave })
      return leave
    },
  }
})

/** The codes whose channel is still open (joined and not left). */
const openChannels = () => joins.filter((j) => j.leave.mock.calls.length === 0).map((j) => j.code)

// Node 25's own (file-less) `localStorage` global shadows jsdom's in this test environment and has no methods,
// so each test gets a fresh in-memory Storage on both `globalThis` and `window`.
class MemoryStorage {
  #items = new Map<string, string>()
  get length() {
    return this.#items.size
  }
  key(i: number) {
    return [...this.#items.keys()][i] ?? null
  }
  getItem(k: string) {
    return this.#items.has(k) ? this.#items.get(k)! : null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
  clear() {
    this.#items.clear()
  }
}

// ---------- boards ----------

/** Just before midnight in Manila (UTC+8). */
const T0 = Date.parse('2026-12-30T23:58:00+08:00')
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']
/** 2 courts: g1 Ana & Cy v Ben & Dee, g2 Eli & Gus v Fay & Hal. */
const base = fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES }), T0)
const theirs = fillCourts(recordScore(base, 'g2', 11, 9, T0), T0)
const unsent = fillCourts(recordScore(base, 'g1', 11, 7, T0), T0)

const OLD: LiveKey = { code: 'OLD', secret: 'OLDSECRET', version: 4 }
const VENUE_KEY: LiveKey = { code: 'VENUECODE', secret: 'VENUESECRET', version: 12, venue: { name: 'Claudex Courts', logoPath: null } }

const older = (s: Session): LiveSnapshot => {
  const board = buildSnapshot(s)
  delete board.save
  return board
}
const board = (version: number, s: Session, ended = false): LiveBroadcast => ({ version, snapshot: buildSnapshot(s), ended })
const view = (version: number, s: Session, ended = false): LiveStackView => ({
  ...board(version, s, ended),
  title: '',
  courts: 2,
  expiresAt: '2026-12-31T15:00:00Z',
  venue: null,
})

// ---------- the hook ----------

const onBoard = vi.fn<(b: HostBoard) => void>()
let hook: { unmount: () => void } | null = null
function mount(options: LiveStackOptions = {}) {
  const rendered = renderHook((props: LiveStackOptions) => useLiveStack({ onBoard, ...props }), { initialProps: options })
  hook = rendered
  return rendered
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const status = (join: Join, ...all: ChannelStatus[]) =>
  act(async () => {
    all.forEach((s) => join.handlers.onStatus(s))
    await vi.advanceTimersByTimeAsync(0)
  })
const arrives = (join: Join, msg: LiveBroadcast) =>
  act(async () => {
    join.handlers.onSnapshot(msg)
    await vi.advanceTimersByTimeAsync(0)
  })
/** The boards handed to the page, as saved text. */
const shown = () => onBoard.mock.calls.map(([b]) => serialize(b.session))

let channelSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T0)
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  joins = []
  onBoard.mockReset()
  goLive.mockReset().mockResolvedValue({ code: 'CODE123', secret: 'SECRET456' })
  publishLiveStack.mockReset().mockImplementation(async ({ version }) => ({ version, expiresAt: '2026-12-31T15:00:00Z' }))
  getLiveStack.mockReset().mockResolvedValue(view(4, base))
  channelSpy = vi.spyOn(supabase, 'channel')
})
afterEach(() => {
  hook?.unmount()
  hook = null
  // No test here reaches Supabase's own channel (a real socket).
  expect(channelSpy).not.toHaveBeenCalled()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// ---------- reading ----------

describe('useLiveStack: a page with a saved key reads its stack (T12.5)', () => {
  it('at once, before the channel connects: a newer board is shown, and the key continues from its version', async () => {
    saveLiveKey(OLD)
    getLiveStack.mockResolvedValue(view(9, theirs))
    const { result } = mount()
    await pass(0)
    expect(getLiveStack).toHaveBeenCalledWith('OLD')
    expect(shown()).toEqual([serialize(theirs)])
    expect(onBoard.mock.calls[0][0]).toMatchObject({ ended: false, dropped: [] })
    expect(result.current.key).toEqual({ ...OLD, version: 9 })
    expect(loadLiveKey()).toEqual({ ...OLD, version: 9 })
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('and each time the channel connects', async () => {
    saveLiveKey(OLD)
    mount()
    await pass(0)
    for (const version of [9, 12]) {
      getLiveStack.mockClear().mockResolvedValue(view(version, fillCourts(addPlayers(theirs, [`New ${version}`]), T0)))
      await status(joins[0], 'SUBSCRIBED')
      expect(getLiveStack, `version ${version}`).toHaveBeenCalledWith('OLD')
      expect(loadLiveKey()!.version).toBe(version)
    }
    expect(onBoard).toHaveBeenCalledTimes(2)
  })

  it.each<ChannelStatus>(['CLOSED', 'CHANNEL_ERROR', 'TIMED_OUT'])('and every 15 s while the channel is down (%s), until it is back', async (down) => {
    saveLiveKey(OLD)
    mount()
    await status(joins[0], 'SUBSCRIBED')
    await status(joins[0], down)
    getLiveStack.mockClear().mockResolvedValue(view(5, theirs))
    await pass(15_000)
    expect(getLiveStack).toHaveBeenCalledTimes(1)
    expect(shown()).toEqual([serialize(theirs)])
    await pass(30_000)
    expect(getLiveStack).toHaveBeenCalledTimes(3)
    await status(joins[0], 'SUBSCRIBED')
    getLiveStack.mockClear()
    await pass(60_000)
    expect(getLiveStack).not.toHaveBeenCalled()
    expect(onBoard).toHaveBeenCalledTimes(1)
  })

  it('the board it has already changes nothing: no new board, no publish, no status', async () => {
    saveLiveKey(OLD)
    const { result } = mount({ saved: () => ({ session: base, ended: false }) })
    await pass(0)
    await status(joins[0], 'SUBSCRIBED')
    await pass(20_000)
    expect(onBoard).not.toHaveBeenCalled()
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(result.current.key).toEqual(OLD)
    expect(result.current.status?.state).not.toBe('stopped')
  })

  it('changes saved here and never sent go out by themselves', async () => {
    saveLiveKey(OLD)
    mount({ saved: () => ({ session: unsent, ended: false }) })
    await pass(10_000)
    expect(publishLiveStack.mock.calls.map(([i]) => [i.code, i.version, i.end ?? false])).toEqual([['OLD', 5, false]])
    expect(publishLiveStack.mock.calls[0][0].snapshot).toEqual(buildSnapshot(unsent))
    expect(loadLiveKey()!.version).toBe(5)
  })

  it('but not over a board somebody else changed since', async () => {
    saveLiveKey(OLD)
    getLiveStack.mockResolvedValue(view(5, theirs))
    mount({ saved: () => ({ session: unsent, ended: false }) })
    await pass(20_000)
    expect(shown()).toEqual([serialize(theirs)])
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('a read that fails changes nothing, and the next one is taken', async () => {
    saveLiveKey(OLD)
    getLiveStack.mockRejectedValueOnce(new Error('Failed to fetch'))
    const { result } = mount()
    await pass(0)
    expect(result.current.status?.state).not.toBe('stopped')
    expect(openChannels()).toEqual(['OLD'])
    getLiveStack.mockResolvedValue(view(5, theirs))
    await status(joins[0], 'SUBSCRIBED')
    expect(shown()).toEqual([serialize(theirs)])
  })
})

describe('useLiveStack: after Go live or a hand-off, the read comes when the channel connects (T12.5)', () => {
  it('after Go live', async () => {
    const { result } = mount()
    await act(() => result.current.goLive('tok', base))
    await pass(100)
    expect(getLiveStack).not.toHaveBeenCalled()
    getLiveStack.mockResolvedValue(view(1, base))
    await status(joins[0], 'SUBSCRIBED')
    expect(getLiveStack).toHaveBeenCalledWith('CODE123')
    // It is this device's own board.
    await pass(20_000)
    expect(onBoard).not.toHaveBeenCalled()
    expect(publishLiveStack).toHaveBeenCalledTimes(1)
  })

  it('after a hand-off', async () => {
    const { result } = mount()
    act(() => result.current.adopt(VENUE_KEY))
    await pass(100)
    expect(getLiveStack).not.toHaveBeenCalled()
    getLiveStack.mockResolvedValue(view(13, theirs))
    await status(joins[0], 'SUBSCRIBED')
    expect(getLiveStack).toHaveBeenCalledWith('VENUECODE')
    expect(shown()).toEqual([serialize(theirs)])
    expect(result.current.key).toEqual({ ...VENUE_KEY, version: 13 })
    expect(loadLiveKey()).toEqual({ ...VENUE_KEY, version: 13 })
  })
})

// ---------- boards ----------

describe('useLiveStack: a board from another host (T12.5)', () => {
  it('goes to the page, and the key’s version moves with it in the hook and on this device; nothing is published', async () => {
    saveLiveKey(OLD)
    const { result } = mount()
    await pass(0)
    await arrives(joins[0], board(5, theirs))
    expect(shown()).toEqual([serialize(theirs)])
    expect(result.current.key).toEqual({ ...OLD, version: 5 })
    expect(loadLiveKey()).toEqual({ ...OLD, version: 5 })
    await pass(10_000)
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(joins).toHaveLength(1)
    expect(openChannels()).toEqual(['OLD'])
  })

  it('a change not published yet is applied on top of it, and both go out', async () => {
    saveLiveKey(OLD)
    const { result } = mount()
    await pass(0)
    const change: Change = { from: base, run: (s, id) => fillCourts(recordScore(s, id('g1'), 11, 7, T0), T0), text: 'Ana & Cy won 11–7' }
    const both = fillCourts(recordScore(theirs, 'g1', 11, 7, T0), T0)
    await act(async () => {
      result.current.submit(unsent, change)
      joins[0].handlers.onSnapshot(board(5, theirs))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(shown()).toEqual([serialize(both)])
    expect(onBoard.mock.calls[0][0].dropped).toEqual([])
    await pass(3_000)
    expect(publishLiveStack.mock.calls.at(-1)![0]).toMatchObject({ version: 6, snapshot: buildSnapshot(both) })
    expect(loadLiveKey()!.version).toBe(6)
  })

  it('a change that no longer fits is handed over with it', async () => {
    saveLiveKey(OLD)
    const { result } = mount()
    await pass(0)
    const change: Change = { from: base, run: (s, id) => fillCourts(recordScore(s, id('g2'), 3, 11, T0), T0), text: 'Fay & Hal won 11–3' }
    await act(async () => {
      result.current.submit(change.run(base, (id) => id), change)
      joins[0].handlers.onSnapshot(board(5, theirs))
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(shown()).toEqual([serialize(theirs)])
    expect(onBoard.mock.calls[0][0].dropped).toEqual([change])
  })

  it('goes to the page’s newest onBoard, not to the one of its first render', async () => {
    saveLiveKey(OLD)
    const { rerender } = mount()
    await pass(0)
    const newest = vi.fn<(b: HostBoard) => void>()
    rerender({ onBoard: newest })
    await arrives(joins[0], board(5, theirs))
    expect(newest).toHaveBeenCalledTimes(1)
    expect(onBoard).not.toHaveBeenCalled()
    expect(joins).toHaveLength(1)
  })

  it('the final board, when another host ended the session: publishing stops and the channel is left', async () => {
    saveLiveKey(OLD)
    const { result } = mount()
    await pass(0)
    await arrives(joins[0], board(5, theirs, true))
    expect(shown()).toEqual([serialize(theirs)])
    expect(onBoard.mock.calls[0][0]).toMatchObject({ ended: true, dropped: [] })
    expect(result.current.status).toEqual({ state: 'stopped', reason: 'ended' })
    expect(openChannels()).toEqual([])
    act(() => result.current.submit(unsent))
    await pass(10_000)
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('without `save` (an older page’s, or a session too long to share whole): stopped as cannot_follow, and no board is shown', async () => {
    saveLiveKey(OLD)
    const { result } = mount()
    await pass(0)
    await arrives(joins[0], { version: 5, snapshot: older(theirs), ended: false })
    expect(result.current.status).toEqual({ state: 'stopped', reason: 'cannot_follow' })
    expect(onBoard).not.toHaveBeenCalled()
    expect(openChannels()).toEqual([])
    act(() => result.current.submit(unsent))
    await pass(10_000)
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('a stack that has gone (no board to read): stopped as not_found', async () => {
    saveLiveKey(OLD)
    getLiveStack.mockResolvedValue(null)
    const { result } = mount()
    await pass(0)
    expect(result.current.status).toEqual({ state: 'stopped', reason: 'not_found' })
    expect(onBoard).not.toHaveBeenCalled()
    expect(openChannels()).toEqual([])
  })
})

// ---------- who isn't following (any more) ----------

describe('useLiveStack: following ends with the key (T12.5)', () => {
  it('`joinChannel: false` (the ?tv=1 window) reads nothing, joins nothing and publishes nothing saved', async () => {
    saveLiveKey(OLD)
    mount({ joinChannel: false, saved: () => ({ session: unsent, ended: false }) })
    await pass(60_000)
    expect(getLiveStack).not.toHaveBeenCalled()
    expect(joins).toEqual([])
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('no key: nothing is read', async () => {
    mount({ saved: () => ({ session: unsent, ended: false }) })
    await pass(60_000)
    expect(getLiveStack).not.toHaveBeenCalled()
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('Start over (forget): a board or a read that comes later doesn’t bring the key or the board back', async () => {
    saveLiveKey(OLD)
    let answer: (v: LiveStackView) => void = () => {}
    getLiveStack.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { result } = mount()
    await status(joins[0], 'CHANNEL_ERROR')
    act(() => result.current.forget())
    getLiveStack.mockClear()
    answer(view(7, theirs))
    await arrives(joins[0], board(8, theirs))
    await pass(60_000)
    expect(onBoard).not.toHaveBeenCalled()
    expect(result.current.key).toBeNull()
    expect(loadLiveKey()).toBeNull()
    expect(getLiveStack).not.toHaveBeenCalled()
    expect(openChannels()).toEqual([])
  })

  it('a hand-off: the old stack’s boards and reads are nothing to the new one', async () => {
    saveLiveKey(OLD)
    let answer: (v: LiveStackView) => void = () => {}
    getLiveStack.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const { result } = mount()
    await pass(0)
    act(() => result.current.adopt(VENUE_KEY))
    answer(view(40, theirs))
    await arrives(joins[0], board(41, theirs))
    expect(onBoard).not.toHaveBeenCalled()
    expect(result.current.key).toEqual(VENUE_KEY)
    expect(loadLiveKey()).toEqual(VENUE_KEY)
  })

  it('leaving the page: nothing more is read or shown', async () => {
    saveLiveKey(OLD)
    const { unmount } = mount()
    await status(joins[0], 'CLOSED')
    unmount()
    hook = null
    getLiveStack.mockClear()
    await arrives(joins[0], board(5, theirs))
    await pass(60_000)
    expect(getLiveStack).not.toHaveBeenCalled()
    expect(onBoard).not.toHaveBeenCalled()
    expect(openChannels()).toEqual([])
  })
})

// ---------- two windows on one device ----------

describe('useLiveStack: another window on this device (T12.5)', () => {
  /** Another window saves the key; this one hears of it as a `storage` event. */
  const saves = (key: LiveKey) =>
    act(async () => {
      const oldValue = localStorage.getItem(LIVE_KEY_STORAGE_KEY)
      saveLiveKey(key)
      window.dispatchEvent(new StorageEvent('storage', { key: LIVE_KEY_STORAGE_KEY, oldValue, newValue: localStorage.getItem(LIVE_KEY_STORAGE_KEY) }))
      await vi.advanceTimersByTimeAsync(0)
    })

  it('opened before the other went live, it takes the key: it joins, follows, and publishes its own changes', async () => {
    getLiveStack.mockResolvedValue(view(1, base))
    const { result } = mount()
    await saves({ code: 'CODE123', secret: 'SECRET456', version: 1 })
    expect(result.current.key).toMatchObject({ code: 'CODE123', secret: 'SECRET456' })
    expect(openChannels()).toEqual(['CODE123'])
    await arrives(joins[0], board(2, theirs))
    expect(shown()).toEqual([serialize(theirs)])
    const mine = fillCourts(addPlayers(theirs, ['Mo']), T0)
    act(() => result.current.submit(mine, { from: theirs, run: (s) => fillCourts(addPlayers(s, ['Mo']), T0) }))
    await pass(3_000)
    expect(publishLiveStack.mock.calls.map(([i]) => [i.code, i.secret, i.version])).toEqual([['CODE123', 'SECRET456', 3]])
  })

  it('a key it has already, saved again with a newer version: the channel isn’t joined again', async () => {
    saveLiveKey(OLD)
    mount()
    await pass(0)
    await saves({ ...OLD, version: 5 })
    await saves({ ...OLD, version: 6 })
    expect(joins).toHaveLength(1)
    expect(openChannels()).toEqual(['OLD'])
  })
})
