// T12.1: a saved card background between two steps (a hand-edited save) opens on the nearest one, so the slider and the
// picture agree: a range input can only stand on a step.
import { expect, it, vi } from 'vitest'
import { CARD_LAYOUT_KEY, defaultLayout, loadCardLayout, setLook } from './layout'

it.each([
  [52, 50],
  [53, 55],
  [0.4, 0],
  [99.9, 100],
])('a saved %d opens at %d', (saved, opens) => {
  const layout = { ...setLook(defaultLayout(), 'strip'), opacity: saved }
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === CARD_LAYOUT_KEY ? JSON.stringify(layout) : null) })
  expect(loadCardLayout()).toEqual({ ...layout, opacity: opens })
  vi.unstubAllGlobals()
})
