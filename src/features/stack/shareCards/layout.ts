/**
 * How the player card is set out (T10.7a, SPEC §3 `/paddle-stack`): the font, one of four layouts, which parts are
 * hidden, how solid the panel behind them is (T12.1), and where Tiles and Strip sit on each size. Big score fills the card and stays put; Tiles (a panel) and Strip
 * (a band for photos) can be moved and resized, and every change keeps them on the card. The W–L, the logo and the link
 * always show; Sticker (T10.7b) is the card alone on a clear background. Positions are the top-left of the box in card pixels (`CARD_SIZES[size]`). Pure, apart from the load and
 * save helpers at the bottom, which never throw.
 */
import { DEFAULT_CARD_FONT, isCardFont, type CardFontId } from './cardFonts'
import { CARD_SIZES, type CardSize } from './cardData'

export const CARD_LOOKS = ['big', 'tiles', 'strip', 'sticker'] as const
export type CardLook = (typeof CARD_LOOKS)[number]
export const MOVABLE_LOOKS = ['tiles', 'strip'] as const satisfies readonly CardLook[]
export type MovableLook = (typeof MOVABLE_LOOKS)[number]

/** What can be hidden, in the order it's offered. */
export const CARD_PARTS = ['name', 'results', 'winRate', 'streak', 'diff', 'title', 'date'] as const
export type CardPartId = (typeof CARD_PARTS)[number]

/** The parts each layout draws. */
export const LOOK_PARTS: Record<CardLook, readonly CardPartId[]> = {
  big: CARD_PARTS,
  tiles: CARD_PARTS,
  strip: ['name', 'results', 'title'],
  sticker: ['name', 'results', 'winRate'],
}

export const MIN_SCALE = 0.5
/** Tiles is 920 px wide, so 1.15 still fits the 1080 px card; Strip is the card's own width. */
export const MAX_SCALE: Record<MovableLook, number> = { tiles: 1.15, strip: 1 }

/** How solid the card's panel is, in percent, goes by this much. */
export const OPACITY_STEP = 5
const SOLID = 100

export interface CardSpot {
  x: number
  y: number
  scale: number
}

export interface CardLayout {
  look: CardLook
  font: CardFontId
  hidden: CardPartId[]
  /** How solid the panel is, 0–100: one value for the layouts that have one (T12.1). */
  opacity: number
  spots: Record<CardSize, Record<MovableLook, CardSpot>>
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** The boxes' measurements at scale 1, in card pixels; drawCard.ts draws from the same numbers. */
export const TILES = {
  width: 920,
  pad: 48,
  logo: 78,
  name: 132,
  tile: { story: 204, post: 156 },
  tileGap: 20,
  results: 46,
  foot: 36,
  gap: 30,
} as const
export const STRIP = { width: 1080, padX: 72, top: 54, bottom: 48, main: 216, gap: 36, foot: 66 } as const

const TILE_PARTS = ['winRate', 'streak', 'diff'] as const satisfies readonly CardPartId[]

const isLook = (v: unknown): v is CardLook => (CARD_LOOKS as readonly unknown[]).includes(v)
const isPart = (v: unknown): v is CardPartId => (CARD_PARTS as readonly unknown[]).includes(v)
export const isMovable = (look: CardLook): look is MovableLook => look === 'tiles' || look === 'strip'
/** Whether the layout stands on a panel that can be made see-through; Big score fills the card. */
export const hasPanel = (look: CardLook) => look !== 'big'
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Whether the layout draws a part (a session without a title has none to draw). */
export const partShown = (l: CardLayout, part: CardPartId, { hasTitle = true }: { hasTitle?: boolean } = {}) =>
  LOOK_PARTS[l.look].includes(part) && !l.hidden.includes(part) && (part !== 'title' || hasTitle)

/** The Tiles layout's tiles: the W–L, then the stats that aren't hidden. */
export const tileCount = (l: CardLayout) => 1 + TILE_PARTS.filter((p) => !l.hidden.includes(p)).length

/** The Tiles panel's height at scale 1; hidden parts close up. */
export function tilesHeight(l: CardLayout, size: CardSize): number {
  const rows = Math.ceil(tileCount(l) / 2)
  return (
    TILES.pad * 2 +
    TILES.logo +
    (l.hidden.includes('name') ? 0 : TILES.gap + TILES.name) +
    TILES.gap +
    rows * TILES.tile[size] +
    (rows - 1) * TILES.tileGap +
    (l.hidden.includes('results') ? 0 : TILES.gap + TILES.results) +
    TILES.gap +
    TILES.foot
  )
}

const stripHeight = STRIP.top + STRIP.main + STRIP.gap + STRIP.foot + STRIP.bottom

const boxSize = (l: CardLayout, look: MovableLook, size: CardSize) =>
  look === 'strip' ? { w: STRIP.width, h: stripHeight } : { w: TILES.width, h: tilesHeight(l, size) }

/** Tiles sits in the middle, a little low; Strip stands above what Instagram draws over a story's foot. */
const START: Record<CardSize, Record<MovableLook, CardSpot>> = {
  story: { tiles: { x: 80, y: 540, scale: 1 }, strip: { x: 0, y: 1920 - 276 - stripHeight, scale: 1 } },
  post: { tiles: { x: 80, y: 250, scale: 1 }, strip: { x: 0, y: 1350 - 120 - stripHeight, scale: 1 } },
}

const startSpots = (): CardLayout['spots'] => ({
  story: { tiles: { ...START.story.tiles }, strip: { ...START.story.strip } },
  post: { tiles: { ...START.post.tiles }, strip: { ...START.post.strip } },
})

export const defaultLayout = (): CardLayout => ({ look: 'big', font: DEFAULT_CARD_FONT, hidden: [], opacity: SOLID, spots: startSpots() })

/** A box pulled inside the card, shrunk first if it's too big for it. */
function fitSpot(l: CardLayout, look: MovableLook, size: CardSize, spot: CardSpot): CardSpot {
  const { width, height } = CARD_SIZES[size]
  const { w, h } = boxSize(l, look, size)
  const scale = clamp(spot.scale, MIN_SCALE, Math.min(MAX_SCALE[look], width / w, height / h))
  return { x: clamp(spot.x, 0, width - w * scale), y: clamp(spot.y, 0, height - h * scale), scale }
}

/** Every box pulled inside its card, for the parts showing (drawCard.ts). */
export function fitLayout(l: CardLayout): CardLayout {
  const spots = startSpots()
  for (const size of ['story', 'post'] as const) for (const look of MOVABLE_LOOKS) spots[size][look] = fitSpot(l, look, size, l.spots[size][look])
  return { ...l, hidden: [...l.hidden], spots }
}

/** The picked layout's box on the card, or null for Big score, which fills it, and Sticker, which has none around it. */
export function cardBox(l: CardLayout, size: CardSize): Rect | null {
  if (!isMovable(l.look)) return null
  const spot = fitSpot(l, l.look, size, l.spots[size][l.look])
  const { w, h } = boxSize(l, l.look, size)
  return { x: spot.x, y: spot.y, w: w * spot.scale, h: h * spot.scale }
}

/** The box's scale as it shows. */
export const cardScale = (l: CardLayout, look: MovableLook, size: CardSize) => fitSpot(l, look, size, l.spots[size][look]).scale

/**
 * A change to the box, from where it shows to where it fits. The saved place is otherwise left as it is: it's fitted for
 * the parts showing, so leaving one out and bringing it back doesn't move the box.
 */
function withSpot(l: CardLayout, size: CardSize, change: (s: CardSpot) => CardSpot): CardLayout {
  if (!isMovable(l.look)) return l
  const spot = fitSpot(l, l.look, size, change(fitSpot(l, l.look, size, l.spots[size][l.look])))
  return { ...l, spots: { ...l.spots, [size]: { ...l.spots[size], [l.look]: spot } } }
}

/** Moves the box; Big score and Sticker don't move. */
export const moveCard = (l: CardLayout, size: CardSize, dx: number, dy: number): CardLayout =>
  Number.isFinite(dx) && Number.isFinite(dy) ? withSpot(l, size, (s) => ({ ...s, x: s.x + dx, y: s.y + dy })) : l

export const resizeCard = (l: CardLayout, size: CardSize, scale: number): CardLayout =>
  Number.isFinite(scale) ? withSpot(l, size, (s) => ({ ...s, scale })) : l

/** Puts the picked layout's box back where it starts, at its own size, on this size of card. */
export const resetCard = (l: CardLayout, size: CardSize): CardLayout =>
  withSpot(l, size, () => ({ ...START[size][l.look as MovableLook] }))

export const setLook = (l: CardLayout, look: CardLook): CardLayout => (isLook(look) ? { ...l, look } : l)
export const setFont = (l: CardLayout, font: CardFontId): CardLayout => (isCardFont(font) ? { ...l, font } : l)

/** How solid the panel is, in percent, to the nearest step; the same whichever layout is picked. */
export function setOpacity(l: CardLayout, percent: number): CardLayout {
  if (!Number.isFinite(percent)) return l
  const opacity = clamp(Math.round(percent / OPACITY_STEP) * OPACITY_STEP, 0, SOLID)
  return opacity === l.opacity ? l : { ...l, opacity }
}

/** Hides a part or brings it back. */
export function showPart(l: CardLayout, part: CardPartId, show: boolean): CardLayout {
  if (!isPart(part) || show !== l.hidden.includes(part)) return l
  return { ...l, hidden: show ? l.hidden.filter((p) => p !== part) : [...l.hidden, part] }
}

// ---------- saved on the device ----------

export const CARD_LAYOUT_KEY = 'plotline.paddle-stack.card-layout'

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function parseSpot(v: unknown): CardSpot | null {
  if (!isObject(v) || !num(v.x) || !num(v.y) || !num(v.scale)) return null
  return { x: v.x, y: v.y, scale: v.scale }
}

const parseHidden = (v: unknown): CardPartId[] => (Array.isArray(v) ? [...new Set(v.filter(isPart))] : [])

const OLD_LOOKS = ['default', 'compact', 'list']

/**
 * A layout saved before T10.7a, which kept one per size: today's Tiles was the look "default", so that one keeps its
 * place; the looks that are gone (Compact, List) open as Big score. Hidden parts stay hidden; its opacity, one per size
 * and for a panel drawn another way, isn't kept.
 */
function parseOld(all: Record<string, unknown>): CardLayout | null {
  const olds = (['story', 'post'] as const).flatMap((size) => {
    const v = all[size]
    if (!isObject(v) || !OLD_LOOKS.includes(v.look as string) || !isObject(v.items)) return []
    const card = parseSpot(v.items.player)
    if (!card) return []
    // Before T8.7c the title and the date were items of their own.
    const items = v.items
    const gone = (['title', 'date'] as const).filter((p) => isObject(items[p]) && items[p].removed === true)
    return [{ size, look: v.look, card, hidden: [...new Set([...parseHidden(v.removedParts), ...gone])] }]
  })
  if (olds.length === 0) return null
  const layout = defaultLayout()
  layout.look = olds[0].look === 'default' ? 'tiles' : 'big'
  layout.hidden = olds[0].hidden
  for (const { size, look, card } of olds) if (look === 'default') layout.spots[size].tiles = card
  return layout
}

function parseLayout(v: unknown): CardLayout | null {
  if (!isObject(v)) return null
  if (!isLook(v.look)) return parseOld(v)
  const layout = { ...defaultLayout(), look: v.look, hidden: parseHidden(v.hidden) }
  if (isCardFont(v.font)) layout.font = v.font
  // Saved since T12.1; without it, or with nonsense, the card is solid.
  const opacity = num(v.opacity) && v.opacity >= 0 && v.opacity <= SOLID ? v.opacity : SOLID
  for (const size of ['story', 'post'] as const) {
    const saved = isObject(v.spots) ? v.spots[size] : null
    for (const look of MOVABLE_LOOKS) layout.spots[size][look] = (isObject(saved) && parseSpot(saved[look])) || layout.spots[size][look]
  }
  return setOpacity(layout, opacity)
}

/** The layout saved on this device, or the default. */
export function loadCardLayout(): CardLayout {
  try {
    const raw = localStorage.getItem(CARD_LAYOUT_KEY)
    return (raw && parseLayout(JSON.parse(raw))) || defaultLayout()
  } catch {
    return defaultLayout()
  }
}

/** Saves the layout; false when storage fails (it still works for the visit). */
export function saveCardLayout(layout: CardLayout): boolean {
  try {
    localStorage.setItem(CARD_LAYOUT_KEY, JSON.stringify(layout))
    return true
  } catch {
    return false
  }
}
