// T13.1 The share card full screen (TASKS.md Milestone 13, the user's calls, 2027-01-02; SPEC §6 row of that date):
// "tapping the card in the studio opens it full screen: the picture as large as fits, with Save and Share under it, a
// Close button, and the press-and-hold note". "A small button in the corner of the preview opens it too … In Tiles and
// Strip a tap on the box opens it and a drag still moves the box; a finger that slips a few pixels is a tap and doesn't
// move the box." "Standings that take several images open at the one tapped". "The view keeps the picture it opened with,
// and Save and Share send that one: on a live stack the board can change, and a redraw must not swap the image under a
// finger." "Escape and Close go back to the studio, not out of it, with focus on what opened the view." Settled at the
// plan: "with several images, Save and Share send all of them …; a tap while a change is still being drawn opens the new
// picture once it's ready, not the old one; a tap on the picture is the pointer's way to press the corner button, so focus
// goes back to that button (from the box, to the box)".
//
// Contract (the plan's names; ./drawCard and ../shareImage mocked, ./layout real):
// - the view is a second modal `dialog`, `share.full.title`, over the studio's, `share.dialogTitle`, which stays there;
// - it opens by a click on the preview's picture, by the button `share.full.open` in the studio, and by a tap on the box
//   `share.layout.move`: a press that ends within 8 screen px of where it began and never went further;
// - its picture is an `img` named `share.full.alt`; several are in a `group` named `share.pagesLabel(n)`, each named
//   `share.full.pageAlt(n, of)`, with the text `share.full.count(n, of)` saying which is shown;
// - "A sticker keeps its checkerboard, which isn't in the image": its picture has the class `scf-dark` on a court with light
//   text and `scf-light` on one with dark text (`CARD_THEMES[id].dark`); no other picture has either;
// - its buttons are `share.saveButton`, `share.shareButton` and Close (`board.score.close`); a failed Save or Share shows
//   `share.failed` (role alert) in it.
// The notes are in ShareCardDialog.inApp.test.tsx, two sheets at once in ../Sheet.t131.test.tsx. jsdom lays nothing out:
// how big the picture is, that nothing lies over it, that no text is selected and the swipe are in e2e/share-cards.spec.ts.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore } from '../engine'
import { saveImages, shareOrDownloadMany } from '../shareImage'
import type { Session } from '../types'
import { CARD_THEMES } from './backgrounds'
import { CARD_SIZES, groupCardPages, groupPageCapacity } from './cardData'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import { CARD_LOOKS, cardBox, defaultLayout, loadCardLayout, moveCard, resizeCard, saveCardLayout, setLook, type CardLayout } from './layout'
import { ShareCardDialog } from './ShareCardDialog'

vi.mock('./drawCard', () => ({ drawPlayerCard: vi.fn(), drawGroupCard: vi.fn() }))

vi.mock('../shareImage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shareImage')>()
  return { ...actual, saveImages: vi.fn(), shareOrDownloadMany: vi.fn() }
})

const { share, board } = paddleStack
const HARD = 'Maximo Wenceslao Mañalac'
const NAMES = [HARD, 'Maria Clara de los Santos', 'Ñiña', 'Jose', 'Ana', 'Ben']

class MemoryStorage {
  #items = new Map<string, string>()
  getItem(k: string) {
    return this.#items.has(k) ? this.#items.get(k)! : null
  }
  setItem(k: string, v: string) {
    this.#items.set(k, String(v))
  }
  removeItem(k: string) {
    this.#items.delete(k)
  }
}

/** The board after one more game. */
const playOn = (s: Session) => fillCourts(recordScore(s, s.games.find((g) => g.status === 'playing')!.id, 11, 5))
const played = (names = NAMES) => playOn(fillCourts(createSession({ format: 'fair', courts: 1, names, title: 'Saturday open play' })))
/** The fewest players whose standings take this many stories (the one game puts two on the podium). */
const crowdFor = (images: number) =>
  played(Array.from({ length: 2 + groupPageCapacity('story', true) + (images - 2) * groupPageCapacity('story', false) + 1 }, (_, i) => `Player ${i + 1}`))

/** A movable card at half size, with room to move every way. */
const small = (look: 'tiles' | 'strip') => moveCard(resizeCard(setLook(defaultLayout(), look), 'story', 0.5), 'story', 90, 90)

// ---------- the pictures ----------

/** Every card drawn, in order, each a PNG of its own. */
let drawn: Blob[]
/** What each object URL shows. */
let urls: Map<string, Blob>
let storage: MemoryStorage
const png = (what: string) => new Blob([what], { type: 'image/png' })
const draw = () => {
  const blob = png(`card ${drawn.length + 1}`)
  drawn.push(blob)
  return Promise.resolve(blob)
}
const pictureOf = (img: HTMLElement) => urls.get(img.getAttribute('src') ?? '')
const revoked = () => vi.mocked(URL.revokeObjectURL).mock.calls.map(([url]) => url)

/** From now on a player's card is drawn only when the test says so: `finish(n)` ends the nth drawing. */
function slowDraws() {
  const pending: { resolve: (b: Blob) => void; reject: (e: Error) => void }[] = []
  vi.mocked(drawPlayerCard).mockImplementation(() => new Promise((resolve, reject) => pending.push({ resolve, reject })))
  return {
    started: (n: number) => waitFor(() => expect(pending).toHaveLength(n)),
    finish: async (n: number) => {
      const blob = png(`slow ${n}`)
      await act(async () => pending[n - 1].resolve(blob))
      return blob
    },
    fail: (n: number) => act(async () => pending[n - 1].reject(new Error('no 2d context'))),
  }
}

// ---------- the studio ----------

/** The studio, also while the full-screen view is over it. */
const studioEl = () => screen.getByRole('dialog', { name: share.dialogTitle, hidden: true })
const studio = () => within(studioEl())
const preview = () => studio().getByRole('img', { name: share.previewAlt, hidden: true })
const corner = () => studio().getByRole('button', { name: share.full.open, hidden: true })
const box = () => studio().getByRole('button', { name: share.layout.move, hidden: true })
const pickFont = (user: ReturnType<typeof userEvent.setup>, font: keyof typeof share.fonts) => user.click(studio().getByRole('radio', { name: share.fonts[font] }))

// ---------- the full-screen view ----------

const findFull = () => screen.findByRole('dialog', { name: share.full.title })
const fullEl = () => screen.getByRole('dialog', { name: share.full.title })
const full = () => within(fullEl())
const noFull = (why?: string) => expect(screen.queryByRole('dialog', { name: share.full.title, hidden: true }), why).toBeNull()
/** The one picture in it. */
const fullPicture = () => full().getByRole('img')
const fullButton = (name: string) => full().getByRole('button', { name })

/** The studio with its first card drawn: the first player's, or the standings (`player: false`). */
async function openStudio({ session = played(), player = true, start = defaultLayout() as CardLayout, strict = false } = {}) {
  saveCardLayout(start)
  const user = userEvent.setup()
  const onClose = vi.fn()
  // Like the board's pages, a new `onClose` each time they render.
  const at = (s: Session) => <ShareCardDialog session={s} playerId={player ? session.players[0].id : undefined} onClose={() => onClose()} />
  const { rerender, unmount } = render(at(session), { wrapper: strict ? StrictMode : undefined })
  await studio().findAllByRole('img')
  const saved = vi.spyOn(storage, 'setItem')
  return { user, session, onClose, saved, unmount, board: (s: Session) => rerender(at(s)) }
}

type Point = readonly [x: number, y: number]
/**
 * A press as a browser sends it: down, the moves, up, and the click that ends it, also after a mouse drag. After a
 * finger's drag there is none (`click: false`). Nothing here takes the focus, as in Safari, where pressing a button doesn't.
 */
function press(el: HTMLElement, path: Point[] = [[60, 100]], { pointerType = 'touch', click = true, during = () => {} } = {}) {
  const at = ([clientX, clientY]: Point) => ({ pointerId: 3, pointerType, isPrimary: true, clientX, clientY })
  fireEvent.pointerDown(el, { ...at(path[0]), button: 0, buttons: 1 })
  for (const p of path.slice(1)) {
    fireEvent.pointerMove(el, { ...at(p), button: -1, buttons: 1 })
    during()
  }
  const end = at(path[path.length - 1])
  fireEvent.pointerUp(el, { ...end, button: 0, buttons: 0 })
  if (click) fireEvent.click(el, { ...end, button: 0, detail: 1 })
}
const MOUSE = { pointerType: 'mouse' }
const FINGER_DRAG = { pointerType: 'touch', click: false }

/** The ways in, on Tiles, and where the focus goes back to. */
const WAYS = [
  ['the corner button', () => fireEvent.click(corner()), () => corner()],
  ['the picture', () => fireEvent.click(preview()), () => corner()],
  ['the box', () => press(box()), () => box()],
] as const

/** Long enough for a change to start being drawn, and a drawing to show. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 250)))

/** The studio's preview on a phone with Safari's bars showing (TASKS.md T13.1 "Why"), for a card 1080 px wide. */
const PREVIEW = { width: 133, height: 236 }
/** Card pixels in a screen pixel there. */
const K = CARD_SIZES.story.width / PREVIEW.width

beforeEach(() => {
  drawn = []
  urls = new Map()
  storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn((blob: Blob) => {
      const url = `blob:http://localhost/${urls.size + 1}`
      urls.set(url, blob)
      return url
    }),
    configurable: true,
    writable: true,
  })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true })
  // jsdom has no layout, no pointer capture and no scrolling to an element.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ x: 0, y: 0, left: 0, top: 0, ...PREVIEW, right: PREVIEW.width, bottom: PREVIEW.height, toJSON: () => ({}) }) as DOMRect,
  )
  for (const k of ['setPointerCapture', 'releasePointerCapture', 'scrollIntoView', 'scrollTo'] as const) {
    Object.defineProperty(Element.prototype, k, { configurable: true, writable: true, value: vi.fn() })
  }
  vi.mocked(drawPlayerCard).mockImplementation(draw)
  vi.mocked(drawGroupCard).mockImplementation(draw)
  vi.mocked(saveImages).mockImplementation(() => Promise.resolve('downloaded'))
  vi.mocked(shareOrDownloadMany).mockImplementation(() => Promise.resolve('shared'))
})
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the card full screen: opening it (T13.1)', () => {
  it.each(CARD_LOOKS)('a tap on the picture opens it over the studio: %s', async (look) => {
    const { user } = await openStudio({ start: setLook(defaultLayout(), look) })
    noFull('not by itself')
    await user.click(preview())
    const view = await findFull()
    expect(view).toHaveAttribute('aria-modal', 'true')
    expect(view).toContainElement(document.activeElement as HTMLElement)
    expect(fullPicture()).toHaveAttribute('alt', share.full.alt)
    expect(pictureOf(fullPicture())).toBe(drawn[0])
    // One picture: nothing to count.
    expect(full().queryByRole('group', { name: share.pagesLabel(1) })).toBeNull()
    expect(full().queryByText(share.full.count(1, 1))).toBeNull()
    expect(studioEl()).toBeInTheDocument()
    expect(pictureOf(preview())).toBe(drawn[0])
  })

  it.each([
    ['Enter', '{Enter}'],
    ['Space', '[Space]'],
  ])('the corner button opens it by keyboard: Tab to it, then %s', async (_, key) => {
    const { user } = await openStudio()
    for (let i = 0; i < 12 && document.activeElement !== corner(); i++) await user.tab()
    expect(corner()).toHaveFocus()
    await user.keyboard(key)
    const view = await findFull()
    expect(view).toContainElement(document.activeElement as HTMLElement)
    expect(pictureOf(fullPicture())).toBe(drawn[0])
  })

  it.each(CARD_LOOKS)('the corner button is there on %s', async (look) => {
    const { user } = await openStudio({ start: setLook(defaultLayout(), look) })
    await user.click(corner())
    await findFull()
    expect(pictureOf(fullPicture())).toBe(drawn[0])
  })

  it.each([
    ['the picture', preview],
    ['the corner button', corner],
  ])('the standings card on one image opens by %s', async (_, what) => {
    const { user } = await openStudio({ player: false })
    await user.click(what())
    await findFull()
    expect(fullPicture()).toHaveAttribute('alt', share.full.alt)
    expect(pictureOf(fullPicture())).toBe(drawn[0])
  })
})

describe('the card full screen: a sticker’s checkerboard (T13.1)', () => {
  type Court = keyof typeof share.backgrounds
  /** Picks a court in the studio, then opens the first picture on it. */
  const openOn = async (user: ReturnType<typeof userEvent.setup>, court: Court) => {
    await user.click(studio().getByRole('tab', { name: share.tabs.court }))
    await user.click(studio().getByRole('radio', { name: share.backgrounds[court] }))
    await user.click(studio().getAllByRole('img')[0])
    await findFull()
  }
  /** The checks each picture in the view stands on. */
  const checks = () => full().getAllByRole('img').map((img) => [...img.classList].filter((c) => /^scf-(dark|light)$/.test(c)))

  it.each(['clay', 'night', 'sage', 'sand'] as const)('a sticker on %s keeps it: dark under light text, light under dark text', async (court) => {
    const { user } = await openStudio({ start: setLook(defaultLayout(), 'sticker') })
    await openOn(user, court)
    expect(checks()).toEqual([[CARD_THEMES[court].dark ? 'scf-dark' : 'scf-light']])
  })

  it.each([
    ...CARD_LOOKS.filter((look) => look !== 'sticker').map((look) => ({ what: `the player card, ${look},`, images: 1, studio: { start: setLook(defaultLayout(), look) } })),
    // The layout saved on this device is a sticker, which is the player card's alone.
    { what: 'the standings card', images: 1, studio: { player: false, start: setLook(defaultLayout(), 'sticker') } },
    { what: 'the standings card on three images', images: 3, studio: { player: false, session: crowdFor(3), start: setLook(defaultLayout(), 'sticker') } },
  ])('$what has none, on a dark court or a light one', async ({ images, studio: opened }) => {
    const { user } = await openStudio(opened)
    for (const court of ['night', 'sage'] as const) {
      await openOn(user, court)
      expect(checks(), court).toEqual(Array.from({ length: images }, () => []))
      await user.click(fullButton(board.score.close))
    }
  })
})

describe('the card full screen: a tap or a drag on the box (T13.1)', () => {
  const cases = (['tiles', 'strip'] as const).flatMap((look) => [
    { look, by: 'a finger', press: { pointerType: 'touch' }, drag: FINGER_DRAG },
    { look, by: 'a mouse', press: MOUSE, drag: MOUSE },
  ])

  it.each(cases)('$look: a tap with $by opens it, and neither moves nor saves the box', async ({ look, press: how }) => {
    const start = small(look)
    const { user, saved } = await openStudio({ start })
    const place = box().style.cssText
    press(box(), [[60, 100]], how)
    await findFull()
    expect(pictureOf(fullPicture())).toBe(drawn[0])
    await user.keyboard('{Escape}')
    noFull()
    expect(box().style.cssText).toBe(place)
    expect(saved).not.toHaveBeenCalled()
    expect(loadCardLayout()).toEqual(start)
    await settle()
    expect(drawn, 'nothing to draw again').toHaveLength(1)
  })

  // On this preview a screen pixel is eight card pixels, so a slip that counted would show.
  it.each<[string, Point[]]>([
    ['5 px', [[60, 100], [65, 100]]],
    ['a few px, one way and another', [[60, 100], [63, 104], [57, 98], [60, 95]]],
    ['8 px across', [[60, 100], [64, 100], [68, 100]]],
    ['8 px up', [[60, 100], [60, 92]]],
  ])('a finger that slips %s is a tap: the box stays where it was', async (_, path) => {
    for (const look of ['tiles', 'strip'] as const) {
      const start = small(look)
      const { saved, unmount } = await openStudio({ start })
      const place = box().style.cssText
      press(box(), path, { during: () => expect(box().style.cssText, `${look}, finger down`).toBe(place) })
      await findFull()
      expect(pictureOf(fullPicture()), look).toBe(drawn[drawn.length - 1])
      expect(box().style.cssText, look).toBe(place)
      expect(saved, look).not.toHaveBeenCalled()
      expect(loadCardLayout()).toEqual(start)
      saved.mockRestore()
      unmount()
    }
  })

  it.each(cases)('$look: a drag with $by moves the box and doesn’t open it', async ({ look, drag }) => {
    const start = small(look)
    await openStudio({ start })
    press(box(), [[60, 100], [66, 109], [80, 130]], drag)
    noFull()
    const moved = cardBox(moveCard(start, 'story', 20 * K, 30 * K), 'story')!
    expect(moved.x).toBeGreaterThan(cardBox(start, 'story')!.x + 100)
    const now = cardBox(loadCardLayout(), 'story')!
    for (const k of ['x', 'y', 'w', 'h'] as const) expect(now[k], k).toBeCloseTo(moved[k], 1)
    // Nor once the card is drawn where it is now.
    await waitFor(() => expect(drawn).toHaveLength(2))
    await waitFor(() => expect(pictureOf(preview())).toBe(drawn[1]))
    noFull()
  })

  it('9 px is a drag, and moves the box all of them', async () => {
    const start = small('tiles')
    await openStudio({ start })
    press(box(), [[60, 100], [60, 109]], MOUSE)
    expect(cardBox(loadCardLayout(), 'story')!.y).toBeCloseTo(cardBox(start, 'story')!.y + 9 * K, 1)
    await settle()
    noFull()
  })

  it('a drag back to where it began isn’t a tap', async () => {
    const start = small('tiles')
    await openStudio({ start })
    press(box(), [[60, 100], [90, 140], [60, 100]], MOUSE)
    expect(cardBox(loadCardLayout(), 'story')).toEqual(cardBox(start, 'story'))
    await settle()
    noFull()
  })

  it('a tap right after a drag opens the card where it was dragged to', async () => {
    const start = small('tiles')
    await openStudio({ start })
    press(box(), [[60, 100], [80, 130]], FINGER_DRAG)
    press(box())
    await findFull()
    const shown = drawn.indexOf(pictureOf(fullPicture())!)
    expect(shown, 'not the picture from before the drag').toBeGreaterThan(0)
    const layout = vi.mocked(drawPlayerCard).mock.calls[shown][1].layout as CardLayout
    expect(cardBox(layout, 'story')!.y).toBeCloseTo(cardBox(start, 'story')!.y + 30 * K, 1)
  })
})

describe('the card full screen: standings on several images (T13.1)', () => {
  const IMAGES = 3
  const openCrowd = async () => {
    const session = crowdFor(IMAGES)
    expect(groupCardPages(session, { date: new Date(), size: 'story' })).toHaveLength(IMAGES)
    return openStudio({ session, player: false })
  }
  const tapImage = (n: number) => fireEvent.click(studio().getByRole('img', { name: share.pageAlt(n, IMAGES) }))

  it.each([1, 2, 3])('opens at the one tapped, image %i, with them all there', async (n) => {
    await openCrowd()
    tapImage(n)
    await findFull()
    expect(full().getByText(share.full.count(n, IMAGES))).toBeInTheDocument()
    const images = within(full().getByRole('group', { name: share.pagesLabel(IMAGES) })).getAllByRole('img')
    expect(images.map((img) => img.getAttribute('alt'))).toEqual([1, 2, 3].map((i) => share.full.pageAlt(i, IMAGES)))
    images.forEach((img, i) => expect(pictureOf(img), `image ${i + 1}`).toBe(drawn[i]))
  })

  it('the corner button opens them too, at the one showing', async () => {
    const { user } = await openCrowd()
    await user.click(corner())
    await findFull()
    expect(full().getByText(share.full.count(1, IMAGES))).toBeInTheDocument()
    expect(full().getAllByRole('img')).toHaveLength(IMAGES)
  })

  it('Save and Share send every image, in order, whichever is showing', async () => {
    const { user } = await openCrowd()
    tapImage(2)
    await findFull()
    const files = drawn.map((blob, i) => ({ blob, fileName: share.groupPageFileName(i + 1) }))
    expect(files).toHaveLength(IMAGES)
    for (const [name, fn] of [
      [share.saveButton, saveImages],
      [share.shareButton, shareOrDownloadMany],
    ] as const) {
      await waitFor(() => expect(fullButton(name)).toBeEnabled())
      await user.click(fullButton(name))
      await waitFor(() => expect(fn).toHaveBeenCalledTimes(1))
      const [sent] = vi.mocked(fn).mock.calls[0]
      expect(sent).toEqual(files)
      sent.forEach(({ blob }, i) => expect(blob, `image ${i + 1}`).toBe(files[i].blob))
    }
  })

  it('a board that changes, with room for fewer images, leaves them as they opened', async () => {
    const { user, board: boardIs } = await openCrowd()
    tapImage(3)
    await findFull()
    const opened = [...drawn]
    boardIs(played())
    await waitFor(() => expect(pictureOf(preview())).toBe(drawn[IMAGES]))
    expect(full().getByText(share.full.count(3, IMAGES))).toBeInTheDocument()
    const images = full().getAllByRole('img')
    expect(images).toHaveLength(IMAGES)
    images.forEach((img, i) => expect(pictureOf(img), `image ${i + 1}`).toBe(opened[i]))
    for (const img of images) expect(revoked()).not.toContain(img.getAttribute('src'))
    await user.click(fullButton(share.saveButton))
    await waitFor(() => expect(saveImages).toHaveBeenCalledTimes(1))
    const [sent] = vi.mocked(saveImages).mock.calls[0]
    expect(sent.map((f) => f.fileName)).toEqual([1, 2, 3].map((i) => share.groupPageFileName(i)))
    sent.forEach(({ blob }, i) => expect(blob, `image ${i + 1}`).toBe(opened[i]))
  })
})

describe('the card full screen: Save and Share (T13.1)', () => {
  const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1'

  it.each(['a computer', 'an iPhone'])('on %s Save downloads the card and Share shares it, and it stays open', async (device) => {
    if (device === 'an iPhone') {
      vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(PHONE)
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('pointer: coarse'), media: query, addEventListener: () => {}, removeEventListener: () => {} }))
    }
    const { user } = await openStudio()
    await user.click(preview())
    await findFull()
    const file = { blob: drawn[0], fileName: share.playerFileName(HARD) }
    await user.click(fullButton(share.saveButton))
    await waitFor(() => expect(saveImages).toHaveBeenCalledExactlyOnceWith([file]))
    expect(shareOrDownloadMany).not.toHaveBeenCalled()
    await waitFor(() => expect(fullButton(share.shareButton)).toBeEnabled())
    await user.click(fullButton(share.shareButton))
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledExactlyOnceWith([file]))
    expect(saveImages).toHaveBeenCalledTimes(1)
    for (const fn of [saveImages, shareOrDownloadMany]) expect(vi.mocked(fn).mock.calls[0][0][0].blob).toBe(drawn[0])
    expect(pictureOf(fullPicture())).toBe(drawn[0])
    expect(full().queryByRole('alert')).toBeNull()
  })

  it('the standings card goes by its own file name', async () => {
    const { user } = await openStudio({ player: false })
    await user.click(preview())
    await findFull()
    await user.click(fullButton(share.saveButton))
    await waitFor(() => expect(saveImages).toHaveBeenCalledExactlyOnceWith([{ blob: drawn[0], fileName: share.groupFileName }]))
  })

  it.each([
    [share.saveButton, saveImages],
    [share.shareButton, shareOrDownloadMany],
  ] as const)('says so in the view when %s fails, and keeps the picture', async (name, fn) => {
    vi.mocked(fn).mockRejectedValue(new Error('createObjectURL failed'))
    const { user } = await openStudio()
    await user.click(preview())
    await findFull()
    await user.click(fullButton(name))
    expect(await full().findByRole('alert')).toHaveTextContent(share.failed)
    expect(pictureOf(fullPicture())).toBe(drawn[0])
  })

  it('a cancelled share sheet is no failure', async () => {
    vi.mocked(shareOrDownloadMany).mockResolvedValue('cancelled')
    const { user } = await openStudio()
    await user.click(preview())
    await findFull()
    await user.click(fullButton(share.shareButton))
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(fullButton(share.shareButton)).toBeEnabled())
    expect(screen.queryByText(share.failed)).toBeNull()
  })
})

describe('the card full screen: the board changes while it’s open (T13.1)', () => {
  it('keeps the very picture it opened with, and Save and Share send that one', async () => {
    const { user, session, board: boardIs } = await openStudio()
    await user.click(preview())
    await findFull()
    const img = fullPicture()
    const src = img.getAttribute('src')
    let now = session
    for (const games of [2, 3]) {
      now = playOn(now)
      boardIs(now)
      // The studio behind it has the new board's card.
      await waitFor(() => expect(drawn).toHaveLength(games))
      await waitFor(() => expect(pictureOf(preview())).toBe(drawn[games - 1]))
      expect(fullPicture(), 'the same image under the finger').toBe(img)
      expect(img).toHaveAttribute('src', src)
      expect(revoked(), 'and its picture still there to save').not.toContain(src)
    }
    await user.click(fullButton(share.saveButton))
    await waitFor(() => expect(saveImages).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(fullButton(share.shareButton)).toBeEnabled())
    await user.click(fullButton(share.shareButton))
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    for (const fn of [saveImages, shareOrDownloadMany]) {
      const [[file, ...more]] = vi.mocked(fn).mock.calls[0]
      expect(file.blob).toBe(drawn[0])
      expect(file.fileName).toBe(share.playerFileName(HARD))
      expect(more).toEqual([])
    }
  })

  it('opened again, it has the new board’s card', async () => {
    const { user, session, board: boardIs } = await openStudio()
    await user.click(preview())
    await findFull()
    boardIs(playOn(session))
    await waitFor(() => expect(drawn).toHaveLength(2))
    await waitFor(() => expect(pictureOf(preview())).toBe(drawn[1]))
    await user.click(fullButton(board.score.close))
    noFull()
    await user.click(preview())
    await findFull()
    expect(pictureOf(fullPicture())).toBe(drawn[1])
  })

  it('a new card that can’t be drawn doesn’t take the open one away', async () => {
    const { user, session, board: boardIs } = await openStudio()
    await user.click(preview())
    await findFull()
    const src = fullPicture().getAttribute('src')
    vi.mocked(drawPlayerCard).mockImplementation(() => Promise.reject(new Error('no 2d context')))
    boardIs(playOn(session))
    expect(await studio().findByRole('alert', { hidden: true })).toHaveTextContent(share.failed)
    expect(fullPicture()).toHaveAttribute('src', src)
    expect(revoked()).not.toContain(src)
    await user.click(fullButton(share.saveButton))
    await waitFor(() => expect(saveImages).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveImages).mock.calls[0][0][0].blob).toBe(drawn[0])
  })

  it('Escape still goes back to the studio, not out of it', async () => {
    const { user, session, onClose, board: boardIs } = await openStudio()
    await user.click(preview())
    await findFull()
    boardIs(playOn(session))
    await waitFor(() => expect(drawn).toHaveLength(2))
    await waitFor(() => expect(pictureOf(preview())).toBe(drawn[1]))
    await user.keyboard('{Escape}')
    noFull()
    expect(onClose).not.toHaveBeenCalled()
    expect(corner()).toHaveFocus()
  })

  it('leaves no picture behind when the studio goes with it open', async () => {
    const { user, session, board: boardIs, unmount } = await openStudio()
    await user.click(preview())
    await findFull()
    boardIs(playOn(session))
    await waitFor(() => expect(pictureOf(preview())).toBe(drawn[1]))
    unmount()
    expect([...new Set(revoked())].sort()).toEqual([...urls.keys()].sort())
  })

  // src/main.tsx renders the site in StrictMode, which in development runs each new effect's cleanup once right after
  // mounting: a cleanup that frees the picture would then leave a view whose picture is gone.
  it.each([
    { what: 'a card', studio: {} },
    { what: 'standings on three images', studio: { player: false, session: crowdFor(3) } },
  ])('in StrictMode too, $what can be saved for as long as the view is open, and is let go after', async ({ studio: opened }) => {
    const { user } = await openStudio({ ...opened, strict: true })
    await user.click(studio().getAllByRole('img')[0])
    await findFull()
    await settle()
    const shown = full().getAllByRole('img').map((img) => img.getAttribute('src')!)
    expect(shown).toHaveLength(drawn.length)
    shown.forEach((src, i) => {
      expect(urls.get(src), `image ${i + 1}`).toBe(drawn[i])
      expect(revoked(), `image ${i + 1}, still there to save`).not.toContain(src)
    })
    await user.click(fullButton(board.score.close))
    noFull()
    await waitFor(() => expect(revoked()).toEqual(expect.arrayContaining(shown)))
  })
})

describe('the card full screen: nothing to open yet (T13.1)', () => {
  /** Presses whatever there is to press; a button that is off, or not there, is as good. */
  const tryToOpen = () => {
    for (const el of [...studio().queryAllByRole('button', { name: share.full.open }), ...studio().queryAllByRole('img')]) fireEvent.click(el)
  }
  const openUndrawn = () => {
    const session = played()
    render(<ShareCardDialog session={session} playerId={session.players[0].id} onClose={() => {}} />)
  }

  it('no view while the first card is being drawn', async () => {
    const slow = slowDraws()
    openUndrawn()
    tryToOpen()
    noFull('before the drawing starts')
    await slow.started(1)
    tryToOpen()
    noFull('while it’s drawn')
  })

  it('no view of a card that can’t be drawn, until one is', async () => {
    vi.mocked(drawPlayerCard).mockImplementation(() => Promise.reject(new Error('no 2d context')))
    const user = userEvent.setup()
    openUndrawn()
    expect(await studio().findByRole('alert')).toHaveTextContent(share.failed)
    tryToOpen()
    noFull()
    vi.mocked(drawPlayerCard).mockImplementation(draw)
    await pickFont(user, 'wide')
    await studio().findByRole('img', { name: share.previewAlt })
    fireEvent.click(corner())
    await findFull()
    expect(pictureOf(fullPicture())).toBe(drawn[0])
  })

  it.each(WAYS)('a change still being drawn: a tap on %s opens the new picture once it’s ready, not the old one', async (_, tap, back) => {
    const { user } = await openStudio({ start: small('tiles') })
    const slow = slowDraws()
    await pickFont(user, 'wide')
    tap()
    noFull('before the drawing starts')
    await slow.started(1)
    noFull('while it’s drawn')
    const next = await slow.finish(1)
    await findFull()
    expect(pictureOf(fullPicture())).toBe(next)
    await user.keyboard('{Escape}')
    noFull()
    expect(back()).toHaveFocus()
  })

  it('a board that changes after such a tap doesn’t lose it, nor bring the old picture', async () => {
    const { user, session, board: boardIs } = await openStudio()
    const slow = slowDraws()
    await pickFont(user, 'wide')
    fireEvent.click(preview())
    await slow.started(1)
    boardIs(playOn(session))
    await slow.started(2)
    const later = [await slow.finish(1), await slow.finish(2)]
    await findFull()
    expect(later).toContain(pictureOf(fullPicture()))
  })

  it('nor when that change can’t be drawn', async () => {
    const { user } = await openStudio()
    const slow = slowDraws()
    await pickFont(user, 'wide')
    fireEvent.click(preview())
    await slow.started(1)
    await slow.fail(1)
    expect(studio().getByRole('alert')).toHaveTextContent(share.failed)
    noFull()
  })
})

describe('the card full screen: the way back (T13.1)', () => {
  const ways = WAYS.flatMap(([way, tap, back]) => (['Escape', 'Close'] as const).map((how) => ({ way, tap, back, how })))

  it.each(ways)('$how goes back to the studio, with the focus on what opened it: $way', async ({ tap, back, how }) => {
    const { user, onClose } = await openStudio({ start: small('tiles') })
    // Twice: the second time the same way in works as the first.
    for (let i = 0; i < 2; i++) {
      tap()
      await findFull()
      if (how === 'Escape') await user.keyboard('{Escape}')
      else await user.click(fullButton(board.score.close))
      noFull()
      expect(screen.getByRole('dialog', { name: share.dialogTitle })).toBeInTheDocument()
      expect(onClose).not.toHaveBeenCalled()
      expect(back()).toHaveFocus()
    }
    // And from there out of the studio.
    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('a press on the picture there isn’t a way out, nor does it save or share', async () => {
    const { user, onClose } = await openStudio()
    await user.click(preview())
    await findFull()
    const img = fullPicture()
    await user.click(img)
    expect(fullPicture()).toBe(img)
    for (const fn of [onClose, saveImages, shareOrDownloadMany]) expect(fn).not.toHaveBeenCalled()
  })

  it('keeps the focus while it’s open, forwards and back', async () => {
    const { user } = await openStudio()
    await user.click(preview())
    await findFull()
    for (const shift of [false, true]) {
      const seen = new Set<Element | null>()
      for (let i = 0; i < 8; i++) {
        await user.tab({ shift })
        expect(fullEl(), `Tab ${i + 1}${shift ? ' back' : ''}`).toContainElement(document.activeElement as HTMLElement)
        seen.add(document.activeElement)
      }
      for (const name of [share.saveButton, share.shareButton, board.score.close]) expect(seen.has(fullButton(name)), name).toBe(true)
    }
  })
})
