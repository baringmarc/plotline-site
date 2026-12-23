// T10.5 TV board (TASKS.md Milestone 10): the courts "fill the screen, with names as large as fit"; acceptance: "tests
// cover 1, 2, 4 and 12 courts, … long names". Plan names in `tvInfo.ts`: `nameFit(name)` → `{ longest, lines }`, what
// sizes a name in its box; `tvColumns(courts)` → `{ wide, tall }`, courts per row on a wide and a tall screen.
// How a name is split and how many courts stand in a row is the build's choice, so these hold it only to what must be
// true for nothing to be cut; whether it is on a real screen is Playwright's (1280 × 720, 1920 × 1080, a tablet).
import { describe, expect, it } from 'vitest'
import { nameFit, tvColumns } from './tvInfo'

const length = (s: string) => Array.from(s).length

describe('nameFit (T10.5: what sizes a name in its box)', () => {
  it.each(['Jo', 'Ana', 'Niño', 'Bartholomew'])('%s is one line, as long as the name', (name) => {
    expect(nameFit(name)).toEqual({ longest: length(name), lines: 1 })
  })

  it.each([
    'Maria Santos',
    'Ma. Theresa Cruz',
    'Jose Miguel de la Cruz',
    'Bartholomew Christopher Santos III',
    'Maria Consolacion dela Cruz-Villanueva',
  ])('%s: room for its longest word, for the whole name, and no more lines than words', (name) => {
    const { longest, lines } = nameFit(name)
    const words = name.split(' ')
    expect(Number.isInteger(lines)).toBe(true)
    expect(lines).toBeGreaterThanOrEqual(1)
    // A hyphenated name may break at its hyphen.
    const parts = name.split(/[ -]/)
    expect(lines).toBeLessThanOrEqual(Math.max(words.length, parts.length))
    expect(longest).toBeGreaterThanOrEqual(Math.max(...parts.map(length)))
    expect(longest).toBeLessThanOrEqual(length(name))
    // The lines hold every character; the space at each line's end isn't drawn.
    expect(longest * lines + (lines - 1)).toBeGreaterThanOrEqual(length(name))
  })
})

describe('tvColumns (T10.5: courts per row)', () => {
  it('one court has the screen to itself', () => {
    expect(tvColumns(1)).toEqual({ wide: 1, tall: 1 })
  })

  it('1 to 12 courts: whole numbers, never more than there are courts, and a tall screen never has more in a row', () => {
    for (let n = 1; n <= 12; n++) {
      const { wide, tall } = tvColumns(n)
      for (const [screen, cols] of [['wide', wide], ['tall', tall]] as const) {
        expect(Number.isInteger(cols), `${n} courts, ${screen}`).toBe(true)
        expect(cols, `${n} courts, ${screen}`).toBeGreaterThanOrEqual(1)
        expect(cols, `${n} courts, ${screen}`).toBeLessThanOrEqual(n)
      }
      expect(tall, `${n} courts`).toBeLessThanOrEqual(wide)
    }
  })

  it('12 courts don’t stand in one column on a wide screen', () => {
    expect(tvColumns(12).wide).toBeGreaterThan(1)
  })
})
