// T10.3b `useWide()` (TASKS.md Milestone 10): whether the board shows everything at once or in tabs.
// Plan: "`window.matchMedia('(min-width: 900px)')`, following its `change` event; `true` when the browser has no
// `matchMedia`".
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useWide } from './useWide'

const WIDE = '(min-width: 900px)'

/** A `matchMedia` whose answer to the board's question can change, telling its `change` listeners. */
function fakeMedia(wide: boolean) {
  const listeners = new Set<(e: { matches: boolean; media: string }) => void>()
  const state = { wide }
  const matchMedia = vi.fn((query: string) => ({
    media: query,
    get matches() {
      return query === WIDE && state.wide
    },
    addEventListener: (type: string, fn: (e: { matches: boolean; media: string }) => void) => void (type === 'change' && listeners.add(fn)),
    removeEventListener: (_type: string, fn: (e: { matches: boolean; media: string }) => void) => void listeners.delete(fn),
  }))
  vi.stubGlobal('matchMedia', matchMedia)
  return {
    listeners,
    matchMedia,
    set(next: boolean) {
      state.wide = next
      act(() => [...listeners].forEach((fn) => fn({ matches: next, media: WIDE })))
    },
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useWide (T10.3b)', () => {
  it.each([true, false])('gives what the 900 px question answers: %s', (wide) => {
    const media = fakeMedia(wide)
    const { result } = renderHook(() => useWide())
    expect(result.current).toBe(wide)
    expect(media.matchMedia).toHaveBeenCalledWith(WIDE)
  })

  it('follows the window: a phone turned sideways, a laptop window made narrow', () => {
    const media = fakeMedia(false)
    const { result } = renderHook(() => useWide())
    media.set(true)
    expect(result.current).toBe(true)
    media.set(false)
    expect(result.current).toBe(false)
  })

  it('stops listening when the board goes', () => {
    const media = fakeMedia(true)
    const { unmount } = renderHook(() => useWide())
    expect(media.listeners.size).toBeGreaterThan(0)
    unmount()
    expect(media.listeners.size).toBe(0)
  })

  it('is wide in a browser with no matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined)
    const { result } = renderHook(() => useWide())
    expect(result.current).toBe(true)
  })
})
