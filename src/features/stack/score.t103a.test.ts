// T10.3a Two-tap scoring: what the winner scores when only the loser's points are tapped (TASKS.md Milestone 10).
// Do: "'Playing to' 11, 15 or 21 …; '10 or more' covers long games (the winner gets 2 more than the loser, or the
// target if higher)".
// Plan name: `winnerPoints(target, loser)` in `src/features/stack/score.ts`: "the target, or loser + 2 when that's higher".
import { describe, expect, it } from 'vitest'
import { winnerPoints } from './score'

describe('winnerPoints (T10.3a)', () => {
  it.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])('playing to 11, the loser with %i: the winner has 11', (loser) => {
    expect(winnerPoints(11, loser)).toBe(11)
  })

  it.each<[11 | 15 | 21, number, number]>([
    [11, 10, 12],
    [11, 11, 13],
    [11, 24, 26],
    [15, 9, 15],
    [15, 13, 15],
    [15, 14, 16],
    [15, 24, 26],
    [21, 0, 21],
    [21, 19, 21],
    [21, 20, 22],
    [21, 24, 26],
  ])('playing to %i, the loser with %i: the winner has %i', (target, loser, winner) => {
    expect(winnerPoints(target, loser)).toBe(winner)
  })
})
