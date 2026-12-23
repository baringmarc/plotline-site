/**
 * The share cards' four typefaces (T10.7a), named by feel. Sizes are in design units (a 360-wide card; a card pixel is
 * `UNIT` of them): `hero` the W–L on Big score, `name` the player's name, `stat` a smaller number. The measures are in
 * em, taken from the fonts themselves: `cap` a digit's height, `tall` an accented capital's, `desc` a g or y's tail.
 * The files come from Google Fonts (`loadCardFonts` in ../fonts.ts); the family's own fallbacks draw when they can't.
 */
import { paddleStack } from '../../../config/paddleStack'

export const CARD_FONT_IDS = ['stadium', 'wide', 'speed', 'marker'] as const
export type CardFontId = (typeof CARD_FONT_IDS)[number]
export const DEFAULT_CARD_FONT: CardFontId = 'stadium'

export interface CardFont {
  id: CardFontId
  label: string
  family: string
  weight: number
  style: 'normal' | 'italic'
  /** Letter spacing in em. */
  track: number
  hero: number
  name: number
  stat: number
  cap: number
  tall: number
  desc: number
}

const { fonts } = paddleStack.share

export const CARD_FONTS: Record<CardFontId, CardFont> = {
  stadium: { id: 'stadium', label: fonts.stadium, family: "Anton, Impact, 'Arial Black', sans-serif", weight: 400, style: 'normal', track: 0, hero: 226, name: 56, stat: 32, cap: 0.87, tall: 1.1, desc: 0.14 },
  wide: { id: 'wide', label: fonts.wide, family: "Unbounded, 'Arial Black', sans-serif", weight: 800, style: 'normal', track: -0.03, hero: 158, name: 34, stat: 21, cap: 0.77, tall: 1, desc: 0.19 },
  speed: { id: 'speed', label: fonts.speed, family: "Kanit, 'Arial Black', sans-serif", weight: 800, style: 'italic', track: -0.02, hero: 204, name: 48, stat: 30, cap: 0.66, tall: 0.92, desc: 0.24 },
  marker: { id: 'marker', label: fonts.marker, family: "'Permanent Marker', 'Comic Sans MS', cursive", weight: 400, style: 'normal', track: 0, hero: 196, name: 42, stat: 28, cap: 0.77, tall: 1.08, desc: 0.1 },
}

export const isCardFont = (id: unknown): id is CardFontId => (CARD_FONT_IDS as readonly unknown[]).includes(id)

/** A canvas (or CSS) font value. */
export const fontAt = (f: Pick<CardFont, 'style' | 'weight' | 'family'>, size: number) =>
  `${f.style === 'italic' ? 'italic ' : ''}${f.weight} ${size}px ${f.family}`
