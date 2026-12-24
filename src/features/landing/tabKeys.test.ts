// T11.6 A tablist's keys (WAI-ARIA tabs), moved out of sections.tsx: `nextTab(key, i, last)` from ./tabKeys, the index
// to go to, or null for a key that isn't the tablist's. Up and Down are new: the admin tour's tabs stand under each
// other on wide screens. The keys on the real tabs: AdminTour.test.tsx, and sections.test.tsx for the FAQ's.
import { describe, expect, it } from 'vitest'
import { nextTab } from './tabKeys'

/** The admin tour's last tab: seven of them. */
const LAST = 6

describe('nextTab (T11.6)', () => {
  it.each(['ArrowRight', 'ArrowDown'])('%s goes to the next tab, and from the last to the first', (key) => {
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => nextTab(key, i, LAST))).toEqual([1, 2, 3, 4, 5, 6, 0])
  })

  it.each(['ArrowLeft', 'ArrowUp'])('%s goes to the one before, and from the first to the last', (key) => {
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => nextTab(key, i, LAST))).toEqual([6, 0, 1, 2, 3, 4, 5])
  })

  it('Home goes to the first and End to the last, from anywhere', () => {
    for (const i of [0, 3, LAST]) {
      expect(nextTab('Home', i, LAST), `Home from ${i}`).toBe(0)
      expect(nextTab('End', i, LAST), `End from ${i}`).toBe(LAST)
    }
  })

  it('with two tabs, and with only one', () => {
    expect(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].map((key) => nextTab(key, 1, 1))).toEqual([0, 0, 0, 0])
    expect(['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].map((key) => nextTab(key, 0, 0))).toEqual([
      0, 0, 0, 0, 0, 0,
    ])
  })

  it.each(['Tab', 'Enter', ' ', 'Escape', 'PageDown', 'PageUp', 'a', ''])('leaves the key "%s" alone', (key) => {
    for (const i of [0, 3, LAST]) expect(nextTab(key, i, LAST)).toBeNull()
  })
})
