/**
 * Paddle Stack's own display face (T8.2, the user's pick 2026-11-18): Bricolage Grotesque for names, scores and
 * headings, DM Sans kept for body text. BRAND.md is unchanged: the rest of the site keeps Fraunces and DM Sans, so
 * the stylesheet is added only when the lazy `/paddle-stack` page mounts, never by `index.html`.
 */

/** Google Fonts css2: Bricolage Grotesque 700 and 800, with `font-display: swap` (the Latin subset is split out by unicode-range). */
export const STACK_FONT_URL =
  'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&display=swap'

/** The display face's family list; `--stack-display` in global.css holds the same list. */
export const STACK_DISPLAY = "'Bricolage Grotesque', 'DM Sans', -apple-system, 'Segoe UI', Roboto, sans-serif"

const MARK = 'data-stack-fonts'

/** Adds the stylesheet link to the head once; later calls do nothing. */
export function loadStackFonts(): void {
  if (typeof document === 'undefined') return
  if (document.head.querySelector(`link[${MARK}]`)) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = STACK_FONT_URL
  link.setAttribute(MARK, '')
  document.head.appendChild(link)
}

// ---------- the share cards' fonts (T10.7a) ----------

/** Google Fonts css2: Anton, Unbounded 800, Kanit 800 italic and Permanent Marker, added only when a card is made. */
export const CARD_FONT_URL =
  'https://fonts.googleapis.com/css2?family=Anton&family=Kanit:ital,wght@1,800&family=Permanent+Marker&family=Unbounded:wght@800&display=swap'
/** The longest a card waits for the stylesheet before it's drawn in the fallback fonts, in ms. */
export const CARD_FONT_WAIT = 4000

const CARD_MARK = 'data-card-fonts'
let cardFonts: Promise<void> | null = null

/**
 * Adds the share cards' stylesheet once and resolves when it's in, when it can't load, or after `CARD_FONT_WAIT`;
 * it never rejects. A stylesheet that failed is taken out, so the next card tries again.
 */
export function loadCardFonts(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve()
  if (cardFonts && document.head.querySelector(`link[${CARD_MARK}]`)) return cardFonts
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.href = CARD_FONT_URL
  link.setAttribute(CARD_MARK, '')
  cardFonts = new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, CARD_FONT_WAIT)
    link.onload = () => {
      clearTimeout(timer)
      resolve()
    }
    link.onerror = () => {
      clearTimeout(timer)
      link.remove()
      resolve()
    }
  })
  document.head.appendChild(link)
  return cardFonts
}
