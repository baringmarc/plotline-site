// T12.6, beside the test-writer's: which reason wins when more than one thing is wrong with a co-host link, and a board
// this page can't read at all.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSession, fillCourts, serialize } from '../engine'
import { LiveError, type LiveStackView } from './api'
import { openCohostLink, type Opened } from './cohostLink'
import { buildSnapshot } from './snapshot'

const checkLiveKey = vi.fn()
const getLiveStack = vi.fn()
vi.mock('./api', async () => ({
  ...(await vi.importActual<typeof import('./api')>('./api')),
  checkLiveKey: (...a: unknown[]) => checkLiveKey(...a),
  getLiveStack: (...a: unknown[]) => getLiveStack(...a),
}))

const link = { code: 'CODE', secret: 'SECRET' }
const session = fillCourts(createSession({ format: 'fair', courts: 1, title: 'Friday', names: ['Ana', 'Ben', 'Cy', 'Dee'] }))
const view = (over: Partial<LiveStackView> = {}): LiveStackView => ({
  title: 'Friday',
  courts: 1,
  snapshot: buildSnapshot(session),
  version: 3,
  ended: false,
  expiresAt: '2027-01-01T12:00:00Z',
  venue: null,
  ...over,
})

beforeEach(() => {
  checkLiveKey.mockReset().mockResolvedValue('ok')
  getLiveStack.mockReset().mockResolvedValue(view())
})

describe('openCohostLink (T12.6)', () => {
  it('a good link gives the board and the session behind it', async () => {
    const opened = (await openCohostLink(link)) as Opened
    expect(opened).toMatchObject({ link, view: { version: 3 } })
    expect(serialize(opened.session)).toBe(serialize(session))
  })

  it('a board from a newer page than this one can’t be run from here; the connection isn’t to blame', async () => {
    getLiveStack.mockRejectedValue(new LiveError('invalid_snapshot'))
    expect(await openCohostLink(link)).toBe('cannotHost')
  })

  it.each([
    ['a board it can’t read', () => getLiveStack.mockRejectedValue(new LiveError('invalid_snapshot'))],
    ['a board that isn’t whole', () => getLiveStack.mockResolvedValue(view({ snapshot: { ...buildSnapshot(session), save: undefined } }))],
    ['no board yet', () => getLiveStack.mockResolvedValue(view({ snapshot: null }))],
  ])('a wrong key is what it says, whatever else is wrong: %s', async (_label, given) => {
    given()
    checkLiveKey.mockResolvedValue('forbidden')
    expect(await openCohostLink(link)).toBe('bad')
  })

  it('an ended session is ended, also when its last board isn’t whole', async () => {
    getLiveStack.mockResolvedValue(view({ ended: true, snapshot: { ...buildSnapshot(session), save: undefined } }))
    checkLiveKey.mockResolvedValue('ended')
    expect(await openCohostLink(link)).toBe('ended')
  })
})
