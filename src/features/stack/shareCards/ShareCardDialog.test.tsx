// T8.7 Share cards: the preview dialog (TASKS.md T8.7: "A preview before sharing; shared as a file where the browser
// can, otherwise downloaded"; backgrounds built in or the organizer's own photo "with a darkness slider …; the photo
// never leaves the device"). Plan gate, SPEC §6 "T8.7 plan gate" (2026-11-18): story or post, picked in the preview.
//
// Structure the tests rely on (the plan's names; copy keys picked here, see the report):
// - `ShareCardDialog({ session, playerId?, onClose })`: a `dialog` named `share.dialogTitle`; playerId absent is the
//   group card;
// - a preview `img` named `share.previewAlt` whose src is `URL.createObjectURL(<the drawn blob>)`;
// - a radio group `share.sizeLabel` with radios `share.sizes.story` (checked first) and `share.sizes.post`;
// - a radio group `share.backgroundLabel` with one radio per `BACKGROUNDS` label (the first checked first);
// - a file input labelled `share.photoLabel` (accept image/*); the picked file is decoded by
//   `loadPhoto(file)` from `./backgrounds` (mocked here) into `{ kind: 'photo', image }`;
// - a slider named `share.darknessLabel` (0–100, starts at `DEFAULT_DARKNESS`) once a photo is picked;
// - a button `share.shareButton` → `shareOrDownload(blob, share.playerFileName(player.name))` or
//   `shareOrDownload(blob, share.groupFileName)`; a failed draw or share shows `share.failed` (role alert), a cancel
//   shows nothing; a button `share.close` calls `onClose`.
// Every redraw calls `drawPlayerCard(playerCardData(session, playerId, { date }), { size, background, darkness })` or
// `drawGroupCard(page, { size, background, darkness })` for each page of `groupCardPages(session, { date, size })`.
//
// T9.1 (TASKS.md Milestone 9; SPEC §6 2026-12-07): the group card shows every player; past two full columns the list
// goes on to a second image (third, …), "all shared together (the share sheet with several files where the browser
// can, otherwise one download each)". Plan names: the preview shows every image (`img` named `share.previewAlt` for a
// single image; `share.pageAlt(n, of)` for each image when there are several); Share calls
// `shareOrDownloadMany(files)` with `{ blob, fileName }` per image in order, the file name `share.groupFileName` for one
// image and `share.groupPageFileName(n)` for several. The player card is unchanged (one image, `shareOrDownload`).
//
// T10.7a (TASKS.md Milestone 10): the group card is drawn in the picked font (`opts.font`, Stadium first; the radios are
// in ShareCardDialog.layout.test.tsx), and its first image holds a podium and fewer rows, so the player counts here are
// worked out from `groupPageCapacity(size, podium)`.
//
// T10.7b (the card studio, TASKS.md Milestone 10) moved the controls and split the button in two, so the lines above are
// now: the sizes at the top; the backgrounds and the photo in the tab `share.tabs.court`; Share calls
// `shareOrDownloadMany([{ blob, fileName }])` for a player's card too, beside `share.saveButton` (`saveImages`); both are
// off until a card is drawn; Close is the board's `Sheet`'s. The tabs, Save, the Sticker and the way out are in
// ShareCardDialog.studio.t107b.test.tsx.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore } from '../engine'
import { saveImages, shareOrDownloadMany } from '../shareImage'
import type { Session } from '../types'
import { BACKGROUNDS, DEFAULT_DARKNESS, loadPhoto } from './backgrounds'
import { groupCardPages, groupPageCapacity, playerCardData, type CardSize, type GroupCardData } from './cardData'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import { ShareCardDialog } from './ShareCardDialog'

const mocks = vi.hoisted(() => ({
  blob: new Blob(['png'], { type: 'image/png' }),
  image: { width: 1200, height: 1600, naturalWidth: 1200, naturalHeight: 1600, tag: 'decoded-photo' },
}))

vi.mock('./drawCard', () => ({
  drawPlayerCard: vi.fn(() => Promise.resolve(mocks.blob)),
  drawGroupCard: vi.fn(() => Promise.resolve(mocks.blob)),
}))

vi.mock('../shareImage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shareImage')>()
  return {
    ...actual,
    saveImages: vi.fn(),
    shareOrDownloadMany: vi.fn(() => Promise.resolve('shared' as const)),
  }
})

vi.mock('./backgrounds', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./backgrounds')>()
  return { ...actual, loadPhoto: vi.fn(() => Promise.resolve(mocks.image as unknown as CanvasImageSource)) }
})

const { share } = paddleStack

/** Six players, three scored games on one court, titled. */
function played(title = 'Saturday open play'): Session {
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Andrew', 'Maria', 'Juan', 'Jose', 'Ana', 'Ben'], title }))
  for (const [a, b] of [
    [11, 5],
    [7, 11],
    [11, 9],
  ]) {
    const g = s.games.find((x) => x.status === 'playing')!
    s = fillCourts(recordScore(s, g.id, a, b))
  }
  return s
}

const idOf = (s: Session, name: string) => s.players.find((p) => p.name === name)!.id
const dialog = () => screen.getByRole('dialog', { name: share.dialogTitle })
type User = ReturnType<typeof userEvent.setup>
/** Opens the studio's Court tab: the backgrounds and the photo (T10.7b). */
const openCourt = (user: User) => user.click(within(dialog()).getByRole('tab', { name: share.tabs.court }))
async function uploadPhoto(user: User, file: File) {
  await openCourt(user)
  await user.upload(within(dialog()).getByLabelText(share.photoLabel), file)
}
/** Presses Share, once a card is drawn. */
async function pressShare(user: User) {
  const button = within(dialog()).getByRole('button', { name: share.shareButton })
  await waitFor(() => expect(button).toBeEnabled())
  await user.click(button)
}
const lastCall = <T extends (...args: never[]) => unknown>(fn: T) => {
  const calls = vi.mocked(fn).mock.calls
  return calls[calls.length - 1] as Parameters<T>
}

let urls: string[]
beforeEach(() => {
  urls = []
  let n = 0
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => {
      const url = `blob:http://localhost/card-${++n}`
      urls.push(url)
      return url
    }),
    configurable: true,
    writable: true,
  })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true })
  vi.mocked(drawPlayerCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(drawGroupCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(shareOrDownloadMany).mockImplementation(() => Promise.resolve('shared'))
  vi.mocked(loadPhoto).mockImplementation(() => Promise.resolve(mocks.image as unknown as CanvasImageSource))
})
afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('ShareCardDialog: the player card preview', () => {
  it('opens as a dialog and draws that player’s card for the preview', async () => {
    const s = played()
    const id = idOf(s, 'Maria')
    render(<ShareCardDialog session={s} playerId={id} onClose={() => {}} />)
    expect(dialog()).toBeInTheDocument()
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    expect(drawGroupCard).not.toHaveBeenCalled()
    const [data] = lastCall(drawPlayerCard)
    expect(data).toEqual(playerCardData(s, id, { date: new Date() }))
    expect(data.name).toBe('Maria')
  })

  it('shows the drawn card as the preview image', async () => {
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    const img = await within(dialog()).findByRole('img', { name: share.previewAlt })
    await waitFor(() => expect(img).toHaveAttribute('src', urls[urls.length - 1]))
    expect(URL.createObjectURL).toHaveBeenCalledWith(mocks.blob)
  })

  it('starts on the story size and the first built-in background', async () => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    const sizes = within(dialog()).getByRole('radiogroup', { name: share.sizeLabel })
    expect(within(sizes).getByRole('radio', { name: share.sizes.story })).toBeChecked()
    expect(within(sizes).getByRole('radio', { name: share.sizes.post })).not.toBeChecked()
    await openCourt(user)
    const bgs = within(dialog()).getByRole('radiogroup', { name: share.backgroundLabel })
    expect(within(bgs).getByRole('radio', { name: BACKGROUNDS[0].label })).toBeChecked()
    const [, opts] = lastCall(drawPlayerCard)
    expect(opts.size).toBe('story')
    expect(opts.background).toEqual({ kind: 'builtin', id: BACKGROUNDS[0].id })
  })

  it('redraws the preview at the post size when post is picked', async () => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    await user.click(within(dialog()).getByRole('radio', { name: share.sizes.post }))
    await waitFor(() => expect(lastCall(drawPlayerCard)[1].size).toBe('post'))
  })

  it('offers every built-in background and redraws with the one picked', async () => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    await openCourt(user)
    const bgs = within(dialog()).getByRole('radiogroup', { name: share.backgroundLabel })
    for (const b of BACKGROUNDS) expect(within(bgs).getByRole('radio', { name: b.label })).toBeInTheDocument()
    await user.click(within(bgs).getByRole('radio', { name: BACKGROUNDS[2].label }))
    await waitFor(() => expect(lastCall(drawPlayerCard)[1].background).toEqual({ kind: 'builtin', id: BACKGROUNDS[2].id }))
  })

  it('uses the organizer’s photo as the background, at the default darkness', async () => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    await openCourt(user)
    const input = within(dialog()).getByLabelText(share.photoLabel) as HTMLInputElement
    expect(input).toHaveAttribute('type', 'file')
    expect(input.getAttribute('accept') ?? '').toMatch(/image\//)
    const file = new File(['jpeg-bytes'], 'court.jpg', { type: 'image/jpeg' })
    await user.upload(input, file)
    await waitFor(() => expect(loadPhoto).toHaveBeenCalledWith(file))
    await waitFor(() => expect(lastCall(drawPlayerCard)[1].background).toEqual({ kind: 'photo', image: mocks.image }))
    expect(lastCall(drawPlayerCard)[1].darkness).toBe(DEFAULT_DARKNESS)
  })

  it('redraws with the darkness from the slider', async () => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await uploadPhoto(user, new File(['x'], 'me.png', { type: 'image/png' }))
    const slider = await within(dialog()).findByRole('slider', { name: share.darknessLabel })
    expect(slider).toHaveAttribute('min', '0')
    expect(slider).toHaveAttribute('max', '100')
    expect(Number((slider as HTMLInputElement).value)).toBe(DEFAULT_DARKNESS)
    expect(DEFAULT_DARKNESS).toBe(50) // SPEC §2: "Darken the photo" slider 0–100, default 50
    const target = (DEFAULT_DARKNESS as number) === 80 ? 30 : 80
    fireEvent.change(slider, { target: { value: String(target) } })
    await waitFor(() => expect(lastCall(drawPlayerCard)[1].darkness).toBe(target))
    expect(lastCall(drawPlayerCard)[1].background).toEqual({ kind: 'photo', image: mocks.image })
  })

  it('shares the card by the player’s file name', async () => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Juan')} onClose={() => {}} />)
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    // T9.1: the player card stays one image.
    expect(shareOrDownloadMany).toHaveBeenCalledWith([{ blob: mocks.blob, fileName: share.playerFileName('Juan') }])
    expect(saveImages).not.toHaveBeenCalled()
  })

  it('shares the card with the size and background picked', async () => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Juan')} onClose={() => {}} />)
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    const postBlob = new Blob(['post'], { type: 'image/png' })
    vi.mocked(drawPlayerCard).mockImplementation((_d, o) => Promise.resolve(o.size === 'post' && o.background.kind === 'builtin' && o.background.id === BACKGROUNDS[3].id ? postBlob : mocks.blob))
    await openCourt(user)
    await user.click(within(dialog()).getByRole('radio', { name: share.sizes.post }))
    await user.click(within(dialog()).getByRole('radio', { name: BACKGROUNDS[3].label }))
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    // Pressed before the preview caught up or after, it is the card picked.
    expect(lastCall(shareOrDownloadMany)[0][0].blob).toBe(postBlob)
    const last = lastCall(drawPlayerCard)[1]
    expect(last.size).toBe('post')
    expect(last.background).toEqual({ kind: 'builtin', id: BACKGROUNDS[3].id })
  })

  it('shows the failure message when the card can’t be drawn, and shares nothing', async () => {
    vi.mocked(drawPlayerCard).mockImplementation(() => Promise.reject(new Error('no 2d context')))
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(share.failed)
    for (const name of [share.shareButton, share.saveButton]) expect(within(dialog()).getByRole('button', { name })).toBeDisabled()
    expect(within(dialog()).queryByRole('img')).not.toBeInTheDocument()
  })

  it('shows the failure message when the share or download throws', async () => {
    const user = userEvent.setup()
    vi.mocked(shareOrDownloadMany).mockRejectedValue(new Error('createObjectURL failed'))
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    await pressShare(user)
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(share.failed)
  })

  it('shows no failure when the user cancels the share sheet', async () => {
    const user = userEvent.setup()
    vi.mocked(shareOrDownloadMany).mockResolvedValue('cancelled')
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText(share.failed)).not.toBeInTheDocument()
  })

  it('calls onClose from the Close button', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={onClose} />)
    await user.click(within(dialog()).getByRole('button', { name: paddleStack.board.score.close }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(shareOrDownloadMany).not.toHaveBeenCalled()
    expect(saveImages).not.toHaveBeenCalled()
  })

  it('makes no network request when previewing, picking a photo and sharing (the photo stays on the device)', async () => {
    const user = userEvent.setup()
    const fetchSpy = vi.fn(() => Promise.reject(new Error('no network in tests')))
    vi.stubGlobal('fetch', fetchSpy)
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, 'open')
    const s = played()
    render(<ShareCardDialog session={s} playerId={idOf(s, 'Andrew')} onClose={() => {}} />)
    await uploadPhoto(user, new File(['x'], 'me.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(lastCall(drawPlayerCard)[1].background.kind).toBe('photo'))
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(xhrOpen).not.toHaveBeenCalled()
  })
})

// ---------- the group card (T9.1: every player, on one image or several) ----------

/** `n` players, one scored game: everyone is in the standings (players who haven't played yet too). */
function crowd(n: number, title = 'Sunday Open Play'): Session {
  const names = Array.from({ length: n }, (_, i) => `Player ${i + 1}`)
  const s = fillCourts(createSession({ format: 'fair', courts: 1, names, title }))
  return fillCourts(recordScore(s, s.games.find((g) => g.status === 'playing')!.id, 11, 7))
}

/**
 * The fewest players of `crowd` that take this many images. Its one game puts two players on the podium: the winners,
 * who share first place; the losers' point difference is behind everyone who waited.
 */
const crowdFor = (images: number, size: CardSize) => crowd(2 + groupPageCapacity(size, true) + (images - 2) * groupPageCapacity(size, false) + 1)

/** A different PNG per image, so the preview and the share can be matched to their page. */
function blobPerPage() {
  const blobs = new Map<number, Blob>()
  const blobFor = (page: number) => {
    if (!blobs.has(page)) blobs.set(page, new Blob([`page-${page}`], { type: 'image/png' }))
    return blobs.get(page)!
  }
  vi.mocked(drawGroupCard).mockImplementation((d: GroupCardData) => Promise.resolve(blobFor(d.page)))
  // Each object URL names its page.
  vi.mocked(URL.createObjectURL).mockImplementation((b: Blob | MediaSource) => {
    const page = [...blobs.entries()].find(([, x]) => x === b)?.[0]
    const url = page ? `blob:http://localhost/page-${page}` : `blob:http://localhost/card-${urls.length + 1}`
    urls.push(url)
    return url
  })
  return blobFor
}

/** The data of the last `n` group card draws, in call order. */
const lastGroupDraws = (n: number) => vi.mocked(drawGroupCard).mock.calls.slice(-n).map((c) => c[0])

describe('ShareCardDialog: the group card preview', () => {
  it('draws the group card when no player is given', async () => {
    const s = played()
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    expect(dialog()).toBeInTheDocument()
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    expect(drawPlayerCard).not.toHaveBeenCalled()
    const [data, opts] = lastCall(drawGroupCard)
    expect(opts.size).toBe('story')
    const pages = groupCardPages(s, { date: new Date(), size: 'story' })
    expect(pages).toHaveLength(1)
    expect(data).toEqual(pages[0])
    expect(data.title).toBe('Saturday open play')
  })

  it('shows a single image as the one preview, named share.previewAlt', async () => {
    const s = played()
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    const img = await within(dialog()).findByRole('img', { name: share.previewAlt })
    await waitFor(() => expect(img).toHaveAttribute('src', urls[urls.length - 1]))
    expect(within(dialog()).getAllByRole('img')).toHaveLength(1)
    expect(within(dialog()).queryByRole('img', { name: share.pageAlt(1, 1) })).not.toBeInTheDocument()
  })

  it('takes the post size’s pages when post is picked', async () => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    await user.click(within(dialog()).getByRole('radio', { name: share.sizes.post }))
    await waitFor(() => expect(lastCall(drawGroupCard)[1].size).toBe('post'))
    expect(lastCall(drawGroupCard)[0]).toEqual(groupCardPages(s, { date: new Date(), size: 'post' })[0])
  })

  it('uses the default heading when the session has no title', async () => {
    const s = played('')
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    expect(lastCall(drawGroupCard)[0].title).toBe(share.defaultTitle)
  })

  it('shares a single group image by the group file name, through shareOrDownloadMany', async () => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    expect(shareOrDownloadMany).toHaveBeenCalledWith([{ blob: mocks.blob, fileName: share.groupFileName }])
    expect(saveImages).not.toHaveBeenCalled()
  })

  it('takes a photo background and darkness for the group card too', async () => {
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    await uploadPhoto(user, new File(['x'], 'court.jpg', { type: 'image/jpeg' }))
    const slider = await within(dialog()).findByRole('slider', { name: share.darknessLabel })
    fireEvent.change(slider, { target: { value: '65' } })
    await waitFor(() => expect(lastCall(drawGroupCard)[1]).toEqual({ size: 'story', background: { kind: 'photo', image: mocks.image }, darkness: 65, font: 'stadium' }))
  })

  for (const size of ['story', 'post'] as const) {
    it(`puts all 24 players of a 24-player session on the ${size} card, each once`, async () => {
      const user = userEvent.setup()
      const s = crowd(24)
      render(<ShareCardDialog session={s} onClose={() => {}} />)
      await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
      if (size === 'post') await user.click(within(dialog()).getByRole('radio', { name: share.sizes.post }))
      await waitFor(() => expect(lastCall(drawGroupCard)[1].size).toBe(size))
      const pages = groupCardPages(s, { date: new Date(), size })
      const drawn = lastGroupDraws(pages.length)
      expect(drawn).toEqual(pages)
      const names = drawn.flatMap((p) => [...p.podium, ...p.rows]).map((r) => r.name)
      expect([...names].sort()).toEqual(s.players.map((p) => p.name).sort())
      await waitFor(() => expect(within(dialog()).getAllByRole('img')).toHaveLength(pages.length))
    })
  }
})

describe('ShareCardDialog: a group card on several images (T9.1)', () => {
  it('draws every image and shows each one, named share.pageAlt(n, of), with its own picture', async () => {
    const blobFor = blobPerPage()
    const s = crowdFor(2, 'story')
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    const pages = groupCardPages(s, { date: new Date(), size: 'story' })
    expect(pages).toHaveLength(2)
    const first = await within(dialog()).findByRole('img', { name: share.pageAlt(1, 2) })
    const second = await within(dialog()).findByRole('img', { name: share.pageAlt(2, 2) })
    expect(lastGroupDraws(2)).toEqual(pages)
    for (const [, opts] of vi.mocked(drawGroupCard).mock.calls.slice(-2)) expect(opts.size).toBe('story')
    await waitFor(() => expect(first).toHaveAttribute('src', 'blob:http://localhost/page-1'))
    expect(second).toHaveAttribute('src', 'blob:http://localhost/page-2')
    expect(URL.createObjectURL).toHaveBeenCalledWith(blobFor(1))
    expect(URL.createObjectURL).toHaveBeenCalledWith(blobFor(2))
    expect(within(dialog()).getAllByRole('img')).toHaveLength(2)
    expect(within(dialog()).queryByRole('img', { name: share.previewAlt })).not.toBeInTheDocument()
  })

  it('goes from one image to two when the size changes: one more than a post holds, on a story, then on a post', async () => {
    const user = userEvent.setup()
    blobPerPage()
    const s = crowdFor(2, 'post')
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    expect(await within(dialog()).findByRole('img', { name: share.previewAlt })).toBeInTheDocument()
    expect(lastCall(drawGroupCard)[0]).toEqual(groupCardPages(s, { date: new Date(), size: 'story' })[0])
    await user.click(within(dialog()).getByRole('radio', { name: share.sizes.post }))
    expect(await within(dialog()).findByRole('img', { name: share.pageAlt(1, 2) })).toBeInTheDocument()
    expect(within(dialog()).getByRole('img', { name: share.pageAlt(2, 2) })).toBeInTheDocument()
    expect(within(dialog()).queryByRole('img', { name: share.previewAlt })).not.toBeInTheDocument()
    expect(lastGroupDraws(2)).toEqual(groupCardPages(s, { date: new Date(), size: 'post' }))
  })

  it('shares every image together, in order, by its page file name', async () => {
    const user = userEvent.setup()
    const blobFor = blobPerPage()
    const s = crowdFor(3, 'post')
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    await waitFor(() => expect(drawGroupCard).toHaveBeenCalled())
    await user.click(within(dialog()).getByRole('radio', { name: share.sizes.post }))
    expect(await within(dialog()).findByRole('img', { name: share.pageAlt(3, 3) })).toBeInTheDocument()
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    expect(shareOrDownloadMany).toHaveBeenCalledWith([
      { blob: blobFor(1), fileName: share.groupPageFileName(1) },
      { blob: blobFor(2), fileName: share.groupPageFileName(2) },
      { blob: blobFor(3), fileName: share.groupPageFileName(3) },
    ])
    expect(saveImages).not.toHaveBeenCalled()
  })

  it('shows the failure message and shares nothing when one of the images can’t be drawn', async () => {
    vi.mocked(drawGroupCard).mockImplementation((d: GroupCardData) => (d.page === 2 ? Promise.reject(new Error('no 2d context')) : Promise.resolve(mocks.blob)))
    const s = crowdFor(2, 'story')
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(share.failed)
    // Not the images that could be drawn either.
    for (const name of [share.shareButton, share.saveButton]) expect(within(dialog()).getByRole('button', { name })).toBeDisabled()
    expect(within(dialog()).queryByRole('img')).not.toBeInTheDocument()
  })

  it('shows the failure message when sharing the images throws', async () => {
    const user = userEvent.setup()
    blobPerPage()
    vi.mocked(shareOrDownloadMany).mockRejectedValue(new Error('createObjectURL failed'))
    const s = crowdFor(2, 'story')
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    await within(dialog()).findByRole('img', { name: share.pageAlt(2, 2) })
    await pressShare(user)
    expect(await within(dialog()).findByRole('alert')).toHaveTextContent(share.failed)
  })

  it('shows no failure when the user cancels the share sheet for several images', async () => {
    const user = userEvent.setup()
    blobPerPage()
    vi.mocked(shareOrDownloadMany).mockResolvedValue('cancelled')
    const s = crowdFor(2, 'story')
    render(<ShareCardDialog session={s} onClose={() => {}} />)
    await within(dialog()).findByRole('img', { name: share.pageAlt(2, 2) })
    await pressShare(user)
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('revokes every image’s object URL when the dialog closes', async () => {
    blobPerPage()
    const s = crowdFor(2, 'story')
    const { unmount } = render(<ShareCardDialog session={s} onClose={() => {}} />)
    await within(dialog()).findByRole('img', { name: share.pageAlt(2, 2) })
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/page-1')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/page-2')
  })
})

describe('share copy (config)', () => {
  it('names the files for a player and the group as PNGs', () => {
    expect(share.playerFileName('Maria')).toMatch(/\.png$/)
    expect(share.playerFileName('Maria')).not.toBe(share.playerFileName('Juan'))
    expect(share.groupFileName).toMatch(/\.png$/)
    expect(share.playerFileName('Maria')).not.toBe(share.groupFileName)
  })

  it('makes a file name safe from a name with spaces, slashes or accents', () => {
    const name = share.playerFileName('María / Clara de los Santos')
    expect(name).toMatch(/\.png$/)
    expect(name).not.toMatch(/[\s/\\:*?"<>|]/)
  })

  it('has no "+N more" copy any more (T9.1)', () => {
    expect(share).not.toHaveProperty('more')
  })

  it('labels a page of several with both numbers (T9.1)', () => {
    expect(share.pageOf(2, 3)).toContain('2')
    expect(share.pageOf(2, 3)).toContain('3')
    expect(share.pageOf(1, 2)).not.toBe(share.pageOf(2, 2))
    expect(share.pageOf(1, 2)).not.toBe(share.pageOf(1, 3))
  })

  it('names each preview image by its page, apart from the single preview (T9.1)', () => {
    expect(share.pageAlt(1, 2)).toContain('1')
    expect(share.pageAlt(1, 2)).toContain('2')
    expect(share.pageAlt(1, 2)).not.toBe(share.pageAlt(2, 2))
    expect(share.pageAlt(1, 2)).not.toBe(share.previewAlt)
  })

  it('names each page’s file as a safe, numbered PNG, apart from the single group file (T9.1)', () => {
    for (const n of [1, 2, 3, 10]) {
      const name = share.groupPageFileName(n)
      expect(name, `page ${n}`).toMatch(/\.png$/)
      expect(name, `page ${n}`).toMatch(/^[a-z0-9-]+\.png$/)
      expect(name, `page ${n}`).toContain(String(n))
      expect(name, `page ${n}`).not.toBe(share.groupFileName)
    }
    expect(new Set([1, 2, 3, 10].map((n) => share.groupPageFileName(n))).size).toBe(4)
  })
})

