// T12.6 The Live link dialog has two parts (TASKS.md Milestone 12; SPEC §6 rows 2026-12-30 and 2026-12-31). Do: "the
// players' link as today, view-only, with its QR; and Add a co-host, which shows a second link, with a line … Both links
// get Send link (the phone's share sheet) beside Copy link." My choices: "the co-host link has no QR and stays behind its
// button … Send link is left out where the browser has no share sheet"; "Add a co-host is left out once the live session
// has stopped here"; "the live status stands at the top of the Live link dialog, above both links".
// Names from the approved plan: each part is a region named by `live.playersTitle` or `live.cohost.title`, with its own link
// field (`live.linkLabel`, `live.cohost.linkLabel`), Copy link, Send link (`navigator.share({ title, url })`) and its own
// message (`live.copied`, `live.copyFailed`, `live.sendFailed`). Pressing `live.cohost.add` shows the note, the field and
// the buttons in its place and moves focus to the field. Going live, the QR and the status words are GoLivePanel.test.tsx's.
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts } from '../engine'
import { GoLivePanel } from './GoLivePanel'
import type { LiveStatus } from './publisher'
import type { LiveController } from './useLiveStack'

const { live: copy } = paddleStack

// qr-creator draws on a real canvas, which jsdom lacks.
const qrRender = vi.fn<(options: { text: string }, canvas: HTMLElement) => void>()
vi.mock('qr-creator', () => ({ default: { render: (options: { text: string }, canvas: HTMLElement) => qrRender(options, canvas) } }))
vi.mock('../../../components/Turnstile', () => ({ Turnstile: () => <div data-testid="turnstile" /> }))

const KEY = { code: 'CODE123', secret: 'SECRET456', version: 3 }
const PLAYERS_LINK = `${window.location.origin}/paddle-stack/live/CODE123`
const COHOST_LINK = `${window.location.origin}/paddle-stack?host=CODE123#key=SECRET456`

const session = (title = 'Tuesday Open Play') =>
  fillCourts(createSession({ format: 'fair', courts: 1, title, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'] }))

function controller(over: Partial<LiveController> = {}): LiveController {
  return {
    key: KEY,
    status: { state: 'live' },
    error: null,
    goLive: vi.fn(async () => {}),
    submit: vi.fn(),
    end: vi.fn(),
    forget: vi.fn(),
    adopt: vi.fn(),
    ...over,
  }
}
const panel = (over?: Partial<LiveController>, title?: string) => <GoLivePanel session={session(title)} live={controller(over)} />

// ---------- the browser's clipboard and share sheet ----------

const setNav = (key: 'clipboard' | 'share', value: unknown) => Object.defineProperty(navigator, key, { value, configurable: true, writable: true })
const writeText = vi.fn<(text: string) => Promise<void>>()
const share = vi.fn<(data: ShareData) => Promise<void>>()

// ---------- the two parts ----------

type Part = 'players' | 'cohost'
const PARTS: [Part, string][] = [
  ['players', PLAYERS_LINK],
  ['cohost', COHOST_LINK],
]
const titleOf = (part: Part) => (part === 'players' ? copy.playersTitle : copy.cohost.title)
const region = (part: Part) => screen.getByRole('region', { name: titleOf(part) })
const inPart = (part: Part) => within(region(part))
const click = (part: Part, name: string) => fireEvent.click(inPart(part).getByRole('button', { name }))
const addButton = () => screen.queryByRole('button', { name: copy.cohost.add })
const cohostField = () => screen.queryByLabelText<HTMLInputElement>(copy.cohost.linkLabel)
const settled = () => act(async () => {})
const MESSAGES = () => [copy.copied, copy.copyFailed, copy.sendFailed]
/** What each part says after its buttons were used. */
const messages = (part: Part) => MESSAGES().filter((text) => inPart(part).queryByText(text))

function openBoth(over?: Partial<LiveController>) {
  const view = render(panel(over))
  click('cohost', copy.cohost.add)
  return view
}

beforeEach(() => {
  qrRender.mockReset()
  writeText.mockReset().mockResolvedValue()
  share.mockReset().mockResolvedValue()
  setNav('clipboard', { writeText })
  setNav('share', share)
})
afterEach(() => {
  setNav('clipboard', undefined)
  setNav('share', undefined)
})

describe('the Live link dialog has two parts (T12.6)', () => {
  it('the live status first, then the players’ link, then the co-host part', () => {
    render(panel())
    const status = screen.getByLabelText(copy.status.label)
    const inOrder = [status, region('players'), region('cohost')]
    for (let i = 1; i < inOrder.length; i++) {
      expect(inOrder[i - 1].compareDocumentPosition(inOrder[i]) & Node.DOCUMENT_POSITION_FOLLOWING, `part ${i}`).toBeTruthy()
    }
    for (const part of inOrder.slice(1)) expect(part).not.toContainElement(status)
  })

  it('the players’ part has their link and its QR, as before', () => {
    render(panel())
    expect(inPart('players').getByLabelText<HTMLInputElement>(copy.linkLabel).value).toBe(PLAYERS_LINK)
    expect(inPart('players').getByLabelText(copy.qrLabel).tagName).toBe('CANVAS')
  })

  it('the co-host link stays behind its button: until then the key is nowhere on the page', () => {
    const { container } = render(panel())
    expect(inPart('cohost').getByRole('button', { name: copy.cohost.add })).toBeEnabled()
    expect(cohostField()).toBeNull()
    expect(screen.queryByText(copy.cohost.note)).toBeNull()
    expect(inPart('cohost').queryByRole('button', { name: copy.copyLink })).toBeNull()
    expect(container.innerHTML).not.toContain(KEY.secret)
  })

  it('Add a co-host shows the note, the link and its buttons in its place, with focus in the link field', () => {
    openBoth()
    expect(addButton()).toBeNull()
    expect(inPart('cohost').getByText(copy.cohost.note)).toBeInTheDocument()
    const field = inPart('cohost').getByLabelText<HTMLInputElement>(copy.cohost.linkLabel)
    expect(field.value).toBe(COHOST_LINK)
    expect(field.readOnly).toBe(true)
    expect(field).toHaveFocus()
    expect(inPart('cohost').getByRole('button', { name: copy.copyLink })).toBeEnabled()
    expect(inPart('cohost').getByRole('button', { name: copy.sendLink })).toBeEnabled()
  })

  it('the co-host link has no QR, and the players’ link and QR never have the key', () => {
    const { container } = openBoth()
    expect(container.querySelectorAll('canvas')).toHaveLength(1)
    expect(region('cohost').querySelector('canvas, img')).toBeNull()
    expect(qrRender).toHaveBeenCalled()
    for (const [options] of qrRender.mock.calls) expect(options.text).toBe(PLAYERS_LINK)
    expect(inPart('players').getByLabelText<HTMLInputElement>(copy.linkLabel).value).toBe(PLAYERS_LINK)
    expect(region('players').innerHTML).not.toContain(KEY.secret)
  })

  it('a co-host can add more co-hosts, with the same link', () => {
    openBoth({ key: { ...KEY, cohost: true } })
    expect(cohostField()!.value).toBe(COHOST_LINK)
  })
})

describe('when Add a co-host is offered (T12.6)', () => {
  it.each<[string, LiveStatus | null]>([
    ['before the first publish', null],
    ['live', { state: 'live' }],
    ['reconnecting', { state: 'reconnecting' }],
  ])('%s: yes', (_label, status) => {
    render(panel({ status }))
    expect(addButton()).toBeInTheDocument()
  })

  it.each(['ended', 'forbidden', 'not_found', 'limit_reached', 'too_large', 'invalid_snapshot', 'cannot_follow'] as const)(
    'stopped here (%s): no, and the players’ link stays',
    (reason) => {
      render(panel({ status: { state: 'stopped', reason } }))
      expect(addButton()).toBeNull()
      expect(cohostField()).toBeNull()
      expect(inPart('players').getByLabelText<HTMLInputElement>(copy.linkLabel).value).toBe(PLAYERS_LINK)
    },
  )

  it('a co-host link already shown goes too when the live session stops', () => {
    const { container, rerender } = openBoth()
    rerender(panel({ status: { state: 'stopped', reason: 'forbidden' } }))
    expect(cohostField()).toBeNull()
    expect(addButton()).toBeNull()
    expect(container.innerHTML).not.toContain(KEY.secret)
  })

  it('not live yet: no co-host part, only Go live', () => {
    render(panel({ key: null, status: null }))
    expect(addButton()).toBeNull()
    expect(screen.queryByRole('region', { name: copy.cohost.title })).toBeNull()
    expect(screen.getByRole('button', { name: copy.goLive })).toBeEnabled()
  })
})

describe.each(PARTS)('Copy link, %s (T12.6)', (part, link) => {
  const other: Part = part === 'players' ? 'cohost' : 'players'

  it('copies that part’s link, and says so in that part only', async () => {
    openBoth()
    click(part, copy.copyLink)
    await settled()
    expect(writeText.mock.calls).toEqual([[link]])
    expect(messages(part)).toEqual([copy.copied])
    expect(messages(other)).toEqual([])
  })

  it.each([
    ['refused', () => writeText.mockRejectedValue(new DOMException('Write permission denied.', 'NotAllowedError'))],
    ['no clipboard', () => setNav('clipboard', undefined)],
  ])('that fails (%s) says so in that part only, and the link is still in its field', async (_label, fail) => {
    fail()
    openBoth()
    click(part, copy.copyLink)
    await settled()
    expect(messages(part)).toEqual([copy.copyFailed])
    expect(messages(other)).toEqual([])
    expect(inPart(part).getByRole<HTMLInputElement>('textbox').value).toBe(link)
  })
})

describe.each(PARTS)('Send link, %s (T12.6)', (part, link) => {
  const other: Part = part === 'players' ? 'cohost' : 'players'

  it('opens the share sheet with that part’s link and a title, and says nothing once shared', async () => {
    openBoth()
    click(part, copy.sendLink)
    await settled()
    expect(share).toHaveBeenCalledTimes(1)
    const [data] = share.mock.calls[0]
    expect(Object.keys(data).sort()).toEqual(['title', 'url'])
    expect(data.url).toBe(link)
    expect(data.title).toMatch(/\w/)
    expect(data.title).not.toContain(KEY.secret)
    expect(messages(part)).toEqual([])
    expect(writeText).not.toHaveBeenCalled()
  })

  it('has a title for a session without one too', async () => {
    render(panel(undefined, ''))
    if (part === 'cohost') click('cohost', copy.cohost.add)
    click(part, copy.sendLink)
    await settled()
    expect(share.mock.calls[0][0].title).toMatch(/\w/)
  })

  it('closed without sending (cancelled): says nothing', async () => {
    share.mockRejectedValue(new DOMException('Share canceled', 'AbortError'))
    openBoth()
    click(part, copy.sendLink)
    await settled()
    expect(share).toHaveBeenCalledTimes(1)
    expect(messages(part)).toEqual([])
    expect(messages(other)).toEqual([])
  })

  it('failed for another reason: says so in that part only, until a send that works', async () => {
    share.mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'))
    openBoth()
    click(part, copy.sendLink)
    await settled()
    expect(messages(part)).toEqual([copy.sendFailed])
    expect(messages(other)).toEqual([])
    click(part, copy.sendLink)
    await settled()
    expect(share).toHaveBeenCalledTimes(2)
    expect(messages(part)).toEqual([])
  })

  it('isn’t there in a browser without a share sheet, and Copy link is', () => {
    setNav('share', undefined)
    openBoth()
    expect(inPart(part).queryByRole('button', { name: copy.sendLink })).toBeNull()
    expect(inPart(part).getByRole('button', { name: copy.copyLink })).toBeEnabled()
  })
})
