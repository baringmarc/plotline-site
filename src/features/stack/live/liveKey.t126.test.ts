// T12.6 The live key remembers that it came from a co-host link (TASKS.md Milestone 12: "the header says the device is a
// co-host's", after a reload too). Name from the approved plan: `LiveKey` gets `cohost?: true`, saved and loaded with the
// key; an old save, or a bad value, loads without it. Storage can be missing or throw: nothing here throws.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LIVE_KEY_STORAGE_KEY, loadLiveKey, saveLiveKey, type LiveKey } from './liveKey'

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

const BASE = { code: 'CODE123', secret: 'SECRET456', version: 7 }

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('a co-host’s live key (T12.6)', () => {
  it('is saved and loaded as a co-host’s', () => {
    const key: LiveKey = { ...BASE, cohost: true }
    expect(saveLiveKey(key)).toBe(true)
    expect(loadLiveKey()).toEqual(key)
    expect(loadLiveKey()!.cohost).toBe(true)
  })

  it('keeps the venue beside it', () => {
    const key: LiveKey = { ...BASE, cohost: true, venue: { name: 'Claudex Courts', logoPath: null } }
    saveLiveKey(key)
    expect(loadLiveKey()).toEqual(key)
  })

  it('the organizer’s key, and one saved before co-hosts, load without it', () => {
    saveLiveKey(BASE)
    expect(loadLiveKey()).toEqual(BASE)
    expect(loadLiveKey()).not.toHaveProperty('cohost')
  })

  it.each([
    ['false', false],
    ['the text "true"', 'true'],
    ['1', 1],
    ['null', null],
    ['an object', {}],
  ])('a bad value (%s) is dropped and the key still loads', (_label, cohost) => {
    localStorage.setItem(LIVE_KEY_STORAGE_KEY, JSON.stringify({ ...BASE, cohost }))
    expect(loadLiveKey()).toEqual(BASE)
    expect(loadLiveKey()).not.toHaveProperty('cohost')
  })
})
