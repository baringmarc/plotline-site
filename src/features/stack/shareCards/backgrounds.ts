/**
 * Share card backgrounds (T10.7a): four drawn courts in brand tones (no image files), or the organizer's own photo
 * under a darkness shade. The photo is decoded on the device and never uploaded.
 */

import { paddleStack } from '../../../config/paddleStack'

export const BACKGROUND_IDS = ['clay', 'night', 'sage', 'sand'] as const
export type BackgroundId = (typeof BACKGROUND_IDS)[number]

export interface BuiltinBackground {
  id: BackgroundId
  label: string
}

/** The first is the default. */
export const BACKGROUNDS: BuiltinBackground[] = BACKGROUND_IDS.map((id) => ({ id, label: paddleStack.share.backgrounds[id] }))

/** One card's colours. Every text colour reads at 4.5:1 or more on `bg` and on `court`, where small text goes. */
export interface CardTheme {
  /** Light text on dark colours, or the other way round. */
  dark: boolean
  /** Around the court, and every panel and band. */
  bg: string
  court: string
  line: string
  text: string
  small: string
  /** The W–L. */
  accent: string
  /** Behind small text over the court's lines or a photo, and the same colour gone clear. */
  fade: string
  clear: string
  /** First, second and third on the standings card: the face, the guard round its edge, and the text on it. */
  paddles: { fill: string; edge: string; text: string }[]
  /** Their grips, and the lines of the wrap. */
  grip: { fill: string; wrap: string }
}

const onDark = {
  dark: true,
  paddles: [
    { fill: '#b7c4a8', edge: '#7f9170', text: '#3b2f2a' },
    { fill: '#e6d9c6', edge: '#b59f7f', text: '#3b2f2a' },
    { fill: '#e8c4b8', edge: '#c08572', text: '#3b2f2a' },
  ],
  grip: { fill: '#fffaf3', wrap: '#c9b8a6' },
}
const onLight = {
  dark: false,
  paddles: [
    { fill: '#7a3f2c', edge: '#4d2417', text: '#fffaf3' },
    { fill: '#3b2f2a', edge: '#7d6a5f', text: '#fffaf3' },
    { fill: '#8f4d38', edge: '#5f2d1e', text: '#fffaf3' },
  ],
  grip: { fill: '#3b2f2a', wrap: '#7d6a5f' },
}

export const CARD_THEMES: Record<BackgroundId | 'photo', CardTheme> = {
  clay: { bg: '#7a3f2c', court: '#8f4d38', line: 'rgba(232, 196, 184, 0.55)', text: '#fffaf3', small: '#f6e4dd', accent: '#e8c4b8', fade: 'rgba(122, 63, 44, 0.9)', clear: 'rgba(122, 63, 44, 0)', ...onDark },
  night: { bg: '#1d1613', court: '#33271f', line: 'rgba(232, 196, 184, 0.4)', text: '#fffaf3', small: '#e6d9c6', accent: '#b7c4a8', fade: 'rgba(29, 22, 19, 0.85)', clear: 'rgba(29, 22, 19, 0)', ...onDark },
  sage: { bg: '#b7c4a8', court: '#c9d3bd', line: 'rgba(255, 252, 247, 0.95)', text: '#2c2320', small: '#3b2f2a', accent: '#6a3323', fade: 'rgba(183, 196, 168, 0.85)', clear: 'rgba(183, 196, 168, 0)', ...onLight },
  sand: { bg: '#f5efe6', court: '#ecdfcb', line: '#ffffff', text: '#3b2f2a', small: '#5a4a42', accent: '#7a3f2c', fade: 'rgba(245, 239, 230, 0.85)', clear: 'rgba(245, 239, 230, 0)', ...onLight },
  photo: { bg: '#1d1613', court: '#33271f', line: 'rgba(0, 0, 0, 0)', text: '#fffaf3', small: '#e6d9c6', accent: '#fffaf3', fade: 'rgba(29, 22, 19, 0.7)', clear: 'rgba(29, 22, 19, 0)', ...onDark },
}

const isBackground = (id: string): id is BackgroundId => (BACKGROUND_IDS as readonly string[]).includes(id)

export type CardBackground = { kind: 'builtin'; id: string } | { kind: 'photo'; image: CanvasImageSource }

/** The background's colours; an id it doesn't know gets the first. */
export const cardTheme = (bg: CardBackground): CardTheme =>
  CARD_THEMES[bg.kind === 'photo' ? 'photo' : isBackground(bg.id) ? bg.id : BACKGROUND_IDS[0]]

/** The slider's starting point: dark enough that white text reads on a bright photo. */
export const DEFAULT_DARKNESS = 50

/** The shade's alpha over a photo for darkness 0–100 (clamped): 0 is the photo as it is, 100 is 0.85. */
export function overlayAlpha(darkness: number): number {
  const d = Math.min(100, Math.max(0, Number.isNaN(darkness) ? 0 : darkness))
  return (d / 100) * 0.85
}

/** Decodes a picked photo on the device; nothing is sent anywhere. */
export async function loadPhoto(file: File): Promise<CanvasImageSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      // Fall through to an <img>, which some browsers decode where createImageBitmap can't (e.g. HEIC on Safari).
    }
  }
  // A blob: URL is local (no request). It stays alive with the <img>, which redraws from it.
  const url = URL.createObjectURL(file)
  const img = new Image()
  img.src = url
  try {
    await img.decode()
  } catch (err) {
    URL.revokeObjectURL(url)
    throw err
  }
  return img
}

/** Frees a photo from `loadPhoto` once it's replaced or the dialog closes: closes a bitmap, revokes an <img>'s blob URL. */
export function releasePhoto(image: CanvasImageSource): void {
  const bitmap = image as { close?: () => void }
  if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap && typeof bitmap.close === 'function') {
    bitmap.close()
    return
  }
  if (typeof HTMLImageElement !== 'undefined' && image instanceof HTMLImageElement && image.src.startsWith('blob:')) {
    URL.revokeObjectURL(image.src)
  }
}
