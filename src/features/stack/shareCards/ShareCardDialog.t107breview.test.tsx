// Mine (T10.7b): a Sticker has no background, so it offers the four courts and no photo; a photo picked before is back
// with any other layout. And a press on the box that doesn't move it, or a drag that ends where it began, leaves its
// saved place alone.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { paddleStack } from '../../../config/site'
import { createSession, fillCourts, recordScore } from '../engine'
import { BACKGROUNDS } from './backgrounds'
import { drawPlayerCard } from './drawCard'
import { cardBox, defaultLayout, loadCardLayout, moveCard, saveCardLayout, setLook, showPart } from './layout'
import { ShareCardDialog } from './ShareCardDialog'

const { share } = paddleStack
const photo = vi.hoisted(() => ({ width: 10, height: 10 }))
vi.mock('./drawCard', () => ({ drawPlayerCard: vi.fn(() => Promise.resolve(new Blob(['png']))), drawGroupCard: vi.fn() }))
vi.mock('./backgrounds', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./backgrounds')>()),
  loadPhoto: vi.fn(() => Promise.resolve(photo)),
  releasePhoto: vi.fn(),
}))

afterEach(() => {
  vi.unstubAllGlobals()
})

it('a Sticker offers only the courts, and the photo is back with another layout', async () => {
  URL.createObjectURL = vi.fn(() => 'blob:card')
  URL.revokeObjectURL = vi.fn()
  const user = userEvent.setup()
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ñiña', 'Ben', 'Cy', 'Dee'] }))
  s = recordScore(s, s.games[0].id, 11, 4)
  render(<ShareCardDialog session={s} playerId={s.players[0].id} onClose={() => {}} />)
  const open = (id: keyof typeof share.tabs) => user.click(screen.getByRole('tab', { name: share.tabs[id] }))
  const courts = () => within(screen.getByRole('radiogroup', { name: share.backgroundLabel })).getAllByRole('radio')
  const background = () => vi.mocked(drawPlayerCard).mock.calls.at(-1)?.[1].background

  await open('court')
  await user.upload(screen.getByLabelText(share.photoLabel), new File(['x'], 'me.jpg', { type: 'image/jpeg' }))
  await waitFor(() => expect(background()).toEqual({ kind: 'photo', image: photo }))

  await open('layout')
  await user.click(screen.getByRole('radio', { name: share.layout.looks.sticker }))
  await waitFor(() => expect(background()).toEqual({ kind: 'builtin', id: BACKGROUNDS[0].id }))
  await open('court')
  expect(courts()).toHaveLength(BACKGROUNDS.length)
  expect(courts()[0]).toBeChecked()
  expect(screen.queryByText(share.photoNote)).toBeNull()
  expect(screen.queryByRole('slider')).toBeNull()

  await open('layout')
  await user.click(screen.getByRole('radio', { name: share.layout.looks.tiles }))
  await waitFor(() => expect(background()).toEqual({ kind: 'photo', image: photo }))
  await open('court')
  expect(screen.getByRole('radio', { name: share.photoChoice })).toBeChecked()
})

it.each([
  ['a press', []],
  ['a drag back to where it began', [{ clientX: 140, clientY: 60 }, { clientX: 100, clientY: 100 }]],
])('%s leaves the saved place alone', async (_, moves) => {
  URL.createObjectURL = vi.fn(() => 'blob:card')
  URL.revokeObjectURL = vi.fn()
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) })
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ñiña', 'Ben', 'Cy', 'Dee'] }))
  s = recordScore(s, s.games[0].id, 11, 4)
  // At the bottom edge without the name; with it the card is taller, so it shows higher than it was left.
  const short = moveCard(showPart(setLook(defaultLayout(), 'tiles'), 'name', false), 'story', 0, 5000)
  const tall = showPart(short, 'name', true)
  expect(cardBox(tall, 'story')!.y).toBeLessThan(cardBox(short, 'story')!.y)
  saveCardLayout(tall)
  render(<ShareCardDialog session={s} playerId={s.players[0].id} onClose={() => {}} />)
  const box = await screen.findByRole('button', { name: share.layout.move })
  fireEvent.pointerDown(box, { pointerId: 1, button: 0, clientX: 100, clientY: 100 })
  for (const to of moves) fireEvent.pointerMove(box, { pointerId: 1, ...to })
  fireEvent.pointerUp(box, { pointerId: 1, clientX: 100, clientY: 100 })
  expect(cardBox(showPart(loadCardLayout(), 'name', false), 'story')).toEqual(cardBox(short, 'story'))
})
