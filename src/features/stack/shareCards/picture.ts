import { CARD_SIZES, STICKER_SIZE, type CardSize } from './cardData'
import type { CardLook } from './layout'

/** The size, the layout (null for the standings) and the kind of court a card's pictures were drawn with. */
export interface DrawnAs {
  size: CardSize
  look: CardLook | null
  /** Light text on a dark court. */
  dark: boolean
}

/** A drawn picture's own size, and for a sticker, which is clear around the card, the checks that show it: dark under light text. */
export function pictureOf({ size, look, dark }: DrawnAs): { width: number; height: number; checks: 'dark' | 'light' | null } {
  return look === 'sticker' ? { ...STICKER_SIZE, checks: dark ? 'dark' : 'light' } : { ...CARD_SIZES[size], checks: null }
}
