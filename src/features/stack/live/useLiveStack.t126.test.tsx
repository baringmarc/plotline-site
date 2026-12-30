// T12.6 Taking a co-host link's key (TASKS.md Milestone 12: "The board opens as it stands, not a new session"). From the
// approved plan: `adopt(key)` as today (useLiveStack.adopt.test.tsx, useLiveStack.hosts.t125.test.tsx); "with a
// `cohost: true` key it also reads the stack at once instead of waiting for the channel, and publishes nothing".
//
// The API is mocked (never the network, never a real socket). The publisher, the following and the key storage are the real
// ones.
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { supabase } from '../../../lib/supabase'
import { createSession, fillCourts, recordScore, serialize } from '../engine'
import type { Session } from '../types'
import type { LiveBroadcast, LiveHandlers, LiveStackView, PublishInput, PublishReply } from './api'
import { loadLiveKey, saveLiveKey, type LiveKey } from './liveKey'
import type { HostBoard } from './publisher'
import { buildSnapshot } from './snapshot'
import { useLiveStack } from './useLiveStack'

const publishLiveStack = vi.fn<(input: PublishInput) => Promise<PublishReply>>()
const getLiveStack = vi.fn<(code: string) => Promise<LiveStackView | null>>()

/** Every join: the code, the handlers given, and the leave function handed back. */
type Join = { code: string; handlers: LiveHandlers; leave: Mock }
let joins: Join[] = []

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api')
  return {
    ...actual,
    goLive: vi.fn(),
    publishLiveStack: (input: PublishInput) => publishLiveStack(input),
    getLiveStack: (code: string) => getLiveStack(code),
    subscribeLiveStack: (code: string, handlers: LiveHandlers) => {
      const leave = vi.fn()
      joins.push({ code, handlers, leave })
      return leave
    },
  }
})
const openChannels = () => joins.filter((j) => j.leave.mock.calls.length === 0).map((j) => j.code)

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

/** Just before midnight in Manila (UTC+8). */
const T0 = Date.parse('2026-12-30T23:58:00+08:00')
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo', 'Kit', 'Lu']
const base = fillCourts(createSession({ format: 'fair', courts: 2, names: NAMES }), T0)
const later = fillCourts(recordScore(base, 'g2', 11, 9, T0), T0)
const mine = fillCourts(recordScore(later, 'g1', 11, 7, T0), T0)

const COHOST: LiveKey = { code: 'CODE123', secret: 'SECRET456', version: 0, cohost: true }
const view = (version: number, s: Session): LiveStackView => ({
  version,
  snapshot: buildSnapshot(s),
  ended: false,
  title: '',
  courts: 2,
  expiresAt: '2026-12-31T15:00:00Z',
  venue: null,
})

const onBoard = vi.fn<(b: HostBoard) => void>()
let hook: { unmount: () => void } | null = null
function mount() {
  const rendered = renderHook(() => useLiveStack({ onBoard }))
  hook = rendered
  return rendered.result
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const arrives = (join: Join, msg: LiveBroadcast) =>
  act(async () => {
    join.handlers.onSnapshot(msg)
    await vi.advanceTimersByTimeAsync(0)
  })
/** The boards handed to the page, as saved text. */
const shown = () => onBoard.mock.calls.map(([b]) => serialize(b.session))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(T0)
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  vi.spyOn(supabase, 'channel')
  joins = []
  onBoard.mockReset()
  publishLiveStack.mockReset().mockImplementation(async ({ version }) => ({ version, expiresAt: '2026-12-31T15:00:00Z' }))
  getLiveStack.mockReset().mockResolvedValue(view(9, later))
})
afterEach(() => {
  hook?.unmount()
  hook = null
  expect(supabase.channel).not.toHaveBeenCalled()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useLiveStack: adopting a co-host’s key (T12.6)', () => {
  it('reads the stack at once, before the channel connects, and hands over the board as it stands', async () => {
    const result = mount()
    act(() => result.current.adopt(COHOST))
    await pass(0)
    expect(joins.map((j) => j.code)).toEqual(['CODE123'])
    expect(getLiveStack).toHaveBeenCalledWith('CODE123')
    expect(shown()).toEqual([serialize(later)])
    expect(onBoard.mock.calls[0][0]).toMatchObject({ ended: false, dropped: [] })
    // It goes on from the board's version, and is still a co-host's.
    expect(result.current.key).toEqual({ ...COHOST, version: 9 })
    expect(loadLiveKey()).toEqual({ ...COHOST, version: 9 })
  })

  it('publishes nothing by itself', async () => {
    const result = mount()
    act(() => result.current.adopt(COHOST))
    await pass(60_000)
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('then follows and publishes like any host, and stays a co-host', async () => {
    const result = mount()
    act(() => result.current.adopt({ ...COHOST, version: 8 }))
    await pass(0)
    act(() => result.current.submit(mine))
    await pass(5_000)
    expect(publishLiveStack.mock.calls.map(([i]) => [i.code, i.secret, i.version, i.end ?? false])).toEqual([['CODE123', 'SECRET456', 10, false]])
    expect(publishLiveStack.mock.calls[0][0].snapshot).toEqual(buildSnapshot(mine))
    expect(loadLiveKey()).toEqual({ ...COHOST, version: 10 })
    const theirs = fillCourts(recordScore(mine, mine.games.find((g) => g.status === 'playing')!.id, 11, 3, T0), T0)
    await arrives(joins[0], { version: 11, snapshot: buildSnapshot(theirs), ended: false })
    expect(shown().at(-1)).toBe(serialize(theirs))
    expect(loadLiveKey()).toEqual({ ...COHOST, version: 11 })
  })

  it('in place of another stack’s key: that channel is left, and nothing more is published to it', async () => {
    saveLiveKey({ code: 'OLD', secret: 'OLDSECRET', version: 4 })
    getLiveStack.mockImplementation(async (code) => (code === 'OLD' ? view(4, base) : view(9, later)))
    const result = mount()
    await pass(0)
    act(() => result.current.submit(mine))
    await pass(0)
    publishLiveStack.mockClear()
    // Inside the 2 s gap: this one is still waiting for the old stack.
    act(() => result.current.submit(base))
    act(() => result.current.adopt(COHOST))
    await pass(20_000)
    expect(openChannels()).toEqual(['CODE123'])
    expect(publishLiveStack).not.toHaveBeenCalled()
    expect(shown().at(-1)).toBe(serialize(later))
  })

  it('in place of an old key for the same stack: it is read at once all the same, and published with the new key', async () => {
    saveLiveKey({ code: 'CODE123', secret: 'REPLACED', version: 4 })
    getLiveStack.mockResolvedValue(view(4, base))
    const result = mount()
    await pass(0)
    getLiveStack.mockClear().mockResolvedValue(view(9, later))
    act(() => result.current.adopt(COHOST))
    await pass(0)
    expect(getLiveStack).toHaveBeenCalledWith('CODE123')
    expect(shown().at(-1)).toBe(serialize(later))
    act(() => result.current.submit(mine))
    await pass(5_000)
    expect(publishLiveStack.mock.calls.map(([i]) => [i.secret, i.version])).toEqual([['SECRET456', 10]])
  })
})
