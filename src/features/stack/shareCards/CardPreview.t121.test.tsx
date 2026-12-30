// T12.1: with the panel faded, a sticker's text stands on the preview's checkerboard, so the checks go dark under a
// court's light text and light under dark text, whatever the site's theme (the colours' contrast: e2e/share-cards.spec.ts).
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { paddleStack } from '../../../config/paddleStack'
import { createSession, fillCourts, recordScore } from '../engine'
import { CARD_THEMES } from './backgrounds'
import { CARD_LAYOUT_KEY, defaultLayout, setLook, setOpacity, type CardLook } from './layout'
import { ShareCardDialog } from './ShareCardDialog'

vi.mock('./drawCard', () => ({ drawPlayerCard: () => Promise.resolve(new Blob(['card'])), drawGroupCard: () => Promise.resolve(new Blob(['card'])) }))
const { share } = paddleStack

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:card')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => vi.unstubAllGlobals())

const open = (look: CardLook) => {
  const saved = JSON.stringify(setOpacity(setLook(defaultLayout(), look), 0))
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === CARD_LAYOUT_KEY ? saved : null), setItem: () => {} })
  let s = fillCourts(createSession({ format: 'fair', courts: 1, names: ['Ana', 'Ben', 'Cy', 'Dee'] }))
  s = recordScore(s, s.games[0].id, 11, 4)
  render(<ShareCardDialog session={s} playerId={s.players[0].id} onClose={() => {}} />)
  return screen.findByRole('img', { name: share.previewAlt })
}
const frame = () => screen.getByRole('img', { name: share.previewAlt }).parentElement!

it('a sticker’s checks follow its court: dark under light text, light under dark text', async () => {
  await open('sticker')
  await userEvent.click(screen.getByRole('tab', { name: share.tabs.court }))
  for (const id of ['night', 'sage', 'clay', 'sand'] as const) {
    await userEvent.click(screen.getByRole('radio', { name: share.backgrounds[id] }))
    await waitFor(() => expect(frame(), id).toHaveClass(CARD_THEMES[id].dark ? 'sc-checks-dark' : 'sc-checks-light'))
    expect(frame().className.match(/sc-checks/g), id).toHaveLength(1)
  }
  expect(Object.entries(CARD_THEMES).filter(([, t]) => t.dark).map(([id]) => id)).toEqual(['clay', 'night', 'photo'])
})

it('the other layouts have no checks', async () => {
  await open('tiles')
  expect(frame().className).toBe('sc-frame')
})
