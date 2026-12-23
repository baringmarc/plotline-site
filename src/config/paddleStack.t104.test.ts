// T10.4 Shorter setup: the start screen's copy (TASKS.md Milestone 10, T10.4, "Plan (2026-12-23), names the tests and
// the code share"). Keys under `paddleStack.start` in src/config/paddleStack.ts (re-exported by site.ts). How they are
// used is in features/stack/StartForm.t104.test.tsx.
import { describe, expect, it } from 'vitest'
import { paddleStack } from './site'

const { start } = paddleStack

describe('start screen copy (T10.4)', () => {
  it('players: the box, Done, the count and Edit the list', () => {
    expect(start.namesLabel).toBe('Players')
    expect(start.namesDone).toBe('Done')
    expect(start.playersCount(14)).toBe('14 players')
    expect(start.playersCount(2)).toBe('2 players')
    expect(start.playersCount(1)).toBe('1 player')
    expect(start.edit).toBe('Edit the list')
  })

  it('chips: the hint, with and without partners, and the dialog’s words', () => {
    expect(start.chipsHint).toBe('Tap a name to set a level or a partner.')
    expect(start.chipsHintLevel).toBe('Tap a name to set a level.')
    expect(start.levelFor('Ana')).toBe('Level for Ana')
    expect(start.noLevel).toBe('Any level')
    expect(start.levels).toEqual([
      { value: 1, label: 'Beginner' },
      { value: 2, label: 'Intermediate' },
      { value: 3, label: 'Advanced' },
    ])
    expect(start.pair).toBe('Pair with someone')
    expect(start.pairWho).toBe('Who with?')
    expect(start.unlock).toBe('Unlock')
  })

  it('rotation and courts', () => {
    expect(start.formatLabel).toBe('Rotation')
    expect(start.formatCount(6)).toBe('6 to choose from')
    expect(start.formatCount(5)).toBe('5 to choose from')
    expect(start.courtsLabel).toBe('Courts')
    expect(start.fewerCourts).toBe('One court fewer')
    expect(start.moreCourts).toBe('One court more')
  })

  it('the Start button says what it starts, one or many', () => {
    expect(start.submitWith(14, 2)).toBe('Start with 14 players on 2 courts')
    expect(start.submitWith(14, 1)).toBe('Start with 14 players on 1 court')
    expect(start.submitWith(1, 1)).toBe('Start with 1 player on 1 court')
    expect(start.submitWith(1, 12)).toBe('Start with 1 player on 12 courts')
    expect(start.submit).toBe('Start the stack')
  })

  it('the copy of the menus on every chip is gone', () => {
    for (const k of ['pairPlaceholder', 'pairWith', 'playersLabel', 'pairsHint']) expect(start, k).not.toHaveProperty(k)
  })
})
