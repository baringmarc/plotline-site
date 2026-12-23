// Mine (T10.7a): small text that sits straight on the organizer's photo has the card's own colour faded in behind it
// (`fade` in drawCard.ts). Even a white photo that isn't darkened then gives 4.5:1.
import { expect, it } from 'vitest'
import { CARD_THEMES } from './backgrounds'

const hex = (c: string) => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16))
const light = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

it.each(['text', 'small'] as const)('%s reads at 4.5:1 or more on a white photo', (role) => {
  const { fade, [role]: colour } = CARD_THEMES.photo
  const [r, g, b, a] = fade.match(/[\d.]+/g)!.map(Number)
  const behind = [r, g, b].map((v) => v * a + 255 * (1 - a))
  expect((light(hex(colour)) + 0.05) / (light(behind) + 0.05)).toBeGreaterThanOrEqual(4.5)
})
