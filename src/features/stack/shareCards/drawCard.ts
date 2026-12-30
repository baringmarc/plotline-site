/**
 * Draws the share cards on a canvas: the player card (Big score, Tiles, Strip or a sticker) and the standings card (the top three
 * as paddles, everyone else in rows), in the picked font (T10.7a), at story or post size, on a drawn court or the
 * organizer's photo under a shade. Small text is DM Sans. The Plotline logo is drawn as shapes, so no image is loaded:
 * making a card fetches only the fonts' stylesheet and files, once.
 */
import { paddleStack } from '../../../config/paddleStack'
import { CARD_FONT_WAIT, loadCardFonts } from '../fonts'
import { cardTheme, overlayAlpha, type CardBackground, type CardTheme } from './backgrounds'
import { CARD_FONTS, DEFAULT_CARD_FONT, fontAt, type CardFont, type CardFontId } from './cardFonts'
import {
  CARD_SIZES,
  GROUP_ROW_HEIGHT,
  GROUP_SPOTS,
  STICKER_SIZE,
  type CardSize,
  type GroupCardData,
  type GroupCardRow,
  type PlayerCardData,
} from './cardData'
import { cardBox, defaultLayout, fitLayout, partShown, STRIP, TILES, type CardLayout, type CardPartId, type Rect } from './layout'

const { share, standings: table } = paddleStack

const SANS = "'DM Sans', -apple-system, 'Segoe UI', Roboto, sans-serif"
/** Card pixels to a design unit: the cards are designed 360 wide. */
const U = 3

type Ctx = CanvasRenderingContext2D

export interface DrawOptions {
  size: CardSize
  background: CardBackground
  /** 0–100; only used over a photo. */
  darkness: number
  /** The player card's layout, its font included; the default when left out. */
  layout?: CardLayout
  /** The standings card's font. */
  font?: CardFontId
}

// ---------- text ----------

/** A font size with one decimal, so scaled text keeps its proportions. */
const px = (n: number) => Math.round(n * 10) / 10

type Face = Pick<CardFont, 'style' | 'weight' | 'family' | 'track'>
const sans = (weight: number): Face => ({ style: 'normal', weight, family: SANS, track: 0 })

function setFont(ctx: Ctx, face: Face, size: number) {
  ctx.font = fontAt(face, px(size))
  // Not in every browser; without it the letters sit a little wider, and the fitting below measures that.
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px(face.track * size)}px`
}

/** The largest size up to `size` at which `text` fits in `width`, no smaller than `min`; the font is left set to it. */
function fitSize(ctx: Ctx, text: string, face: Face, size: number, width: number, smallest: number): number {
  const min = Math.min(smallest, size)
  setFont(ctx, face, size)
  const w = ctx.measureText(text).width
  if (w <= width) return size
  // Widths grow with the size, so one step gets there; the loop is for rounding.
  let s = Math.max(min, (size * width) / w)
  setFont(ctx, face, s)
  while (s > min && ctx.measureText(text).width > width) {
    s = Math.max(min, s - 1)
    setFont(ctx, face, s)
  }
  return s
}

/** `text` cut with "…" to `width` in the font that's set. */
function cutText(ctx: Ctx, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  const chars = Array.from(text)
  while (chars.length > 1 && ctx.measureText(`${chars.join('').trimEnd()}…`).width > width) chars.pop()
  return `${chars.join('').trimEnd()}…`
}

interface TextSpot {
  x: number
  /** The baseline. */
  y: number
  width: number
  align?: CanvasTextAlign
  colour: string
  /** The smallest size it shrinks to before it's cut; the size itself when left out. */
  min?: number
}

/** Draws one line of text inside `width`: shrunk to `min`, then cut. */
function line(ctx: Ctx, text: string, face: Face, size: number, spot: TextSpot): number {
  const s = fitSize(ctx, text, face, size, spot.width, spot.min ?? size)
  ctx.textAlign = spot.align ?? 'left'
  ctx.fillStyle = spot.colour
  ctx.fillText(cutText(ctx, text, spot.width), spot.x, spot.y)
  ctx.textAlign = 'left'
  return s
}

/** How wide a line would be. */
function widthOf(ctx: Ctx, text: string, face: Face, size: number): number {
  setFont(ctx, face, size)
  return ctx.measureText(text).width
}

async function loadFonts(font: CardFont, sample: string) {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
  if (!fonts?.load) return
  // The stylesheet and the font files share the wait: a file that stalls mustn't hold the card up either.
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<void>((resolve) => (timer = setTimeout(resolve, CARD_FONT_WAIT)))
  const files = async () => {
    await loadCardFonts()
    await Promise.all([
      // With the text, so the parts of the font its letters are in are the ones fetched.
      fonts.load(fontAt(font, 64), sample),
      fonts.load(`500 32px ${SANS}`, sample),
      fonts.load(`700 32px ${SANS}`, sample),
    ])
  }
  // The fallback fonts still draw a readable card.
  await Promise.race([files().catch(() => {}), late])
  clearTimeout(timer)
}

export { STICKER_SIZE }

// ---------- the canvas and its background ----------

/** A canvas with the background on it, or a clear one for a sticker, once the fonts are in. Rejects without a 2D context. */
async function start(opts: DrawOptions, font: CardFont, sample: string, clear = false) {
  const { width: W, height: H } = clear ? STICKER_SIZE : CARD_SIZES[opts.size]
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No 2D canvas')
  await loadFonts(font, sample)
  const theme = cardTheme(opts.background)
  ctx.textBaseline = 'alphabetic'
  if (clear) return { canvas, ctx, theme, W, H }
  if (opts.background.kind === 'photo') photo(ctx, opts.background.image, opts.darkness, theme, W, H)
  else court(ctx, theme, W, H)
  return { canvas, ctx, theme, W, H }
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No image'))), 'image/png')
  })
}

function photo(ctx: Ctx, image: CanvasImageSource, darkness: number, theme: CardTheme, W: number, H: number) {
  const i = image as { naturalWidth?: number; naturalHeight?: number; width?: unknown; height?: unknown }
  const w = i.naturalWidth || (typeof i.width === 'number' ? i.width : 0)
  const h = i.naturalHeight || (typeof i.height === 'number' ? i.height : 0)
  ctx.fillStyle = theme.bg
  ctx.fillRect(0, 0, W, H)
  if (w > 0 && h > 0) {
    // Cover the card at the photo's own aspect ratio, centred.
    const scale = Math.max(W / w, H / h)
    ctx.drawImage(image, (W - w * scale) / 2, (H - h * scale) / 2, w * scale, h * scale)
  }
  ctx.fillStyle = `rgba(20, 14, 12, ${overlayAlpha(darkness)})`
  ctx.fillRect(0, 0, W, H)
}

/** A pickleball court seen from above, at an angle: its surface, lines, kitchens and net. */
function court(ctx: Ctx, theme: CardTheme, W: number, H: number) {
  ctx.fillStyle = theme.bg
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  ctx.translate(196 * U, (H * 330) / 640)
  ctx.rotate((-24 * Math.PI) / 180)
  ctx.scale(U, U)
  ctx.fillStyle = theme.court
  ctx.fillRect(-230, -520, 460, 1040)
  ctx.strokeStyle = theme.line
  ctx.lineWidth = 5
  ctx.strokeRect(-230, -520, 460, 1040)
  ctx.beginPath()
  ctx.moveTo(-230, -165)
  ctx.lineTo(230, -165)
  ctx.moveTo(-230, 165)
  ctx.lineTo(230, 165)
  ctx.moveTo(0, -520)
  ctx.lineTo(0, -165)
  ctx.moveTo(0, 165)
  ctx.lineTo(0, 520)
  ctx.stroke()
  ctx.lineWidth = 9
  ctx.setLineDash([5, 5])
  ctx.beginPath()
  ctx.moveTo(-250, 0)
  ctx.lineTo(250, 0)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.restore()
}

/**
 * The card's own colour behind small text that would sit on the court's lines or a photo: at full strength from the
 * card's edge to `solid`, which has to be past the text, then thinning out over `FADE_OUT`.
 */
function fade(ctx: Ctx, theme: CardTheme, W: number, edge: number, solid: number) {
  const end = solid + (solid > edge ? FADE_OUT : -FADE_OUT)
  const g = ctx.createLinearGradient(0, solid, 0, end)
  g.addColorStop(0, theme.fade)
  g.addColorStop(1, theme.clear)
  ctx.fillStyle = theme.fade
  ctx.fillRect(0, Math.min(edge, solid), W, Math.abs(solid - edge))
  ctx.fillStyle = g
  ctx.fillRect(0, Math.min(solid, end), W, FADE_OUT)
}
const FADE_OUT = 72

// ---------- shared pieces ----------

/** A box whose top and bottom corners may differ. */
function box(ctx: Ctx, x: number, y: number, w: number, h: number, top: number, bottom = top) {
  ctx.beginPath()
  ctx.moveTo(x + top, y)
  ctx.arcTo(x + w, y, x + w, y + h, top)
  ctx.arcTo(x + w, y + h, x, y + h, bottom)
  ctx.arcTo(x, y + h, x, y, bottom)
  ctx.arcTo(x, y, x + w, y, top)
  ctx.closePath()
}

/** The player card's panel, or a tile on it, `opacity` percent solid (T12.1): only this fades, never what's on it. */
function panel(ctx: Ctx, colour: string, opacity: number, w: number, h: number, corner: number, x = 0, y = 0) {
  if (opacity <= 0) return
  ctx.globalAlpha = opacity / 100
  ctx.fillStyle = colour
  box(ctx, x, y, w, h, corner)
  ctx.fill()
  ctx.globalAlpha = 1
}

/** The Plotline logo (public/logo.svg) drawn as shapes: the blush tile, the brown line through four dots, "km" on the green one. */
function logo(ctx: Ctx, x: number, y: number, size: number) {
  const brown = '#3b2f2a'
  const u = size / 300
  ctx.fillStyle = '#e8c4b8'
  box(ctx, x, y, size, size, 60 * u)
  ctx.fill()
  const pts: [number, number][] = [
    [50, 205],
    [105, 125],
    [170, 178],
    [248, 80],
  ]
  ctx.strokeStyle = brown
  ctx.lineWidth = 30 * u
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  pts.forEach(([lx, ly], i) => (i === 0 ? ctx.moveTo(x + lx * u, y + ly * u) : ctx.lineTo(x + lx * u, y + ly * u)))
  ctx.stroke()
  pts.forEach(([lx, ly], i) => {
    ctx.beginPath()
    ctx.arc(x + lx * u, y + ly * u, (i === 2 ? 30 : 25) * u, 0, Math.PI * 2)
    ctx.fillStyle = i === 2 ? '#b7c4a8' : '#ffffff'
    ctx.fill()
    ctx.lineWidth = 9 * u
    ctx.stroke()
  })
  ctx.fillStyle = brown
  ctx.textAlign = 'center'
  setFont(ctx, sans(700), 26 * u)
  ctx.fillText('km', x + 170 * u, y + 187 * u)
  ctx.textAlign = 'left'
}

/** The last games as dots, oldest first: filled for a win, a ring for a loss. `x` is the row's left, `y` its middle. */
function dots(ctx: Ctx, results: PlayerCardData['results'], x: number, y: number, d: number, colour: string) {
  const stroke = d / 7
  ctx.strokeStyle = colour
  ctx.fillStyle = colour
  ctx.lineWidth = stroke
  results.forEach((r, i) => {
    ctx.beginPath()
    ctx.arc(x + i * d * 1.4 + d / 2, y, (d - stroke) / 2, 0, Math.PI * 2)
    if (r === 'W') ctx.fill()
    ctx.stroke()
  })
}
const dotsWidth = (n: number, d: number) => (n === 0 ? 0 : (n - 1) * d * 1.4 + d)

/** The dots at the right of what they are: `label` when they're every game, "Last 8 games" when there are more. */
function resultsRow(ctx: Ctx, data: PlayerCardData, label: string, x: number, w: number, mid: number, k: number, theme: CardTheme) {
  const d = 15 * U * k
  const wide = dotsWidth(data.results.length, d)
  dots(ctx, data.results, x + w - wide, mid, d, theme.text)
  const n = data.results.length
  line(ctx, n === 0 ? share.noResults : data.games > n ? share.lastResults(n) : label, sans(700), 14 * U * k, { x, y: mid + 5 * U * k, width: w - wide - 24 * k, colour: theme.small, min: 11 * U * k })
}

/** The date on the left and the link on the right, on one baseline. */
function foot(ctx: Ctx, left: string, link: string, x: number, w: number, y: number, k: number, colour: string) {
  const size = 12 * U * k
  const linkW = widthOf(ctx, link, sans(500), size)
  line(ctx, link, sans(500), size, { x: x + w, y, width: w, align: 'right', colour })
  if (left) line(ctx, left, sans(500), size, { x, y, width: w - linkW - 24 * k, colour })
}

/** The logo, and the title or date beside it. */
function topRow(ctx: Ctx, text: string, weight: number, x: number, y: number, logoSize: number, size: number, width: number, colour: string) {
  logo(ctx, x, y, logoSize)
  const tx = x + logoSize * (4 / 3)
  if (text) line(ctx, text, sans(weight), size, { x: tx, y: y + logoSize / 2 + size * 0.36, width: x + width - tx, colour, min: size * 0.8 })
}

// ---------- the player card ----------

type Shown = (part: CardPartId) => boolean

/** The number tiles after the W–L, with their labels. */
const statsOf = (data: PlayerCardData, shown: Shown): { value: string; label: string }[] => [
  ...(shown('winRate') ? [{ value: table.percent(data.winRate), label: share.winRateLabel }] : []),
  ...(shown('streak') ? [{ value: String(data.streak), label: share.streakLabel }] : []),
  ...(shown('diff') ? [{ value: data.diff, label: share.points }] : []),
]

export async function drawPlayerCard(data: PlayerCardData, opts: DrawOptions): Promise<Blob> {
  const layout = fitLayout(opts.layout ?? defaultLayout())
  const font = CARD_FONTS[layout.font]
  const { canvas, ctx, theme, W, H } = await start(opts, font, `${data.name}${data.title}0123456789–+−%`, layout.look === 'sticker')
  const shown: Shown = (part) => partShown(layout, part, { hasTitle: data.title !== '' })
  const rect = cardBox(layout, opts.size)
  if (layout.look === 'sticker') sticker(ctx, data, font, shown, theme, layout.opacity)
  else if (!rect) bigScore(ctx, data, opts.size, font, shown, theme, W, H)
  else {
    ctx.save()
    ctx.translate(rect.x, rect.y)
    const k = layout.spots[opts.size][layout.look as 'tiles' | 'strip'].scale
    ctx.scale(k, k)
    const at = { x: 0, y: 0, w: rect.w / k, h: rect.h / k }
    if (layout.look === 'tiles') tiles(ctx, data, opts.size, font, shown, theme, at, layout.opacity)
    else strip(ctx, data, font, shown, theme, at, k < 1, layout.opacity)
    ctx.restore()
  }
  return toPng(canvas)
}

/** Big score: the W–L as large as the card allows, over a solid band with the rest. */
function bigScore(ctx: Ctx, data: PlayerCardData, size: CardSize, font: CardFont, shown: Shown, theme: CardTheme, W: number, H: number) {
  const story = size === 'story'
  const pad = 26 * U
  const w = W - 2 * pad
  const top = (story ? 72 : 26) * U
  const stats = statsOf(data, shown)

  // The band, from the bottom up: the foot, the numbers, the row of dots.
  const footY = H - (story ? 72 : 24) * U
  let y = footY - 12 * U
  if (stats.length > 0) y -= (18 + 55 + 12) * U
  const ruleY = y
  if (shown('results')) y -= (14 + 18) * U
  const bandTop = y - 16 * U

  fade(ctx, theme, W, 0, top + 34 * U)
  ctx.fillStyle = theme.bg
  ctx.fillRect(0, bandTop, W, H - bandTop)
  topRow(ctx, shown('title') ? data.title : '', 700, pad, top, 30 * U, 14 * U, w, theme.text)

  if (shown('results')) resultsRow(ctx, data, share.results, pad, w, bandTop + 25 * U, 1, theme)
  if (stats.length > 0) {
    ctx.fillStyle = theme.text
    ctx.fillRect(pad, ruleY, w, 2 * U)
    // The same room for each; the first starts at the left edge, the last ends at the right one.
    const room = w / stats.length
    stats.forEach((s, i) => {
      const last = i > 0 && i === stats.length - 1
      const width = room - 8 * U
      const wide = Math.max(Math.min(width, widthOf(ctx, s.value, font, font.stat * U)), Math.min(width, widthOf(ctx, s.label, sans(500), 13 * U)))
      const x = last ? pad + w - wide : pad + i * room
      line(ctx, s.value, font, font.stat * U, { x, y: ruleY + 43 * U, width, colour: theme.text, min: 14 * U })
      line(ctx, s.label, sans(500), 13 * U, { x, y: ruleY + 61 * U, width, colour: theme.small, min: 11 * U })
    })
  }
  foot(ctx, shown('date') ? data.date : '', data.footer, pad, w, footY, 1, theme.small)

  // The W–L and the name share what's left above the band.
  const named = shown('name')
  const room = bandTop - 14 * U - (top + 30 * U + 14 * U)
  const gap = 19 * U
  const k = Math.min(1, room / ((font.hero * font.cap + (named ? font.name * font.tall : 0)) * U + (named ? gap : 0)))
  const heroW = W - pad - 10 * U
  const hero = fitSize(ctx, data.record, font, font.hero * U * k, heroW, 40)
  const heroY = bandTop - 14 * U
  line(ctx, data.record, font, hero, { x: pad - 4 * U, y: heroY, width: heroW, colour: theme.accent })
  if (named) {
    line(ctx, data.name, font, font.name * U * k, { x: pad, y: heroY - hero * font.cap - gap, width: w, colour: theme.text, min: 20 * U })
  }
}

/** Tiles: everything on one panel, the numbers in two columns. */
function tiles(ctx: Ctx, data: PlayerCardData, size: CardSize, font: CardFont, shown: Shown, theme: CardTheme, at: Rect, opacity: number) {
  const { pad, gap, tileGap } = TILES
  const w = at.w - 2 * pad
  panel(ctx, theme.bg, opacity, at.w, at.h, 54)

  topRow(ctx, shown('title') ? data.title : '', 700, pad, pad, TILES.logo, 40, w, theme.text)
  let y = pad + TILES.logo + gap
  if (shown('name')) {
    line(ctx, data.name, font, (font.name / 56) * 118, { x: pad, y: y + TILES.name * 0.82, width: w, colour: theme.text, min: 48 })
    y += TILES.name + gap
  }
  const all = [{ value: data.record, label: share.results }, ...statsOf(data, shown)]
  const tileH = TILES.tile[size]
  const inset = 30
  all.forEach((s, i) => {
    // An odd last tile takes the whole row.
    const wide = i === all.length - 1 && i % 2 === 0
    const tw = wide ? w : (w - tileGap) / 2
    const tx = pad + (i % 2) * (tw + tileGap)
    const ty = y + Math.floor(i / 2) * (tileH + tileGap)
    panel(ctx, theme.court, opacity, tw, tileH, 36, tx, ty)
    line(ctx, s.label, sans(700), 34, { x: tx + inset, y: ty + 52, width: tw - 2 * inset, colour: theme.small, min: 28 })
    const big = Math.min((font.stat / 32) * 148, (tileH - 100) / font.cap)
    line(ctx, s.value, font, big, { x: tx + inset, y: ty + tileH - 24, width: tw - 2 * inset, colour: theme.accent, min: 48 })
  })
  const rows = Math.ceil(all.length / 2)
  y += rows * tileH + (rows - 1) * tileGap + gap
  if (shown('results')) {
    resultsRow(ctx, data, share.lastGames, pad, w, y + TILES.results / 2, 0.85, theme)
    y += TILES.results + gap
  }
  foot(ctx, shown('date') ? data.date : '', data.footer, pad, w, y + TILES.foot * 0.75, 0.95, theme.small)
}

/** Strip: a band across the card, for a photo. */
function strip(ctx: Ctx, data: PlayerCardData, font: CardFont, shown: Shown, theme: CardTheme, at: Rect, rounded: boolean, opacity: number) {
  const { padX, top, main } = STRIP
  const w = at.w - 2 * padX
  panel(ctx, theme.bg, opacity, at.w, at.h, rounded ? 48 : 0)

  const heroSize = Math.min(font.hero * 0.372 * U, main / font.cap)
  const hero = fitSize(ctx, data.record, font, heroSize, w * 0.5, 40)
  const heroW = widthOf(ctx, data.record, font, hero)
  line(ctx, data.record, font, hero, { x: at.w - padX, y: top + main / 2 + (hero * font.cap) / 2, width: w * 0.5, align: 'right', colour: theme.accent })

  const left = w - heroW - 42
  const named = shown('name')
  const dotted = shown('results') && data.results.length > 0
  const mid = top + main / 2
  if (named)
    line(ctx, data.name, font, font.name * 0.625 * U, { x: padX, y: dotted ? mid + 4 : mid + 30, width: left, colour: theme.text, min: 42 })
  if (dotted) {
    // Eight dots fit beside the longest score.
    const d = Math.min(13 * U, left / (1.4 * data.results.length))
    dots(ctx, data.results, padX, named ? mid + 66 : mid, d, theme.text)
  }

  const y = top + main + STRIP.gap
  const base = y + STRIP.foot * 0.68
  const linkW = widthOf(ctx, data.footer, sans(500), 36)
  logo(ctx, padX, y, STRIP.foot)
  line(ctx, data.footer, sans(500), 36, { x: at.w - padX, y: base, width: w, align: 'right', colour: theme.small })
  if (shown('title')) line(ctx, data.title, sans(500), 36, { x: padX + 90, y: base, width: w - 90 - linkW - 36, colour: theme.small, min: 30 })
}

// ---------- the sticker ----------

/** The card alone, tilted, on a clear background, to lay over a photo in another app (T10.7b). */
function sticker(ctx: Ctx, data: PlayerCardData, font: CardFont, shown: Shown, theme: CardTheme, opacity: number) {
  const w = 900
  const pad = 72
  const inner = w - 2 * pad
  const named = shown('name')
  const wins = shown('winRate') && data.winRate !== null ? share.winsPercent(data.winRate) : ''
  const row = shown('results') || wins !== ''
  const h = 66 + (named ? 120 : 0) + 270 + (row ? 100 : 0) + 42 + 66 + 60
  ctx.translate(STICKER_SIZE.width / 2, STICKER_SIZE.height / 2)
  ctx.rotate((-4 * Math.PI) / 180)
  ctx.translate(-w / 2, -h / 2)
  panel(ctx, theme.bg, opacity, w, h, 90)

  let y = 66
  if (named) {
    line(ctx, data.name, font, font.name * 0.65 * U, { x: pad, y: y + 84, width: inner, colour: theme.text, min: 48 })
    y += 120
  }
  // Centred in its row, so every font sits the same distance from the name and the dots.
  const hero = fitSize(ctx, data.record, font, Math.min(font.hero * 0.53 * U, 252 / font.cap), inner, 60)
  line(ctx, data.record, font, hero, { x: pad - 6, y: y + 135 + (hero * font.cap) / 2, width: inner, colour: theme.accent })
  y += 270
  if (row) {
    const mid = y + 58
    const winsW = wins ? widthOf(ctx, wins, sans(700), 45) : 0
    if (shown('results')) {
      if (data.results.length === 0) line(ctx, share.noResults, sans(700), 42, { x: pad, y: mid + 15, width: inner - winsW - 24, colour: theme.small, min: 30 })
      else dots(ctx, data.results, pad, mid, Math.min(42, (inner - winsW - 36) / (1.4 * data.results.length)), theme.text)
    }
    if (wins) line(ctx, wins, sans(700), 45, { x: w - pad, y: mid + 16, width: inner, align: 'right', colour: theme.text })
    y += 100
  }
  y += 42
  logo(ctx, pad, y, 66)
  line(ctx, data.footer, sans(500), 39, { x: pad + 90, y: y + 47, width: inner - 90, colour: theme.small, min: 30 })
}

// ---------- the standings card ----------

export async function drawGroupCard(data: GroupCardData, opts: DrawOptions): Promise<Blob> {
  const font = CARD_FONTS[opts.font ?? DEFAULT_CARD_FONT]
  const names = [...data.podium, ...data.rows].map((r) => r.name).join('')
  const { canvas, ctx, theme, W, H } = await start(opts, font, `${names}${data.title}0123456789–+−`)
  const at = GROUP_SPOTS[opts.size]
  const pad = at.pad
  const w = W - 2 * pad

  fade(ctx, theme, W, 0, Math.round(at.title + at.titleSize * 0.25))
  fade(ctx, theme, W, H, at.link - 45)
  const page = data.pages > 1 ? share.pageOf(data.page, data.pages) : ''
  const pageW = page ? widthOf(ctx, page, sans(700), 39) + 36 : 0
  topRow(ctx, data.date, 500, pad, at.logo, at.logoSize, 39, w - pageW, theme.small)
  if (page) line(ctx, page, sans(700), 39, { x: W - pad, y: at.logo + at.logoSize / 2 + 14, width: w, align: 'right', colour: theme.small })
  line(ctx, data.title, font, (font.name / 56) * at.titleSize, { x: pad, y: at.title, width: w, colour: theme.text, min: 54 })

  if (data.podium.length > 0) podium(ctx, data.podium, font, theme, opts.size, W, opts.background.kind === 'photo')
  if (data.rows.length > 0) groupRows(ctx, data, font, theme, opts.size, W)
  line(ctx, data.footer, sans(500), 36, { x: W - pad, y: at.link, width: w, align: 'right', colour: theme.small })
  return toPng(canvas)
}

/** First, second and third: one paddle at three sizes, its width in design units. */
const PADDLE_SIZES = [76, 65, 59]
/** A paddle is drawn 100 wide: how tall it is, and how far down its text goes before the shoulders narrow. */
const PADDLE = { height: 170, face: 108 }

/** A paddle's face with its shoulders, `inset` in from the edge, down to where the grip starts. */
function paddleFace(ctx: Ctx, inset: number) {
  const x = 50 - inset
  const throat = 11 - inset / 2
  ctx.beginPath()
  ctx.moveTo(-22, inset)
  ctx.lineTo(22, inset)
  ctx.bezierCurveTo(x - 9, inset, x, 9 + inset, x, 32)
  ctx.lineTo(x, 84)
  ctx.bezierCurveTo(x, 103 - inset, 38 - inset, 109 - inset, 24 - inset / 2, 114 - inset)
  ctx.bezierCurveTo(14, 117.5 - inset, throat, 121 - inset, throat, 130 - inset)
  ctx.lineTo(-throat, 130 - inset)
  ctx.bezierCurveTo(-throat, 121 - inset, -14, 117.5 - inset, inset / 2 - 24, 114 - inset)
  ctx.bezierCurveTo(inset - 38, 109 - inset, -x, 103 - inset, -x, 84)
  ctx.lineTo(-x, 32)
  ctx.bezierCurveTo(-x, 9 + inset, 9 - x, inset, -22, inset)
  ctx.closePath()
}

/** A pickleball paddle: the edge guard round the face, and a wrapped grip with its end cap. `y` is its top, `unit` a hundredth of its width. */
function paddle(ctx: Ctx, cx: number, y: number, unit: number, tone: CardTheme['paddles'][number], grip: CardTheme['grip']) {
  ctx.save()
  ctx.translate(cx, y)
  ctx.scale(unit, unit)
  ctx.fillStyle = tone.edge
  paddleFace(ctx, 0)
  ctx.fill()
  ctx.fillStyle = tone.fill
  paddleFace(ctx, 4)
  ctx.fill()

  ctx.fillStyle = grip.fill
  box(ctx, -13, 124, 26, 42, 3)
  ctx.fill()
  ctx.fillStyle = grip.wrap
  for (let at = 128; at < 156; at += 7) {
    ctx.beginPath()
    ctx.moveTo(-13, at + 6)
    ctx.lineTo(13, at)
    ctx.lineTo(13, at + 1.8)
    ctx.lineTo(-13, at + 7.8)
    ctx.closePath()
    ctx.fill()
  }
  // The collar over the top of the grip, and the end cap.
  ctx.fillStyle = tone.edge
  box(ctx, -14, 122, 28, 6, 2)
  ctx.fill()
  box(ctx, -16, 162, 32, 8, 3.5)
  ctx.fill()
  ctx.restore()
}

/** The top three as paddles: second, first, third. */
function podium(ctx: Ctx, rows: GroupCardRow[], font: CardFont, theme: CardTheme, size: CardSize, W: number, onPhoto: boolean) {
  const at = GROUP_SPOTS[size]
  const k = at.paddle
  const colW = (W - 2 * at.pad) / 3
  const order = [1, 0, 2].filter((i) => rows[i])
  order.forEach((i, n) => {
    const row = rows[i]
    // One or two players stand together in the middle.
    const cx = W / 2 + (n - (order.length - 1) / 2) * colW
    const pw = PADDLE_SIZES[i] * U * k
    const unit = pw / 100
    const y = at.podiumBottom - PADDLE.height * unit
    const tone = theme.paddles[i]
    paddle(ctx, cx, y, unit, tone, theme.grip)
    const inside = pw - 20 * unit
    // The place with Win % (T12.2): "1st, 83%" on a story; a post's paddles are too narrow for that, so two lines.
    const under =
      row.winRate === null ? [share.place(row.place)] : size === 'story' ? [share.placeAndRate(row.place, row.winRate)] : [share.place(row.place), table.percent(row.winRate)]
    const score = Math.min(35 * U * k * (font.stat / 32), (PADDLE.face * unit * (under.length > 1 ? 0.36 : 0.44)) / font.cap)
    const drawn = fitSize(ctx, row.record, font, score, inside, 20)
    const label = Math.max(12.5 * U * k * (PADDLE_SIZES[i] / PADDLE_SIZES[0]), 28)
    const gap = 9 * unit
    const step = label * 0.75 + 7 * unit
    const block = drawn * font.cap + gap + label * 0.75 + (under.length - 1) * step
    const base = y + (PADDLE.face * unit - block) / 2 + drawn * font.cap
    line(ctx, row.record, font, drawn, { x: cx, y: base, width: inside, align: 'center', colour: tone.text })
    under.forEach((text, n) =>
      line(ctx, text, sans(700), label, { x: cx, y: base + gap + label * 0.75 + n * step, width: inside, align: 'center', colour: tone.text, min: 24 }),
    )
    const nameSize = (font.name / 56) * 54 * Math.max(k, 0.85)
    const width = colW - 24 - (onPhoto ? 32 : 0)
    // On a photo the name gets a label, as the photo may be as bright as the letters; on a court, the court's own
    // colour, so no line runs through it.
    const pad = onPhoto ? 16 : 8
    const s = fitSize(ctx, row.name, font, nameSize, width, 30)
    const w = Math.min(width, widthOf(ctx, row.name, font, s)) + 2 * pad
    ctx.fillStyle = onPhoto ? theme.bg : theme.court
    box(ctx, cx - w / 2, y - 24 - s * font.tall - 6, w, s * (font.tall + font.desc) + 12, 16)
    ctx.fill()
    line(ctx, row.name, font, nameSize, { x: cx, y: y - 24, width, align: 'center', colour: theme.text, min: 30 })
  })
}

/** Everyone else in rows on a solid panel, in one or two columns (T9.1). */
function groupRows(ctx: Ctx, data: GroupCardData, font: CardFont, theme: CardTheme, size: CardSize, W: number) {
  const at = GROUP_SPOTS[size]
  const step = data.rowHeight
  const two = data.columns === 2
  const perColumn = two ? Math.ceil(data.rows.length / 2) : data.rows.length
  const top = data.podium.length > 0 ? at.rowsUnderPodium : at.rowsTop
  const w = W - 2 * at.pad
  ctx.fillStyle = theme.bg
  box(ctx, at.pad, top - 12, w, perColumn * step + 24, 42)
  ctx.fill()

  const k = Math.min(two ? 0.8 : 1, Math.max(0.72, step / GROUP_ROW_HEIGHT[size]))
  const inset = 36
  const between = 48
  const colW = two ? (w - 2 * inset - between) / 2 : w - 2 * inset
  const points = data.points !== false
  // Columns from the right: +/−, Win % (T12.2), W–L, then the name takes what's left after the place.
  // As wide as the longest one needs: a number is never cut.
  const numbers = (texts: string[], gap: number) => Math.max((two ? 88 : 114) * k, ...texts.map((t) => widthOf(ctx, t, sans(500), 36 * k) + gap))
  const diffW = points ? numbers(data.rows.map((r) => r.diff), 16) : 0
  const rateW = data.rates ? numbers(data.rows.map((r) => table.percent(r.winRate)), 28) : 0
  const recordW = 118 * k
  const placeW = (two ? 58 : 72) * k
  data.rows.forEach((row, n) => {
    const x = at.pad + inset + (two && n >= perColumn ? colW + between : 0)
    const i = n % perColumn
    const y = top + i * step
    const base = y + step / 2 + 14 * k
    if (i > 0) {
      ctx.fillStyle = theme.court
      ctx.fillRect(x, y - 1, colW, 3)
    }
    line(ctx, String(row.place), sans(500), 36 * k, { x, y: base, width: placeW, colour: theme.small, min: 24 })
    line(ctx, row.name, font, Math.sqrt(font.name / 56) * 44 * k, { x: x + placeW, y: base, width: colW - placeW - recordW - rateW - diffW - 12, colour: theme.text, min: 24 })
    line(ctx, row.record, sans(700), 39 * k, { x: x + colW - diffW - rateW, y: base, width: recordW, align: 'right', colour: theme.text, min: 24 })
    if (data.rates) line(ctx, table.percent(row.winRate), sans(500), 36 * k, { x: x + colW - diffW, y: base, width: rateW, align: 'right', colour: theme.small, min: 22 })
    if (points) line(ctx, row.diff, sans(500), 36 * k, { x: x + colW, y: base, width: diffW - 8, align: 'right', colour: theme.small, min: 22 })
  })
}
