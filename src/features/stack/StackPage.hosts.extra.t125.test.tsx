// T12.5, found in review: with Voice on, a player replaced by another host is called out, whatever this device showed
// before, and that host's undo of it is not (SPEC §4 "Several hosts": "so is a player replaced. An undo made elsewhere
// isn't"). The live API and the voice are
// mocked; the page, the hook and the publisher are the real ones.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, replacePlayer, serialize } from './engine'
import { LiveError, type LiveBroadcast, type LiveHandlers } from './live/api'
import { saveLiveKey } from './live/liveKey'
import { buildSnapshot, readSnapshot } from './live/snapshot'
import { StackPage } from './StackPage'
import { loadStack, saveStack, saveVoicePref } from './storage'
import type { Session } from './types'
import { swapText } from './voice'

const channel = vi.hoisted(() => ({ handlers: null as LiveHandlers | null }))
vi.mock('./live/api', async () => ({
  ...(await vi.importActual<typeof import('./live/api')>('./live/api')),
  goLive: vi.fn(),
  // Another host is always first here, and the newest board comes on the channel only.
  publishLiveStack: vi.fn(() => Promise.reject(new LiveError('stale_version'))),
  getLiveStack: vi.fn(() => Promise.reject(new Error('Failed to fetch'))),
  subscribeLiveStack: (_code: string, handlers: LiveHandlers) => {
    channel.handlers = handlers
    return () => {}
  },
}))
const announce = vi.hoisted(() => vi.fn<(text: string) => boolean>(() => true))
vi.mock('./voice', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./voice')>()),
  canSpeak: () => true,
  announce,
  requestWakeLock: () => Promise.resolve(() => {}),
}))

const T0 = Date.parse('2026-12-30T20:00:00+08:00')
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal']
const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const replaces = (s: Session, out: string, comesIn: string, to: 'front' | 'out' = 'out') => replacePlayer(s, 'g1', idOf(s, out), idOf(s, comesIn), to)

let version = 4
/** Another host's board, as the channel brings it. */
const hears = (s: Session) =>
  act(async () => {
    const msg: LiveBroadcast = { version: ++version, snapshot: readSnapshot(JSON.parse(JSON.stringify(buildSnapshot(s))))!, ended: false }
    channel.handlers!.onSnapshot(msg)
    await Promise.resolve()
  })
async function openOn(session: Session) {
  version = 4
  saveStack({ session, ended: false })
  saveLiveKey({ code: 'CODE123', secret: 'SECRET456', version })
  saveVoicePref(true)
  render(
    <MemoryRouter initialEntries={['/paddle-stack']}>
      <StackPage />
    </MemoryRouter>,
  )
  await act(async () => {})
  announce.mockClear()
}
const said = () => announce.mock.calls.map(([text]) => text)
const start = () => fillCourts(createSession({ format: 'fair', courts: 1, names: NAMES }), T0)

beforeEach(() => {
  const items = new Map<string, string>()
  const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k) }
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
})
afterEach(() => vi.unstubAllGlobals())

describe('a replacement made and taken back by another host, with Voice on (T12.5)', () => {
  it('the replacement is called out once, its undo isn’t', async () => {
    const before = start()
    await openOn(before)
    const after = replaces(before, 'Ana', 'Eli')
    await hears(after)
    expect(said()).toEqual([swapText(1, ['Eli'], ['Ana'])])
    announce.mockClear()
    await hears(before)
    expect(serialize(loadStack()!.session)).toBe(serialize(before))
    expect(said()).toEqual([])
  })

  it('nor is the undo of a second replacement in the same game, or of a whole pair’s', async () => {
    const first = replaces(start(), 'Ana', 'Eli')
    await openOn(first)
    const second = replaces(first, 'Eli', 'Fay')
    await hears(second)
    expect(said()).toEqual([swapText(1, ['Fay'], ['Eli'])])
    announce.mockClear()
    await hears(first)
    expect(said()).toEqual([])
  })

  it('somebody put back in by hand is a replacement like any other', async () => {
    const after = replaces(start(), 'Ana', 'Eli', 'front')
    await openOn(after)
    await hears(replaces(after, 'Eli', 'Ana'))
    expect(said()).toEqual([swapText(1, ['Ana'], ['Eli'])])
  })

  it('both hosts replace the same player, theirs first: who is on court now is called out', async () => {
    const { board } = paddleStack
    const base = start()
    await openOn(base)
    fireEvent.click(screen.getByRole('button', { name: board.courtOptions(1) }))
    fireEvent.click(within(screen.getByRole('dialog', { name: board.courtMenu(1) })).getByRole('button', { name: board.replaceOpen }))
    fireEvent.click(within(screen.getByRole('dialog', { name: board.courtMenu(1) })).getByRole('button', { name: 'Ana' }))
    const dialog = within(screen.getByRole('dialog', { name: board.replaceTitle(['Ana']) }))
    fireEvent.change(dialog.getByLabelText(board.replaceIn), { target: { value: idOf(base, 'Fay') } })
    fireEvent.click(dialog.getByRole('button', { name: board.replaceTimeOut }))
    expect(said()).toEqual([swapText(1, ['Fay'], ['Ana'])])
    // Ours is refused before their board comes.
    await act(() => new Promise((r) => setTimeout(r, 20)))
    await hears(replaces(base, 'Ana', 'Eli'))
    expect(said()).toEqual([swapText(1, ['Fay'], ['Ana']), swapText(1, ['Eli'], ['Fay'])])
    expect(screen.getByText(board.notKept(1))).toBeInTheDocument()
  })

  it('a replacement taken back and another one made, heard of together: the new one is called out', async () => {
    const base = start()
    await openOn(replaces(base, 'Ana', 'Eli'))
    await hears(replaces(base, 'Ana', 'Fay'))
    expect(said()).toEqual([swapText(1, ['Fay'], ['Eli'])])
  })

  it('two players of one game replaced, one of them taken back while the other stays: nothing is said', async () => {
    const one = replaces(start(), 'Ana', 'Eli')
    await openOn(replaces(one, 'Ben', 'Fay'))
    await hears(one)
    expect(said()).toEqual([])
  })

  it('a pair replaced by a pair is called out, its undo isn’t', async () => {
    const pairs = fillCourts(createSession({ format: 'fair', courts: 1, pairs: [['Ana', 'Ben'], ['Cy', 'Dee'], ['Eli', 'Fay']] }), T0)
    await openOn(pairs)
    const g = pairs.games[0]
    const off = g.teamA.map((id) => pairs.players.find((p) => p.id === id)!.name)
    const after = replacePlayer(pairs, 'g1', g.teamA[0], undefined, 'out')
    await hears(after)
    expect(said()).toEqual([swapText(1, ['Eli', 'Fay'], off)])
    announce.mockClear()
    await hears(pairs)
    expect(said()).toEqual([])
  })
})
