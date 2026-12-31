// T12.6, beside the test-writer's StackPage.cohost.t126.test.tsx: a venue's session, a session that ends while the
// question is open, a link opened again inside Messenger, and where the reason for a refused link stands.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { createSession, fillCourts, recordScore } from './engine'
import { LiveError, type LiveHandlers, type LiveStackView } from './live/api'
import { loadLiveKey, saveLiveKey } from './live/liveKey'
import { buildSnapshot } from './live/snapshot'
import { StackPage } from './StackPage'
import { loadStack, saveStack, saveVoicePref } from './storage'

const getLiveStack = vi.fn()
const checkLiveKey = vi.fn()
const publishLiveStack = vi.fn()
vi.mock('./live/api', async () => ({
  ...(await vi.importActual<typeof import('./live/api')>('./live/api')),
  getLiveStack: (...a: unknown[]) => getLiveStack(...a),
  checkLiveKey: (...a: unknown[]) => checkLiveKey(...a),
  publishLiveStack: (...a: unknown[]) => publishLiveStack(...a),
  subscribeLiveStack: (_code: string, handlers: LiveHandlers) => {
    channel = handlers
    return () => {}
  },
}))
let channel: LiveHandlers | null = null
const announce = vi.fn()
vi.mock('./voice', async (original) => ({ ...(await original<typeof import('./voice')>()), canSpeak: () => true, announce: (text: string) => announce(text) }))
vi.mock('qr-creator', () => ({ default: { render: vi.fn() } }))

const { board, cohost: copy, ended, handoff, session: header, start } = paddleStack
const LINK = '/paddle-stack?host=CODE#key=SECRET'
const friday = fillCourts(createSession({ format: 'fair', courts: 1, title: 'Friday Night', names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'] }))
const tuesday = fillCourts(createSession({ format: 'fair', courts: 1, title: 'Tuesday', names: ['Rey', 'Sol', 'Tim', 'Uma'] }))
const view = (over: Partial<LiveStackView> = {}): LiveStackView => ({
  title: 'Friday Night',
  courts: 1,
  snapshot: buildSnapshot(friday),
  version: 3,
  ended: false,
  expiresAt: '2027-01-01T12:00:00Z',
  venue: null,
  ...over,
})
const open = () => {
  window.history.replaceState(null, '', LINK)
  return render(
    <MemoryRouter initialEntries={[LINK]}>
      <StackPage />
    </MemoryRouter>,
  )
}
const title = (name: string) => screen.findByRole('heading', { level: 1, name })

beforeEach(() => {
  // Node 25's own `localStorage` shadows jsdom's here and has no methods.
  const items = new Map<string, string>()
  const storage = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k) }
  vi.stubGlobal('localStorage', storage)
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Safari/605.1.15')
  getLiveStack.mockReset().mockResolvedValue(view())
  checkLiveKey.mockReset().mockResolvedValue('ok')
  publishLiveStack.mockReset()
  announce.mockReset()
  channel = null
})

describe('a co-host link, beyond the everyday (T12.6)', () => {
  it('a venue’s session keeps its name and logo on the co-host’s device', async () => {
    getLiveStack.mockResolvedValue(view({ venue: { name: 'Claudex Courts', slug: 'claudex', logoPath: 'v/logo.webp' } }))
    const { container } = open()
    expect(await screen.findByText(handoff.venueOf('Claudex Courts'))).toBeInTheDocument()
    expect(container.querySelector('.stack-venue-logo')?.getAttribute('src')).toMatch(/\/venue-media\/v\/logo\.webp$/)
    expect(loadLiveKey()).toMatchObject({ cohost: true, venue: { name: 'Claudex Courts', logoPath: 'v/logo.webp' } })
  })

  it('a session that ends while the question is open opens as its recap', async () => {
    saveStack({ session: tuesday, ended: false })
    open()
    await screen.findByRole('alertdialog', { name: copy.ask })
    getLiveStack.mockResolvedValue(view({ version: 4, ended: true }))
    fireEvent.click(screen.getByRole('button', { name: copy.replace }))
    expect(await screen.findByRole('button', { name: ended.again })).toBeInTheDocument()
    expect(await title('Friday Night')).toBeInTheDocument()
    expect(loadStack()!.ended).toBe(true)
    expect(publishLiveStack).not.toHaveBeenCalled()
  })

  it('focus goes to the board’s title after Keep, after Replace and after closing the note', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) [FBAN/MessengerForiOS;FBAV/500.0]')
    saveStack({ session: tuesday, ended: false })
    const first = open()
    fireEvent.click(await screen.findByRole('button', { name: copy.keep }))
    expect(await title('Tuesday')).toHaveFocus()
    first.unmount()
    open()
    fireEvent.click(await screen.findByRole('button', { name: copy.replace }))
    expect(await title('Friday Night')).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: copy.inApp.close }))
    expect(await title('Friday Night')).toHaveFocus()
  })

  it('opened again inside Messenger, on the device that holds the session: the way out shows again', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) [FBAN/MessengerForiOS;FBAV/500.0]')
    saveStack({ session: friday, ended: false })
    saveLiveKey({ code: 'CODE', secret: 'SECRET', version: 3, cohost: true })
    open()
    expect(await screen.findByRole('region', { name: copy.inApp.label })).toBeInTheDocument()
    await act(async () => {})
    expect(checkLiveKey).not.toHaveBeenCalled()
    expect(screen.getByText(header.cohost)).toBeInTheDocument()
  })

  it.each([
    ['Start over', () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true)
      fireEvent.click(screen.getByRole('button', { name: header.menu }))
      fireEvent.click(within(screen.getByRole('dialog', { name: header.menu })).getByRole('button', { name: paddleStack.restart }))
    }],
    ['a new session after the recap', async () => {
      await waitFor(() => expect(channel).not.toBeNull())
      act(() => channel!.onSnapshot({ version: 4, snapshot: buildSnapshot(friday), ended: true }))
      fireEvent.click(await screen.findByRole('button', { name: ended.again }))
    }],
  ])('the note inside Messenger never offers the last session’s key on a session of their own: %s', async (_label, leave) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) [FBAN/MessengerForiOS;FBAV/500.0]')
    open()
    expect(await screen.findByRole('region', { name: copy.inApp.label })).toBeInTheDocument()
    await leave()
    fireEvent.change(await screen.findByRole('textbox', { name: start.namesLabel }), { target: { value: 'Rey\nSol\nTim\nUma' } })
    fireEvent.click(screen.getByRole('button', { name: /^Start with / }))
    expect(await title(paddleStack.title)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: copy.inApp.label })).toBeNull()
  })

  it('the note inside Messenger goes once the link’s key no longer works', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) [FBAN/MessengerForiOS;FBAV/500.0]')
    publishLiveStack.mockRejectedValue(new LiveError('forbidden'))
    open()
    expect(await screen.findByRole('region', { name: copy.inApp.label })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(board.addLabel), { target: { value: 'Fay' } })
    fireEvent.click(screen.getByRole('button', { name: board.addSubmit }))
    await waitFor(() => expect(screen.queryByRole('region', { name: copy.inApp.label })).toBeNull())
    expect(await title('Friday Night')).toBeInTheDocument()
  })

  it.each(['the read', 'the channel', 'a change made here'])('Voice on: games other hosts started while the question was open aren’t called out on joining (%s first), later ones are', async (first) => {
    saveVoicePref(true)
    saveStack({ session: tuesday, ended: false })
    open()
    await screen.findByRole('alertdialog', { name: copy.ask })
    const waited = fillCourts(recordScore(friday, friday.games[0].id, 11, 5))
    const fresh = view({ version: 4, snapshot: buildSnapshot(waited) })
    let answer: (v: LiveStackView) => void = () => {}
    getLiveStack.mockImplementation(() => new Promise<LiveStackView>((done) => (answer = done)))
    fireEvent.click(screen.getByRole('button', { name: copy.replace }))
    await waitFor(() => expect(channel).not.toBeNull())
    if (first === 'a change made here') {
      // The other host's board comes while this one's is on its way, and waits for the answer: too old.
      let refuse: () => void = () => {}
      publishLiveStack.mockImplementationOnce(() => new Promise((_, no) => (refuse = () => no(new LiveError('stale_version')))))
      fireEvent.change(screen.getByLabelText(board.addLabel), { target: { value: 'Fay' } })
      fireEvent.click(screen.getByRole('button', { name: board.addSubmit }))
      await waitFor(() => expect(publishLiveStack).toHaveBeenCalledTimes(1))
      act(() => channel!.onSnapshot(fresh))
      expect(loadStack()!.session.games).toHaveLength(1)
      await act(async () => refuse())
    }
    if (first === 'the channel') act(() => channel!.onSnapshot(fresh))
    await act(async () => answer(fresh))
    expect(loadStack()!.session.games).toHaveLength(2)
    expect(announce).not.toHaveBeenCalled()

    const later = fillCourts(recordScore(waited, waited.games[1].id, 11, 6))
    act(() => channel!.onSnapshot({ version: 5, snapshot: buildSnapshot(later), ended: false }))
    expect(announce).toHaveBeenCalledTimes(1)
  })

  it('the reason a link was refused goes once a session of their own starts', async () => {
    checkLiveKey.mockResolvedValue('forbidden')
    open()
    await screen.findByRole('alert')
    fireEvent.change(screen.getByRole('textbox', { name: start.namesLabel }), { target: { value: 'Rey\nSol\nTim\nUma' } })
    fireEvent.click(screen.getByRole('button', { name: /^Start with / }))
    expect(await title(paddleStack.title)).toBeInTheDocument()
    expect(screen.queryByText(copy.bad)).toBeNull()
  })

  it('the reason a link was refused stands above the start form', async () => {
    checkLiveKey.mockResolvedValue('forbidden')
    open()
    const why = await screen.findByRole('alert')
    await waitFor(() => expect(why).toHaveTextContent(copy.bad))
    const form = screen.getByRole('button', { name: start.submit })
    expect(why.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
