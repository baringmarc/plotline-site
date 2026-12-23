// T8.7 Share cards: the background choice and darkness (TASKS.md T8.7 Acceptance: "tests cover … the background choice
// and darkness"). Plan gate, SPEC §6 "T8.7 plan gate" (2026-11-18): four built-in backgrounds drawn on the canvas in
// brand tones (no image files), plus the organizer's own photo with a darkness slider.
//
// Contract (the plan's names): `BACKGROUNDS` (four `{ id, label }`), `CardBackground`, `overlayAlpha(darkness)` with
// darkness 0–100 clamped, `DEFAULT_DARKNESS`. How each background draws is in drawCard.test.ts.
//
// T10.7a (TASKS.md Milestone 10, the user's calls, 2026-12-23): "Backgrounds: Clay, Night, Sage and Sand, each a drawn
// court, and the organizer's photo"; Sunset goes. Acceptance: "small text at 4.5:1 or more on every background".
// Plan names: `CARD_THEMES[id | 'photo']` with `bg`, `court`, `text`, `small`, …; `cardTheme(background)`, clay for an
// id it doesn't know. The colours the cards are really drawn in are checked in drawCard.layout and drawCard.group.
import { describe, expect, it } from 'vitest'
import { BACKGROUNDS, CARD_THEMES, DEFAULT_DARKNESS, cardTheme, overlayAlpha, type CardBackground } from './backgrounds'

/** Red, green, blue and alpha of a `#rgb`, `#rrggbb`, `#rrggbbaa` or `rgb()`/`rgba()` colour. */
function rgba(colour: string): [number, number, number, number] {
  const s = colour.trim().toLowerCase()
  const hex = s.match(/^#([0-9a-f]{3,8})$/)?.[1]
  if (hex && [3, 4, 6, 8].includes(hex.length)) {
    const full = hex.length < 6 ? [...hex].map((c) => c + c).join('') : hex
    const n = (i: number) => Number.parseInt(full.slice(i, i + 2), 16)
    return [n(0), n(2), n(4), full.length === 8 ? n(6) / 255 : 1]
  }
  const parts = s.match(/^rgba?\((.*)\)$/)?.[1].split(/[\s,/]+/).filter(Boolean)
  if (!parts || parts.length < 3) throw new Error(`Not a hex or rgb() colour: ${colour}`)
  const [r, g, b, a = '1'] = parts
  return [Number(r), Number(g), Number(b), a.endsWith('%') ? Number.parseFloat(a) / 100 : Number(a)]
}

/** WCAG contrast of `text` drawn on a solid `ground`. */
function contrast(text: string, ground: string): number {
  const [r, g, b, a] = rgba(text)
  const under = rgba(ground)
  expect(under[3], `${ground} is solid`).toBe(1)
  const light = (c: number[]) => {
    const [x, y, z] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    return 0.2126 * x + 0.7152 * y + 0.0722 * z
  }
  const over = light([r, g, b].map((v, i) => v * a + under[i] * (1 - a)))
  const base = light(under.slice(0, 3))
  return (Math.max(over, base) + 0.05) / (Math.min(over, base) + 0.05)
}

describe('CARD_THEMES: the colours on each background (T10.7a)', () => {
  const IDS = ['clay', 'night', 'sage', 'sand', 'photo'] as const

  it('has one for each background and for a photo', () => {
    expect(Object.keys(CARD_THEMES).sort()).toEqual([...IDS].sort())
  })

  for (const id of IDS) {
    for (const ground of ['bg', 'court'] as const) {
      it(`${id}: text and small text at 4.5:1 or more on the ${ground === 'bg' ? 'background' : 'court'}`, () => {
        const theme = CARD_THEMES[id]
        for (const text of ['text', 'small'] as const) {
          expect(contrast(theme[text], theme[ground]), `${text} ${theme[text]} on ${theme[ground]}`).toBeGreaterThanOrEqual(4.5)
        }
      })
    }
  }

  it('the four look different', () => {
    expect(new Set(['clay', 'night', 'sage', 'sand'].map((id) => cardTheme({ kind: 'builtin', id }).bg)).size).toBe(4)
  })

  it('cardTheme gives a background’s own colours, a photo’s, and Clay’s for one it doesn’t know', () => {
    for (const { id } of BACKGROUNDS) expect(cardTheme({ kind: 'builtin', id }), id).toBe(CARD_THEMES[id as 'clay'])
    expect(cardTheme({ kind: 'photo', image: {} as CanvasImageSource })).toBe(CARD_THEMES.photo)
    for (const id of ['sunset', 'toString', '']) expect(cardTheme({ kind: 'builtin', id }), id).toBe(CARD_THEMES.clay)
  })
})

describe('BACKGROUNDS (plan gate: four drawn on the canvas)', () => {
  it('has four built-ins: Clay, Night, Sage and Sand; Sunset is gone (T10.7a)', () => {
    expect(BACKGROUNDS.map((b) => [b.id, b.label])).toEqual([
      ['clay', 'Clay'],
      ['night', 'Night'],
      ['sage', 'Sage'],
      ['sand', 'Sand'],
    ])
  })

  it('gives each a unique id and a visible label', () => {
    const ids = BACKGROUNDS.map((b) => b.id)
    expect(new Set(ids).size).toBe(4)
    const labels = BACKGROUNDS.map((b) => b.label)
    expect(new Set(labels).size).toBe(4)
    for (const b of BACKGROUNDS) {
      expect(typeof b.id, JSON.stringify(b)).toBe('string')
      expect(b.id.length).toBeGreaterThan(0)
      expect(typeof b.label).toBe('string')
      expect(b.label.trim().length).toBeGreaterThan(0)
    }
  })

  it('names no image file or URL: the built-ins are drawn, not downloaded', () => {
    expect(JSON.stringify(BACKGROUNDS)).not.toMatch(/https?:|\/stack-bg\/|\.(png|jpe?g|webp|avif|svg)\b/i)
  })

  it('makes a built-in a CardBackground by id', () => {
    const bg: CardBackground = { kind: 'builtin', id: BACKGROUNDS[0].id }
    expect(bg.kind).toBe('builtin')
  })
})

describe('overlayAlpha: the darkness slider over a photo', () => {
  it('lays no shade at darkness 0 (the photo as it is)', () => {
    expect(overlayAlpha(0)).toBe(0)
  })

  it('darkens strongly at 100 without going past opaque', () => {
    expect(overlayAlpha(100)).toBeGreaterThanOrEqual(0.6)
    expect(overlayAlpha(100)).toBeLessThanOrEqual(1)
  })

  it('gets darker as the slider goes up, step by step', () => {
    let last = -1
    for (let d = 0; d <= 100; d += 5) {
      const a = overlayAlpha(d)
      expect(a, `darkness ${d}`).toBeGreaterThanOrEqual(last)
      last = a
    }
    expect(overlayAlpha(80)).toBeGreaterThan(overlayAlpha(20))
    expect(overlayAlpha(50)).toBeGreaterThan(overlayAlpha(0))
    expect(overlayAlpha(100)).toBeGreaterThan(overlayAlpha(50))
  })

  it('clamps below 0 and above 100', () => {
    expect(overlayAlpha(-20)).toBe(overlayAlpha(0))
    expect(overlayAlpha(-Infinity)).toBe(overlayAlpha(0))
    expect(overlayAlpha(150)).toBe(overlayAlpha(100))
    expect(overlayAlpha(Infinity)).toBe(overlayAlpha(100))
  })

  it('always gives an alpha between 0 and 1', () => {
    for (const d of [-5, 0, 1, 33.3, 50, 99, 100, 101]) {
      const a = overlayAlpha(d)
      expect(Number.isFinite(a), `darkness ${d}`).toBe(true)
      expect(a).toBeGreaterThanOrEqual(0)
      expect(a).toBeLessThanOrEqual(1)
    }
  })
})

describe('DEFAULT_DARKNESS', () => {
  it('is on the slider (0–100) and already shades a photo so the text reads', () => {
    expect(DEFAULT_DARKNESS).toBeGreaterThan(0)
    expect(DEFAULT_DARKNESS).toBeLessThanOrEqual(100)
    expect(overlayAlpha(DEFAULT_DARKNESS)).toBeGreaterThanOrEqual(0.25)
  })
})
