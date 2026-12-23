// T10.6a Players' live view: the picked name, kept on this phone for this live link (TASKS.md Milestone 10, T10.6a).
// Do: "The name is kept on that phone for that live link only (`localStorage`, by player id …)". Acceptance: "two stacks
// on one phone, storage blocked".
// Plan names, in src/features/stack/live/myName.ts: `loadMyName(code)` (a player id or null), `saveMyName(code, playerId)`,
// `clearMyName(code)`, under `MY_NAME_STORAGE_KEY` = `plotline.paddle-stack.me`, the last 10 links. With storage blocked
// nothing throws and the name lasts for the visit.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STACK_STORAGE_KEY } from '../storage'
import { LIVE_KEY_STORAGE_KEY } from './liveKey'

// Node 25's own (file-less) `localStorage` global shadows jsdom's in this test environment and has no methods,
// so each test gets a fresh in-memory Storage on both `globalThis` and `window`.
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

let storage: MemoryStorage
const refuse = () => {
  throw new DOMException('The operation is insecure.', 'SecurityError')
}
const useStorage = (value: unknown) => {
  vi.stubGlobal('localStorage', value)
  Object.defineProperty(window, 'localStorage', { value, configurable: true })
}

/** A visit: the page's code loaded afresh, so nothing is left in memory from the one before. */
async function visit() {
  vi.resetModules()
  return import('./myName')
}

beforeEach(() => {
  storage = new MemoryStorage()
  useStorage(storage)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the name store (T10.6a)', () => {
  it('uses its own key, apart from the session and the live key', async () => {
    const { MY_NAME_STORAGE_KEY } = await visit()
    expect(MY_NAME_STORAGE_KEY).toBe('plotline.paddle-stack.me')
    expect([STACK_STORAGE_KEY, LIVE_KEY_STORAGE_KEY]).not.toContain(MY_NAME_STORAGE_KEY)
  })

  it('has no name for a link nobody picked one on', async () => {
    const { loadMyName } = await visit()
    expect(loadMyName('CODE-A')).toBeNull()
  })

  it('keeps the player id for the next visit, under its key', async () => {
    const first = await visit()
    first.saveMyName('CODE-A', 'p5')
    expect(first.loadMyName('CODE-A')).toBe('p5')
    expect(storage.getItem(first.MY_NAME_STORAGE_KEY)).toContain('p5')
    const next = await visit()
    expect(next.loadMyName('CODE-A')).toBe('p5')
  })

  it('two stacks on one phone: each link has its own name', async () => {
    const { saveMyName, clearMyName } = await visit()
    saveMyName('CODE-A', 'p5')
    saveMyName('CODE-B', 'p2')
    const next = await visit()
    expect(next.loadMyName('CODE-A')).toBe('p5')
    expect(next.loadMyName('CODE-B')).toBe('p2')
    expect(next.loadMyName('CODE-C')).toBeNull()
    clearMyName('CODE-A')
    const last = await visit()
    expect(last.loadMyName('CODE-A')).toBeNull()
    expect(last.loadMyName('CODE-B')).toBe('p2')
  })

  it('a new name on the same link replaces the old one; clearing drops it', async () => {
    const { saveMyName, loadMyName, clearMyName } = await visit()
    saveMyName('CODE-A', 'p5')
    saveMyName('CODE-A', 'p6')
    expect(loadMyName('CODE-A')).toBe('p6')
    clearMyName('CODE-A')
    expect(loadMyName('CODE-A')).toBeNull()
    clearMyName('CODE-A')
    expect(loadMyName('CODE-A')).toBeNull()
  })

  it('keeps the last 10 links: the 11th pushes out the first', async () => {
    const { saveMyName } = await visit()
    for (let i = 1; i <= 10; i++) saveMyName(`CODE-${i}`, `p${i}`)
    const ten = await visit()
    for (let i = 1; i <= 10; i++) expect(ten.loadMyName(`CODE-${i}`), `link ${i} of 10`).toBe(`p${i}`)
    ten.saveMyName('CODE-11', 'p11')
    const after = await visit()
    expect(after.loadMyName('CODE-1')).toBeNull()
    for (let i = 2; i <= 11; i++) expect(after.loadMyName(`CODE-${i}`), `link ${i} of 11`).toBe(`p${i}`)
  })

  it('leaves the saved session and the live key alone', async () => {
    storage.setItem(STACK_STORAGE_KEY, 'the session')
    storage.setItem(LIVE_KEY_STORAGE_KEY, 'the live key')
    const { saveMyName, clearMyName } = await visit()
    saveMyName('CODE-A', 'p5')
    clearMyName('CODE-A')
    expect(storage.getItem(STACK_STORAGE_KEY)).toBe('the session')
    expect(storage.getItem(LIVE_KEY_STORAGE_KEY)).toBe('the live key')
  })

  it.each(['{not json', 'null', '[]', '"abc"', '42', '{"CODE-A":7}', '{"CODE-A":null}', '[null,7,"x"]'])(
    'a damaged value (%s) reads as no name, and a new one can still be kept',
    async (raw) => {
      storage.setItem('plotline.paddle-stack.me', raw)
      const { loadMyName, saveMyName } = await visit()
      expect(loadMyName('CODE-A')).toBeNull()
      saveMyName('CODE-A', 'p5')
      const next = await visit()
      expect(next.loadMyName('CODE-A')).toBe('p5')
    },
  )
})

describe('the name store with storage blocked (T10.6a)', () => {
  const blocks: [string, () => void][] = [
    ['every call refused', () => useStorage({ getItem: refuse, setItem: refuse, removeItem: refuse })],
    ['no storage at all', () => useStorage(undefined)],
    [
      'reaching for it refused',
      () => {
        for (const on of [globalThis, window]) Object.defineProperty(on, 'localStorage', { get: refuse, configurable: true })
      },
    ],
    ['full: reads work, writes are refused', () => useStorage({ getItem: () => null, setItem: refuse, removeItem: () => {} })],
  ]

  it.each(blocks)('%s: nothing throws, and the name lasts for the visit', async (_label, block) => {
    block()
    const { loadMyName, saveMyName, clearMyName } = await visit()
    expect(loadMyName('CODE-A')).toBeNull()
    expect(() => saveMyName('CODE-A', 'p5')).not.toThrow()
    expect(() => saveMyName('CODE-B', 'p2')).not.toThrow()
    expect(loadMyName('CODE-A')).toBe('p5')
    expect(loadMyName('CODE-B')).toBe('p2')
    expect(() => clearMyName('CODE-A')).not.toThrow()
    expect(loadMyName('CODE-A')).toBeNull()
    expect(loadMyName('CODE-B')).toBe('p2')
    const next = await visit()
    expect(next.loadMyName('CODE-B')).toBeNull()
  })
})
