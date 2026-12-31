// T12.6 The note on the board inside Messenger, Facebook or Instagram (TASKS.md Milestone 12, "Plan approved": user,
// 2026-12-31): "says the session stays in that app's browser and that Safari or Chrome needs the link pasted there, with
// Copy link (the co-host link) and Close". When it shows is the page's, in StackPage.cohost.t126.test.tsx.
// Names from the approved plan: `InAppNote({ link, onClose })`, a region; copy `paddleStack.cohost.inApp.{label, note,
// close}`, and `paddleStack.live.{copyLink, copied, copyFailed}` for its Copy button.
import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { InAppNote } from './InAppNote'

const { cohost, live } = paddleStack
const LINK = 'https://plotline.fit/paddle-stack?host=CODE123#key=SECRET456'

const setClipboard = (value: unknown) => Object.defineProperty(navigator, 'clipboard', { value, configurable: true, writable: true })
const writeText = vi.fn<(text: string) => Promise<void>>()
const onClose = vi.fn()
const note = () => within(screen.getByRole('region', { name: cohost.inApp.label }))
const copyLink = () => fireEvent.click(note().getByRole('button', { name: live.copyLink }))

beforeEach(() => {
  onClose.mockReset()
  writeText.mockReset().mockResolvedValue()
  setClipboard({ writeText })
  render(<InAppNote link={LINK} onClose={onClose} />)
})
afterEach(() => {
  setClipboard(undefined)
})

describe('InAppNote (T12.6)', () => {
  it('is a region with its own name and the note', () => {
    expect(note().getByText(cohost.inApp.note)).toBeInTheDocument()
    expect(note().queryByText(live.copied)).toBeNull()
    expect(note().queryByText(live.copyFailed)).toBeNull()
  })

  it('Copy link copies the co-host link, whole, and says so', async () => {
    copyLink()
    expect(writeText.mock.calls).toEqual([[LINK]])
    expect(await note().findByText(live.copied)).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it.each([
    ['the app refuses', () => writeText.mockRejectedValue(new DOMException('Write permission denied.', 'NotAllowedError'))],
    ['the app has no clipboard', () => setClipboard(undefined)],
  ])('a copy that fails (%s) says so, and the link is there to select by hand', async (_label, fail) => {
    fail()
    copyLink()
    expect(await note().findByText(live.copyFailed)).toBeInTheDocument()
    expect(note().queryByText(live.copied)).toBeNull()
    const region = screen.getByRole('region', { name: cohost.inApp.label })
    const shown = [region.textContent, ...[...region.querySelectorAll('input, textarea')].map((el) => (el as HTMLInputElement).value)]
    expect(shown.some((text) => text?.includes(LINK))).toBe(true)
  })

  it('Close closes it, and copies nothing', () => {
    fireEvent.click(note().getByRole('button', { name: cohost.inApp.close }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(writeText).not.toHaveBeenCalled()
  })
})
