// T10.7b Share cards, the card studio (TASKS.md Milestone 10, the user's calls, 2026-12-23): "a large preview, Story or
// Post at the top, and tabs under it, Font, Court (backgrounds and your photo), Layout and Show (each part on or off),
// with Save and Share always in view. The font, layout and hidden parts are remembered on the device. Every choice shows
// what it does: font tiles in their own font, background swatches. New: Sticker …". Acceptance: "each tab, remembered
// choices, Save and Share (several files too), … a failed draw, focus and Escape; tabs work by keyboard".
//
// Contract (the plan's names; ./drawCard and ../shareImage mocked, ./layout real):
// - `ShareCardDialog({ session, playerId?, onClose })` in the board's `Sheet`: a `dialog` named `share.dialogTitle`, its
//   Close button `board.score.close`, its backdrop the dialog's parent;
// - the board's `Tabs`, always as tabs (never all at once, however wide): a named `tablist` with `share.tabs.font`, `.court`,
//   `.layout` and `.show`; Font is open first;
// - each radio's name is only its label: the sample score, the swatch and the little picture beside it are decoration. A
//   font's sample has the font's family in its inline style; a court's swatch has that court's colours from
//   `CARD_THEMES`, in an inline style or an svg;
// - `share.saveButton` → `saveImages([{ blob, fileName }])`, `share.shareButton` → `shareOrDownloadMany` of the same;
// - several images stand in a `group` named `share.pagesLabel(n)`;
// - for a Sticker: no `share.sizeLabel` group, and `share.layout.stickerHint` on the Layout tab.
// The controls themselves are in ShareCardDialog.test.tsx, .layout, .photo, .t93 and .inApp.
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore } from '../engine'
import { saveImages, shareOrDownloadMany } from '../shareImage'
import type { Session } from '../types'
import { BACKGROUNDS, CARD_THEMES, type BackgroundId } from './backgrounds'
import { groupCardPages, type GroupCardData } from './cardData'
import { CARD_FONT_IDS, CARD_FONTS } from './cardFonts'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import { CARD_LOOKS, defaultLayout, loadCardLayout, saveCardLayout, setLook, type CardLook } from './layout'
import { ShareCardDialog } from './ShareCardDialog'

const mocks = vi.hoisted(() => ({ blob: new Blob(['png'], { type: 'image/png' }) }))

vi.mock('./drawCard', () => ({
  drawPlayerCard: vi.fn(() => Promise.resolve(mocks.blob)),
  drawGroupCard: vi.fn(() => Promise.resolve(mocks.blob)),
}))

vi.mock('../shareImage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shareImage')>()
  return { ...actual, saveImages: vi.fn(), shareOrDownloadMany: vi.fn(() => Promise.resolve('shared' as const)) }
})

const { share, board } = paddleStack
const L = share.layout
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

/** One scored game, everyone in the standings. */
function played(names = NAMES): Session {
  const s = fillCourts(createSession({ format: 'fair', courts: 1, names, title: 'Saturday open play' }))
  return fillCourts(recordScore(s, s.games.find((g) => g.status === 'playing')!.id, 11, 5))
}
const crowd = (n: number) => played(Array.from({ length: n }, (_, i) => `Maria Clara de los Santos ${i + 1}`))

type User = ReturnType<typeof userEvent.setup>
type TabId = 'font' | 'court' | 'layout' | 'show'
const TABS: TabId[] = ['font', 'court', 'layout', 'show']
const dialogEl = () => screen.getByRole('dialog', { name: share.dialogTitle })
const dialog = () => within(dialogEl())
const tab = (id: TabId) => dialog().getByRole('tab', { name: share.tabs[id] })
const openTab = (user: User, id: TabId) => user.click(tab(id))
const radio = (group: string, name: string) => within(dialog().getByRole('radiogroup', { name: group })).getByRole<HTMLInputElement>('radio', { name })
const save = () => dialog().getByRole('button', { name: share.saveButton })
const shareBtn = () => dialog().getByRole('button', { name: share.shareButton })
const preview = () => dialog().findByRole('img', { name: share.previewAlt })
const lastOpts = () => vi.mocked(drawPlayerCard).mock.calls.at(-1)![1]

/** The studio with its first card drawn: the first player's, or the standings (`playerId` null). */
async function open({ session = played(), playerId = session.players[0].id as string | null, onClose = () => {} } = {}) {
  const user = userEvent.setup()
  const view = render(<ShareCardDialog session={session} playerId={playerId ?? undefined} onClose={onClose} />)
  await dialog().findAllByRole('img')
  return { user, ...view }
}

/** True when `a` comes before `b` in the document. */
const before = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

beforeEach(() => {
  const storage = new MemoryStorage()
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  let n = 0
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => `blob:http://localhost/card-${++n}`), configurable: true, writable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true, writable: true })
  vi.mocked(drawPlayerCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(drawGroupCard).mockImplementation(() => Promise.resolve(mocks.blob))
  vi.mocked(shareOrDownloadMany).mockImplementation(() => Promise.resolve('shared'))
})
afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('the card studio: the tabs (T10.7b)', () => {
  it('has the sizes at the top, then the preview, then Font, Court, Layout and Show, open on Font', async () => {
    await open()
    const tablist = dialog().getByRole('tablist')
    expect(tablist).toHaveAccessibleName()
    expect(within(tablist).getAllByRole('tab').map((t) => t.textContent)).toEqual(['Font', 'Court', 'Layout', 'Show'])
    expect(TABS.map((id) => tab(id).getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false'])
    const img = await preview()
    expect(before(dialog().getByRole('radiogroup', { name: share.sizeLabel }), img)).toBe(true)
    expect(before(img, tablist)).toBe(true)
  })

  it('shows one tab’s choices at a time, with Save and Share there on every one', async () => {
    const { user } = await open()
    const inTab: Record<TabId, () => HTMLElement | null> = {
      font: () => dialog().queryByRole('radiogroup', { name: share.fontLabel }),
      court: () => dialog().queryByRole('radiogroup', { name: share.backgroundLabel }),
      layout: () => dialog().queryByRole('radiogroup', { name: L.lookLabel }),
      show: () => dialog().queryByRole('group', { name: L.showLabel }),
    }
    for (const id of ['show', 'court', 'layout', 'font'] as const) {
      await openTab(user, id)
      for (const other of TABS) expect(Boolean(inTab[other]()), `${other} on ${id}`).toBe(other === id)
      expect(dialog().getAllByRole('tabpanel')).toHaveLength(1)
      expect(dialog().getByRole('tabpanel', { name: share.tabs[id] })).toContainElement(inTab[id]())
      expect(save(), id).toBeEnabled()
      expect(shareBtn(), id).toBeEnabled()
      expect(await preview(), id).toBeInTheDocument()
    }
  })

  it('works by keyboard: the arrow keys go round, Home and End to the ends', async () => {
    const { user } = await open()
    act(() => tab('font').focus())
    for (const [key, id] of [
      ['ArrowRight', 'court'],
      ['ArrowRight', 'layout'],
      ['End', 'show'],
      ['ArrowRight', 'font'],
      ['ArrowLeft', 'show'],
      ['Home', 'font'],
    ] as const) {
      await user.keyboard(`{${key}}`)
      expect(tab(id), `${key} to ${id}`).toHaveFocus()
      expect(tab(id)).toHaveAttribute('aria-selected', 'true')
      expect(dialog().getByRole('tabpanel', { name: share.tabs[id] })).toBeInTheDocument()
    }
    expect(TABS.map((id) => tab(id).tabIndex), 'one stop for Tab').toEqual([0, -1, -1, -1])
  })
})

describe('the card studio: every choice shows what it does (T10.7b)', () => {
  /** What a sighted person picks: the radio's label, with the decoration in it. */
  const tileOf = (input: HTMLInputElement) => {
    const label = input.labels?.[0]
    expect(label, `a label for ${input.value}`).toBeTruthy()
    return label!
  }

  it('each font’s tile has a sample score in that font, and is called by the font’s name alone', async () => {
    await open()
    for (const id of CARD_FONT_IDS) {
      const tile = tileOf(radio(share.fontLabel, share.fonts[id]))
      const face = CARD_FONTS[id].family.split(',')[0].replaceAll("'", '')
      const styled = [tile, ...tile.querySelectorAll<HTMLElement>('[style]')].filter((el) => el.getAttribute('style')?.includes(face))
      expect(styled.map((el) => el.textContent).join(' '), `${id}: a score in ${face}`).toMatch(/\d+–\d+/)
    }
  })

  it('each court’s swatch has that court’s own colours', async () => {
    const { user } = await open()
    await openTab(user, 'court')
    const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
    for (const { id, label } of BACKGROUNDS) {
      const html = tileOf(radio(share.backgroundLabel, label)).outerHTML.toLowerCase()
      const { bg, court } = CARD_THEMES[id as BackgroundId]
      expect([bg, court].some((c) => html.includes(c) || html.includes(rgb(c))), `${id}: ${bg} or ${court}`).toBe(true)
    }
  })

  it('each layout has a little picture of its own, and is called by its name alone', async () => {
    const { user } = await open()
    await openTab(user, 'layout')
    const pictures = CARD_LOOKS.map((look) => {
      const picture = tileOf(radio(L.lookLabel, L.looks[look])).querySelector('svg, img, [aria-hidden="true"]')
      expect(picture, look).not.toBeNull()
      return picture!.outerHTML
    })
    expect(new Set(pictures).size).toBe(4)
  })
})

describe('the card studio: Save and Share (T10.7b)', () => {
  const file = { blob: mocks.blob, fileName: 'paddleline-maximo-wenceslao-manalac.png' }

  it('both are off until the card is drawn', async () => {
    let done: (b: Blob) => void = () => {}
    vi.mocked(drawPlayerCard).mockImplementation(() => new Promise((resolve) => (done = resolve)))
    const s = played()
    render(<ShareCardDialog session={s} playerId={s.players[0].id} onClose={() => {}} />)
    expect(dialog().getByText(share.drawing)).toBeInTheDocument()
    await waitFor(() => expect(drawPlayerCard).toHaveBeenCalled())
    for (const b of [save(), shareBtn()]) expect(b).toBeDisabled()
    await act(async () => done(mocks.blob))
    expect(await preview()).toBeInTheDocument()
    for (const b of [save(), shareBtn()]) expect(b).toBeEnabled()
    expect(dialog().queryByText(share.drawing)).toBeNull()
  })

  it('Save downloads the player’s card and Share shares it, under the same file name', async () => {
    const { user } = await open()
    await user.click(save())
    await waitFor(() => expect(saveImages).toHaveBeenCalledExactlyOnceWith([file]))
    expect(shareOrDownloadMany).not.toHaveBeenCalled()
    await waitFor(() => expect(shareBtn()).toBeEnabled())
    await user.click(shareBtn())
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledExactlyOnceWith([file]))
    expect(saveImages).toHaveBeenCalledTimes(1)
    expect(dialog().queryByRole('alert')).toBeNull()
  })

  it('Save right after a change saves the card picked, not the one still showing', async () => {
    const post = new Blob(['post'], { type: 'image/png' })
    vi.mocked(drawPlayerCard).mockImplementation((_, o) => Promise.resolve(o.size === 'post' ? post : mocks.blob))
    const { user } = await open()
    await user.click(radio(share.sizeLabel, share.sizes.post))
    await waitFor(() => expect(save()).toBeEnabled())
    await user.click(save())
    await waitFor(() => expect(saveImages).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveImages).mock.calls[0][0][0].blob).toBe(post)
  })

  it('Save on the standings card uses its file name', async () => {
    const { user } = await open({ playerId: null })
    await user.click(save())
    await waitFor(() => expect(saveImages).toHaveBeenCalledExactlyOnceWith([{ blob: mocks.blob, fileName: share.groupFileName }]))
  })

  it('70 players: every image is shown in one named group, and Save takes them all, in order', async () => {
    const blobs = [new Blob(['1'], { type: 'image/png' }), new Blob(['2'], { type: 'image/png' }), new Blob(['3'], { type: 'image/png' })]
    vi.mocked(drawGroupCard).mockImplementation((d: GroupCardData) => Promise.resolve(blobs[d.page - 1]))
    const session = crowd(70)
    const n = groupCardPages(session, { date: new Date(), size: 'story' }).length
    expect(n).toBeGreaterThan(1)
    const { user } = await open({ session, playerId: null })
    const pages = within(await dialog().findByRole('group', { name: share.pagesLabel(n) }))
    expect(pages.getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual(Array.from({ length: n }, (_, i) => share.pageAlt(i + 1, n)))
    await user.click(save())
    await waitFor(() => expect(saveImages).toHaveBeenCalledTimes(1))
    expect(saveImages).toHaveBeenCalledWith(blobs.slice(0, n).map((blob, i) => ({ blob, fileName: share.groupPageFileName(i + 1) })))
  })

  it('says so when Save fails', async () => {
    vi.mocked(saveImages).mockImplementationOnce(() => {
      throw new Error('createObjectURL failed')
    })
    const { user } = await open()
    await user.click(save())
    expect(await dialog().findByRole('alert')).toHaveTextContent(share.failed)
  })
})

describe('the card studio: a card that can’t be drawn (T10.7b)', () => {
  it('says so with nothing to save or share, and the next choice that draws puts it right', async () => {
    vi.mocked(drawPlayerCard).mockImplementation((_, o) => (o.layout?.font === 'wide' ? Promise.resolve(mocks.blob) : Promise.reject(new Error('No image'))))
    const user = userEvent.setup()
    const s = played()
    render(<ShareCardDialog session={s} playerId={s.players[0].id} onClose={() => {}} />)
    expect(await dialog().findByRole('alert')).toHaveTextContent(share.failed)
    for (const b of [save(), shareBtn()]) expect(b).toBeDisabled()
    await user.click(radio(share.fontLabel, share.fonts.wide))
    expect(await preview()).toBeInTheDocument()
    expect(dialog().queryByRole('alert')).toBeNull()
    for (const b of [save(), shareBtn()]) expect(b).toBeEnabled()
  })

  it('a slow drawing of an earlier choice never replaces the picked one', async () => {
    const pending: Record<string, (b: Blob) => void> = {}
    const blobs = { story: new Blob(['story'], { type: 'image/png' }), post: new Blob(['post'], { type: 'image/png' }) }
    const user = userEvent.setup()
    const s = played()
    vi.mocked(drawPlayerCard).mockImplementation((_, o) => new Promise((resolve) => (pending[o.size] = resolve)))
    render(<ShareCardDialog session={s} playerId={s.players[0].id} onClose={() => {}} />)
    await waitFor(() => expect(pending.story).toBeDefined())
    await user.click(radio(share.sizeLabel, share.sizes.post))
    await waitFor(() => expect(pending.post).toBeDefined())
    await act(async () => pending.post(blobs.post))
    const src = (await preview()).getAttribute('src')
    await act(async () => pending.story(blobs.story))
    expect(await preview()).toHaveAttribute('src', src)
    await user.click(save())
    await waitFor(() => expect(saveImages).toHaveBeenCalledTimes(1))
    expect(vi.mocked(saveImages).mock.calls[0][0][0].blob).toBe(blobs.post)
  })
})

describe('the card studio: the Sticker (T10.7b)', () => {
  const sticker = new Blob(['sticker'], { type: 'image/png' })
  beforeEach(() => {
    vi.mocked(drawPlayerCard).mockImplementation((_, o) => Promise.resolve(o.layout?.look === 'sticker' ? sticker : mocks.blob))
  })
  const pick = async (user: User, look: CardLook) => {
    await openTab(user, 'layout')
    await user.click(radio(L.lookLabel, L.looks[look]))
    await waitFor(() => expect(lastOpts().layout?.look).toBe(look))
  }

  it('has no Story or Post, says how to use it, and has nothing to move, size or reset', async () => {
    const { user } = await open()
    await openTab(user, 'layout')
    expect(dialog().queryByText(L.stickerHint)).toBeNull()
    await pick(user, 'sticker')
    expect(dialog().getByText(L.stickerHint)).toBeInTheDocument()
    expect(dialog().queryByRole('radiogroup', { name: share.sizeLabel })).toBeNull()
    for (const name of [share.sizes.story, share.sizes.post]) expect(dialog().queryByRole('radio', { name, hidden: true })).toBeNull()
    for (const name of [L.move, L.reset]) expect(dialog().queryByRole('button', { name })).toBeNull()
    expect(dialog().queryByRole('slider', { name: L.size })).toBeNull()
  })

  it('takes the court and the font, and shows the name, the last games and the win rate', async () => {
    const { user } = await open()
    await pick(user, 'sticker')
    await openTab(user, 'court')
    await user.click(radio(share.backgroundLabel, BACKGROUNDS[2].label))
    await openTab(user, 'font')
    await user.click(radio(share.fontLabel, share.fonts.marker))
    await waitFor(() => expect(lastOpts()).toMatchObject({ background: { kind: 'builtin', id: BACKGROUNDS[2].id }, layout: { look: 'sticker', font: 'marker' } }))
    await openTab(user, 'show')
    const boxes = within(dialog().getByRole('group', { name: L.showLabel })).getAllByRole('checkbox')
    expect(boxes.map((b) => (b as HTMLInputElement).labels![0].textContent!.trim()).sort()).toEqual([L.parts.name, L.parts.results, L.parts.winRate].sort())
  })

  it('is saved and shared as the player’s card', async () => {
    const { user } = await open()
    await pick(user, 'sticker')
    await waitFor(() => expect(save()).toBeEnabled())
    await user.click(save())
    await waitFor(() => expect(saveImages).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(shareBtn()).toBeEnabled())
    await user.click(shareBtn())
    await waitFor(() => expect(shareOrDownloadMany).toHaveBeenCalledTimes(1))
    for (const fn of [saveImages, shareOrDownloadMany]) {
      const [[image]] = vi.mocked(fn).mock.calls[0]
      expect(image.blob).toBe(sticker)
      expect(image.fileName).toBe(share.playerFileName(HARD))
    }
  })

  it('picking another layout brings the sizes back as they were', async () => {
    const { user } = await open()
    await user.click(radio(share.sizeLabel, share.sizes.post))
    await pick(user, 'sticker')
    await pick(user, 'big')
    expect(radio(share.sizeLabel, share.sizes.post)).toBeChecked()
    expect(lastOpts().size).toBe('post')
  })
})

describe('the card studio: what it remembers (T10.7b)', () => {
  it('the font, the layout and the hidden parts come back; the tab, the size and the court start afresh', async () => {
    const { user, unmount } = await open()
    await user.click(radio(share.fontLabel, share.fonts.speed))
    await user.click(radio(share.sizeLabel, share.sizes.post))
    await openTab(user, 'court')
    await user.click(radio(share.backgroundLabel, BACKGROUNDS[1].label))
    await openTab(user, 'layout')
    await user.click(radio(L.lookLabel, L.looks.strip))
    await openTab(user, 'show')
    await user.click(dialog().getByRole('checkbox', { name: L.parts.results }))
    await waitFor(() => expect(loadCardLayout()).toMatchObject({ look: 'strip', font: 'speed', hidden: ['results'] }))
    unmount()
    vi.mocked(drawPlayerCard).mockClear()

    const again = await open()
    expect(vi.mocked(drawPlayerCard).mock.calls[0][1]).toMatchObject({
      size: 'story',
      background: { kind: 'builtin', id: BACKGROUNDS[0].id },
      layout: { look: 'strip', font: 'speed', hidden: ['results'] },
    })
    expect(tab('font')).toHaveAttribute('aria-selected', 'true')
    expect(radio(share.fontLabel, share.fonts.speed)).toBeChecked()
    expect(radio(share.sizeLabel, share.sizes.story)).toBeChecked()
    await openTab(again.user, 'court')
    expect(radio(share.backgroundLabel, BACKGROUNDS[0].label)).toBeChecked()
    await openTab(again.user, 'show')
    expect(dialog().getByRole('checkbox', { name: L.parts.results })).not.toBeChecked()
  })

  it('a Sticker opens as a Sticker', async () => {
    saveCardLayout(setLook(defaultLayout(), 'sticker'))
    const { user } = await open()
    expect(lastOpts().layout?.look).toBe('sticker')
    expect(dialog().queryByRole('radiogroup', { name: share.sizeLabel })).toBeNull()
    await openTab(user, 'layout')
    expect(radio(L.lookLabel, L.looks.sticker)).toBeChecked()
  })
})

describe('the card studio: focus and the way out (T10.7b)', () => {
  function Page({ session }: { session: Session }) {
    const [shown, setShown] = useState(false)
    return (
      <>
        <button type="button" onClick={() => setShown(true)}>
          Card
        </button>
        <a href="/elsewhere">Elsewhere</a>
        {shown && <ShareCardDialog session={session} playerId={session.players[0].id} onClose={() => setShown(false)} />}
      </>
    )
  }
  const opener = () => screen.getByRole('button', { name: 'Card' })
  async function openFromPage() {
    const user = userEvent.setup()
    render(<Page session={played()} />)
    await user.click(opener())
    await preview()
    return user
  }

  it('is a modal dialog that takes the focus and keeps it, forwards and back', async () => {
    const user = await openFromPage()
    expect(dialogEl()).toHaveAttribute('aria-modal', 'true')
    expect(dialogEl()).toContainElement(document.activeElement as HTMLElement)
    for (const shift of [false, true]) {
      const seen = new Set<Element | null>()
      for (let i = 0; i < 12; i++) {
        await user.tab({ shift })
        expect(dialogEl(), `Tab ${i + 1}${shift ? ' back' : ''}`).toContainElement(document.activeElement as HTMLElement)
        seen.add(document.activeElement)
      }
      const stops = [radio(share.sizeLabel, share.sizes.story), tab('font'), radio(share.fontLabel, share.fonts.stadium), save(), shareBtn()]
      for (const el of [...stops, dialog().getByRole('button', { name: board.score.close })]) expect(seen.has(el), el.outerHTML.slice(0, 90)).toBe(true)
    }
  })

  it.each(['Escape', 'the backdrop', 'Close'])('%s closes it, and the focus goes back to what opened it', async (how) => {
    const user = await openFromPage()
    // A click inside isn't a way out. (On the title: a click on the picture opens it full screen, T13.1.)
    await user.click(dialog().getByRole('heading', { name: share.dialogTitle }))
    await openTab(user, 'show')
    expect(dialogEl()).toBeInTheDocument()
    if (how === 'Escape') await user.keyboard('{Escape}')
    else if (how === 'Close') await user.click(dialog().getByRole('button', { name: board.score.close }))
    else await user.click(dialogEl().parentElement!)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(opener()).toHaveFocus()
    expect(saveImages).not.toHaveBeenCalled()
    expect(shareOrDownloadMany).not.toHaveBeenCalled()
  })
})
