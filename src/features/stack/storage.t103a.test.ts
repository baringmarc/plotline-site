// T10.3a "Playing to" is kept with the stack (TASKS.md Milestone 10).
// Do: "'Playing to' 11, 15 or 21 is remembered for the session (11 at first)".
// Plan name: `StackState.target?: 11 | 15 | 21`: "storage, next to the session, not in it: 11 for a new session, kept
// through a reload, a bad stored value ignored, not an undo step, not published". What the board does with it is in
// StackPage.score.t103a.test.tsx.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSession, fillCourts, serialize } from './engine'
import { STACK_STORAGE_KEY, loadStack, saveStack } from './storage'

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
})

const session = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'] }))

describe('the target in the saved stack (T10.3a)', () => {
  it.each([11, 15, 21] as const)('%i is saved and loaded with the session', (target) => {
    expect(saveStack({ session, ended: false, target })).toBe(true)
    expect(loadStack()).toEqual({ session, ended: false, target })
  })

  it('is next to the session, not in it', () => {
    saveStack({ session, ended: false, target: 15 })
    const raw = JSON.parse(localStorage.getItem(STACK_STORAGE_KEY)!) as Record<string, unknown>
    expect(raw.target).toBe(15)
    expect(raw.session).toBe(serialize(session))
  })

  it.each([12, 0, -11, 11.5, '15', null, true, [21], { target: 15 }])('a bad stored value (%j) is ignored, and the stack still loads', (target) => {
    // A good value is read from the same place, so ignoring the bad one means something.
    const store = (value: unknown) =>
      localStorage.setItem(STACK_STORAGE_KEY, JSON.stringify({ ended: false, session: serialize(session), target: value }))
    store(21)
    expect(loadStack()!.target).toBe(21)
    store(target)
    expect(loadStack()).toEqual({ session, ended: false })
  })
})
