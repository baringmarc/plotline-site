// T12.5 Several hosts on one live session: a host's page follows its stack (TASKS.md Milestone 12; SPEC §4 "Several
// hosts", Following; court-booking-system docs/PLATFORM.md §4 "Live stacks", Realtime: hosts follow the channel, and
// "Fallback, for viewers and hosts": get_live_stack every 15 seconds while the channel is down).
//
// Plan names: `followStack(code, { onBoard, onGone }, { readNow? })` in live/follow.ts gives the function that stops it. It
// joins through `subscribeLiveStack`, reads through `getLiveStack` (./api) and polls every `POLL_MS` (./viewer).
// - a broadcast is handed on; the stack is read each time the channel connects, and at once with `readNow`;
// - while the channel is CLOSED, CHANNEL_ERROR or TIMED_OUT it is read every 15 s, until it connects again;
// - a failed read reports nothing; a stack that is gone (null) is `onGone`.
// Which board counts (its version) is the publisher's to say: publisher.hosts.t125.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSession, fillCourts } from '../engine'
import { LiveError, type ChannelStatus, type LiveBroadcast, type LiveHandlers, type LiveStackView } from './api'
import { followStack } from './follow'
import { buildSnapshot } from './snapshot'
import { POLL_MS } from './viewer'

const getLiveStack = vi.fn<(code: string) => Promise<LiveStackView | null>>()
const leave = vi.fn()
const subscribeLiveStack = vi.fn<(code: string, handlers: LiveHandlers) => () => void>()

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api')
  return {
    ...actual,
    getLiveStack: (code: string) => getLiveStack(code),
    subscribeLiveStack: (code: string, handlers: LiveHandlers) => subscribeLiveStack(code, handlers),
  }
})

const DOWN: ChannelStatus[] = ['CLOSED', 'CHANNEL_ERROR', 'TIMED_OUT']
const snapshot = buildSnapshot(fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'] })))
const view = (version: number, ended = false): LiveStackView => ({
  title: '',
  courts: 1,
  snapshot,
  version,
  ended,
  expiresAt: '2026-12-31T15:00:00Z',
  venue: null,
})

let handlers: LiveHandlers | null = null
let onBoard: ReturnType<typeof vi.fn<(board: LiveBroadcast) => void>>
let onGone: ReturnType<typeof vi.fn<() => void>>
let stop: (() => void) | null = null

function follow(options?: { readNow?: boolean }) {
  stop = followStack('CODE1', { onBoard, onGone }, options)
  if (!handlers) throw new Error('followStack didn’t join the channel')
  return handlers
}
const flush = () => vi.advanceTimersByTimeAsync(0)
/** The versions handed over so far. */
const versions = () => onBoard.mock.calls.map(([b]) => b.version)

beforeEach(() => {
  vi.useFakeTimers()
  handlers = null
  onBoard = vi.fn<(board: LiveBroadcast) => void>()
  onGone = vi.fn<() => void>()
  leave.mockReset()
  getLiveStack.mockReset().mockResolvedValue(view(3))
  subscribeLiveStack.mockReset().mockImplementation((_code, h) => {
    handlers = h
    return leave
  })
})
afterEach(() => {
  stop?.()
  stop = null
  vi.useRealTimers()
})

describe('followStack: the channel (T12.5)', () => {
  it('joins the stack’s own channel, once', () => {
    follow()
    expect(subscribeLiveStack).toHaveBeenCalledTimes(1)
    expect(subscribeLiveStack.mock.calls[0][0]).toBe('CODE1')
  })

  it('hands on every broadcast as it came, the final board too', () => {
    const h = follow()
    h.onSnapshot({ version: 4, snapshot, ended: false })
    h.onSnapshot({ version: 5, snapshot, ended: true })
    expect(onBoard.mock.calls).toEqual([[{ version: 4, snapshot, ended: false }], [{ version: 5, snapshot, ended: true }]])
    expect(onGone).not.toHaveBeenCalled()
  })
})

describe('followStack: reading the stack (T12.5)', () => {
  it('with readNow (the page opened with a saved key) it reads at once, before the channel connects', async () => {
    follow({ readNow: true })
    await flush()
    expect(getLiveStack).toHaveBeenCalledTimes(1)
    expect(getLiveStack).toHaveBeenCalledWith('CODE1')
    expect(onBoard).toHaveBeenCalledTimes(1)
    expect(onBoard.mock.calls[0][0]).toMatchObject({ version: 3, snapshot, ended: false })
  })

  it('without it, nothing is read before the channel connects', async () => {
    follow()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(getLiveStack).not.toHaveBeenCalled()
    expect(onBoard).not.toHaveBeenCalled()
  })

  it('reads each time the channel connects, so a board published before that isn’t missed', async () => {
    const h = follow()
    h.onStatus('SUBSCRIBED')
    await flush()
    expect(versions()).toEqual([3])
    getLiveStack.mockResolvedValue(view(7, true))
    h.onStatus('CLOSED')
    h.onStatus('SUBSCRIBED')
    await flush()
    expect(versions().at(-1)).toBe(7)
    expect(onBoard.mock.calls.at(-1)![0]).toMatchObject({ version: 7, ended: true })
  })

  it('doesn’t poll while the channel is up', async () => {
    const h = follow()
    h.onStatus('SUBSCRIBED')
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(getLiveStack).toHaveBeenCalledTimes(1)
  })
})

describe('followStack: while the channel is down (T12.5)', () => {
  it('its interval is the players’ phones’ own: 15 seconds', () => {
    expect(POLL_MS).toBe(15_000)
  })

  it.each(DOWN)('%s: reads the stack every 15 s, and hands each board on', async (status) => {
    const h = follow()
    h.onStatus(status)
    await vi.advanceTimersByTimeAsync(15_000)
    const first = getLiveStack.mock.calls.length
    expect(first).toBeGreaterThanOrEqual(1)
    getLiveStack.mockResolvedValue(view(8))
    await vi.advanceTimersByTimeAsync(14_999)
    expect(getLiveStack).toHaveBeenCalledTimes(first)
    await vi.advanceTimersByTimeAsync(1)
    expect(getLiveStack).toHaveBeenCalledTimes(first + 1)
    expect(versions().at(-1)).toBe(8)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(getLiveStack).toHaveBeenCalledTimes(first + 3)
  })

  it('two bad statuses in a row don’t double the reads', async () => {
    const h = follow()
    h.onStatus('CHANNEL_ERROR')
    h.onStatus('CLOSED')
    h.onStatus('TIMED_OUT')
    await vi.advanceTimersByTimeAsync(15_000)
    const first = getLiveStack.mock.calls.length
    await vi.advanceTimersByTimeAsync(45_000)
    expect(getLiveStack).toHaveBeenCalledTimes(first + 3)
  })

  it('stops polling once the channel is back, after the read that catches up', async () => {
    const h = follow()
    h.onStatus('CHANNEL_ERROR')
    await vi.advanceTimersByTimeAsync(20_000)
    const before = getLiveStack.mock.calls.length
    h.onStatus('SUBSCRIBED')
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(getLiveStack).toHaveBeenCalledTimes(before + 1)
  })

  it('a broadcast that still gets through is handed on', () => {
    const h = follow()
    h.onStatus('CHANNEL_ERROR')
    h.onSnapshot({ version: 4, snapshot, ended: false })
    expect(versions()).toEqual([4])
  })
})

describe('followStack: a read that fails, or finds nothing (T12.5)', () => {
  it.each([
    ['a LiveError', () => Promise.reject(new LiveError('unknown'))],
    ['a network failure', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('%s reports nothing, and the reads go on', async (_label, fail) => {
    getLiveStack.mockImplementation(fail)
    const h = follow({ readNow: true })
    h.onStatus('CHANNEL_ERROR')
    await vi.advanceTimersByTimeAsync(15_000)
    expect(onBoard).not.toHaveBeenCalled()
    expect(onGone).not.toHaveBeenCalled()
    getLiveStack.mockImplementation(() => Promise.resolve(view(5)))
    await vi.advanceTimersByTimeAsync(15_000)
    expect(versions()).toEqual([5])
  })

  it('a stack that no longer exists is onGone, not a board', async () => {
    getLiveStack.mockResolvedValue(null)
    follow({ readNow: true })
    await flush()
    expect(onGone).toHaveBeenCalled()
    expect(onBoard).not.toHaveBeenCalled()
  })
})

describe('followStack: stopping (T12.5)', () => {
  it('leaves the channel, and reads no more', async () => {
    const h = follow({ readNow: true })
    h.onStatus('CLOSED')
    await flush()
    const reads = getLiveStack.mock.calls.length
    stop!()
    expect(leave).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(getLiveStack).toHaveBeenCalledTimes(reads)
  })

  it.each<[string, LiveStackView | null]>([
    ['a board', view(9)],
    ['no stack', null],
  ])('a read still on its way when it stops (%s) reports nothing', async (_label, found) => {
    let answer: (v: LiveStackView | null) => void = () => {}
    getLiveStack.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    follow({ readNow: true })
    stop!()
    answer(found)
    await flush()
    expect(onBoard).not.toHaveBeenCalled()
    expect(onGone).not.toHaveBeenCalled()
  })
})
