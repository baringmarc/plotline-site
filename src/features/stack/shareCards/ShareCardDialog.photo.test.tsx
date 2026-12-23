// T8.7 Share cards: the dialog's own-photo path when things go wrong, and freeing the photo (reviewer round 2: the
// failure path when a photo won't load, and `releasePhoto` on replace and unmount, had no tests).
//
// Contract (ShareCardDialog.tsx with ./backgrounds mocked):
// - when `loadPhoto(file)` rejects, the `share.failed` alert shows and the card stays on the built-in background
//   (no photo choice, no darkness slider);
// - when a second photo replaces the first, `releasePhoto(first)` is called (and not the new one);
// - when the dialog unmounts, `releasePhoto(current)` is called.
//
// T10.7b (the card studio): the backgrounds and the photo are in the tab `share.tabs.court`. The file input is named
// `share.photoLabel` until there is a photo, then `share.photoChange`, beside the radio `share.photoChoice`. Acceptance:
// "photo then another background and back".
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore } from '../engine'
import type { Session } from '../types'
import { BACKGROUNDS, loadPhoto, releasePhoto } from './backgrounds'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import { ShareCardDialog } from './ShareCardDialog'

const mocks = vi.hoisted(() => ({
  blob: new Blob(['png'], { type: 'image/png' }),
  first: { width: 1200, height: 1600, tag: 'first-photo' },
  second: { width: 1600, height: 1200, tag: 'second-photo' },
}))

vi.mock('./drawCard', () => ({
  drawPlayerCard: vi.fn(() => Promise.resolve(mocks.blob)),
  drawGroupCard: vi.fn(() => Promise.resolve(mocks.blob)),
}))

vi.mock('../shareImage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shareImage')>()
  return { ...actual, saveImages: vi.fn(), shareOrDownloadMany: vi.fn(() => Promise.resolve('shared' as const)) }
})

vi.mock('./backgrounds', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./backgrounds')>()
  return { ...actual, loadPhoto: vi.fn(), releasePhoto: vi.fn() }
})

const { share } = paddleStack
const first = mocks.first as unknown as CanvasImageSource
const second = mocks.second as unknown as CanvasImageSource

function played(): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Andrew', 'Maria', 'Juan', 'Jose', 'Ana', 'Ben'], title: 'Saturday open play' }))
  for (const [a, b] of [
    [11, 5],
    [7, 11],
  ]) {
    const g = s.games.find((x) => x.status === 'playing')!
    s = fillCourts(recordScore(s, g.id, a, b))
  }
  return s
}

const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const dialog = () => screen.getByRole('dialog', { name: share.dialogTitle })
const lastCall = <T extends (...args: never[]) => unknown>(fn: T) => {
  const calls = vi.mocked(fn).mock.calls
  return calls[calls.length - 1] as Parameters<T>
}
type User = ReturnType<typeof userEvent.setup>
const openCourt = (user: User) => user.click(within(dialog()).getByRole('tab', { name: share.tabs.court }))
/** Picks a photo on the Court tab, the first one or another. */
async function upload(user: User, photo: File, label = share.photoLabel) {
  await openCourt(user)
  await user.upload(within(dialog()).getByLabelText(label), photo)
}
const file = (name = 'court.jpg') => new File(['jpeg-bytes'], name, { type: 'image/jpeg' })

beforeEach(() => {
  let n = 0
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => `blob:http://localhost/card-${++n}`), configurable: true, writable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true })
  vi.mocked(drawPlayerCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(drawGroupCard).mockImplementation(() => Promise.resolve(mocks.blob))
  // Reset, not just clear: the last test's unmount (Testing Library cleanup) may release its photo after afterEach ran,
  // and a leftover mockResolvedValueOnce must not leak into the next test.
  vi.mocked(loadPhoto).mockReset().mockImplementation(() => Promise.resolve(first))
  vi.mocked(releasePhoto).mockReset().mockImplementation(() => {})
})
afterEach(() => {
  vi.clearAllMocks()
})

describe('ShareCardDialog: a photo that won’t load', () => {
  it('shows the failure alert and keeps the built-in background when loadPhoto rejects', async () => {
    const user = userEvent.setup()
    vi.mocked(loadPhoto).mockRejectedValue(new DOMException('The source image cannot be decoded.', 'EncodingError'))
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument()

    const bad = file('court.heic')
    await upload(user, bad)
    await waitFor(() => expect(loadPhoto).toHaveBeenCalledWith(bad))

    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(share.failed)
    const bgs = within(dialog()).getByRole('radiogroup', { name: share.backgroundLabel })
    expect(within(bgs).getByRole('radio', { name: BACKGROUNDS[0].label })).toBeChecked()
    expect(within(bgs).queryByRole('radio', { name: share.photoChoice })).not.toBeInTheDocument()
    expect(within(dialog()).queryByRole('slider', { name: share.darknessLabel })).not.toBeInTheDocument()
    for (const [, opts] of vi.mocked(drawPlayerCard).mock.calls) {
      expect(opts.background).toEqual({ kind: 'builtin', id: BACKGROUNDS[0].id })
    }
    expect(releasePhoto).not.toHaveBeenCalled()
  })

  it('keeps a built-in background picked before the failed photo', async () => {
    const user = userEvent.setup()
    vi.mocked(loadPhoto).mockRejectedValue(new Error('unsupported'))
    const s = played()
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    await openCourt(user)
    await user.click(within(dialog()).getByRole('radio', { name: BACKGROUNDS[2].label }))
    await waitFor(() => expect(lastCall(drawGroupCard)[1].background).toEqual({ kind: 'builtin', id: BACKGROUNDS[2].id }))
    await upload(user, file())
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(share.failed)
    expect(within(dialog()).getByRole('radio', { name: BACKGROUNDS[2].label })).toBeChecked()
    expect(lastCall(drawGroupCard)[1].background).toEqual({ kind: 'builtin', id: BACKGROUNDS[2].id })
  })
})

describe('ShareCardDialog: a photo, another background and back (T10.7b)', () => {
  it.each(['player', 'standings'])('keeps the photo and its darkness while a court is picked, on the %s card', async (card) => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} playerId={card === 'player' ? idOf(s, 'Andrew') : undefined} onClose={() => {}} />)
    const lastOpts = () => (card === 'player' ? lastCall(drawPlayerCard)[1] : lastCall(drawGroupCard)[1])
    const radio = (name: string) => within(within(dialog()).getByRole('radiogroup', { name: share.backgroundLabel })).getByRole('radio', { name })
    await openCourt(user)
    // Nothing to go back to yet.
    expect(within(dialog()).getByLabelText(share.photoLabel)).toHaveAttribute('type', 'file')
    expect(within(dialog()).queryByLabelText(share.photoChange)).toBeNull()
    expect(within(dialog()).queryByRole('radio', { name: share.photoChoice })).toBeNull()

    await upload(user, file())
    await waitFor(() => expect(lastOpts().background).toEqual({ kind: 'photo', image: first }))
    expect(radio(share.photoChoice)).toBeChecked()
    expect(within(dialog()).getByLabelText(share.photoChange)).toHaveAttribute('type', 'file')
    expect(within(dialog()).queryByLabelText(share.photoLabel)).toBeNull()
    expect(within(dialog()).getByText(share.photoNote)).toBeInTheDocument()
    fireEvent.change(within(dialog()).getByRole('slider', { name: share.darknessLabel }), { target: { value: '80' } })

    await user.click(radio(BACKGROUNDS[1].label))
    await waitFor(() => expect(lastOpts().background).toEqual({ kind: 'builtin', id: BACKGROUNDS[1].id }))
    expect(radio(share.photoChoice)).not.toBeChecked()
    expect(within(dialog()).queryByRole('slider', { name: share.darknessLabel }), 'nothing to darken').toBeNull()
    expect(releasePhoto).not.toHaveBeenCalled()

    await user.click(radio(share.photoChoice))
    await waitFor(() => expect(lastOpts()).toMatchObject({ background: { kind: 'photo', image: first }, darkness: 80 }))
    expect(within(dialog()).getByRole('slider', { name: share.darknessLabel })).toHaveValue('80')
    expect(loadPhoto, 'read once').toHaveBeenCalledTimes(1)
  })

  it('a second photo that won’t load leaves the first one on the card', async () => {
    const user = userEvent.setup()
    vi.mocked(loadPhoto).mockResolvedValueOnce(first).mockRejectedValueOnce(new Error('unsupported'))
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await upload(user, file())
    await waitFor(() => expect(lastCall(drawPlayerCard)[1].background).toEqual({ kind: 'photo', image: first }))
    await upload(user, file('live.heic'), share.photoChange)
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(share.failed)
    expect(within(dialog()).getByRole('radio', { name: share.photoChoice })).toBeChecked()
    expect(lastCall(drawPlayerCard)[1].background).toEqual({ kind: 'photo', image: first })
    expect(releasePhoto).not.toHaveBeenCalled()
  })
})

describe('ShareCardDialog: freeing the decoded photo', () => {
  it('releases the first photo when a second one replaces it, and not the new one', async () => {
    const user = userEvent.setup()
    vi.mocked(loadPhoto).mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)

    await upload(user, file('one.jpg'))
    await waitFor(() => expect(lastCall(drawPlayerCard)[1].background).toEqual({ kind: 'photo', image: first }))
    expect(releasePhoto).not.toHaveBeenCalled()

    await upload(user, file('two.jpg'), share.photoChange)
    await waitFor(() => expect(lastCall(drawPlayerCard)[1].background).toEqual({ kind: 'photo', image: second }))
    expect(releasePhoto).toHaveBeenCalledTimes(1)
    expect(releasePhoto).toHaveBeenCalledWith(first)
    expect(releasePhoto).not.toHaveBeenCalledWith(second)
  })

  it('releases the current photo when the dialog unmounts', async () => {
    const user = userEvent.setup()
    const s = played()
    const { unmount } = render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await upload(user, file())
    await waitFor(() => expect(lastCall(drawPlayerCard)[1].background).toEqual({ kind: 'photo', image: first }))
    expect(releasePhoto).not.toHaveBeenCalled()
    unmount()
    expect(releasePhoto).toHaveBeenCalledTimes(1)
    expect(releasePhoto).toHaveBeenCalledWith(first)
  })

  it('releases both photos over a replace then an unmount, each once', async () => {
    const user = userEvent.setup()
    vi.mocked(loadPhoto).mockResolvedValueOnce(first).mockResolvedValueOnce(second)
    const s = played()
    const { unmount } = render(<ShareCardDialog session={s} onClose={() => {}} />)
    await upload(user, file('one.jpg'))
    await waitFor(() => expect(lastCall(drawGroupCard)[1].background).toEqual({ kind: 'photo', image: first }))
    await upload(user, file('two.jpg'), share.photoChange)
    await waitFor(() => expect(lastCall(drawGroupCard)[1].background).toEqual({ kind: 'photo', image: second }))
    unmount()
    expect(vi.mocked(releasePhoto).mock.calls).toEqual([[first], [second]])
  })

  it('releases nothing on unmount when no photo was picked', async () => {
    const s = played()
    const { unmount } = render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    unmount()
    expect(releasePhoto).not.toHaveBeenCalled()
  })
})
