// T10.2 Start times: whole minutes on court (TASKS.md Milestone 10, T10.2; SPEC §6 rows of 2026-12-23).
// Do: "A game with no start time, or a clock that is behind, shows no minutes and never a negative number."
// Plan name: `minutesOnCourt(game: Game, now: number): number | null` in `src/features/stack/gameTime.ts`: whole minutes,
// rounded down; null when the game has no `startedAt` or `now` is before it.
import { describe, expect, it } from 'vitest'
import { minutesOnCourt } from './gameTime'
import type { Game } from './types'

const MIN = 60_000

const game = (startedAt?: number): Game => ({
  id: 'g1',
  court: 1,
  teamA: ['p1', 'p3'],
  teamB: ['p2', 'p4'],
  status: 'playing',
  ...(startedAt === undefined ? {} : { startedAt }),
})

describe('minutesOnCourt (T10.2)', () => {
  const start = Date.parse('2026-12-23T19:00:00+08:00')

  it.each<[string, number, number]>([
    ['at the very start', 0, 0],
    ['1 ms before the first minute', MIN - 1, 0],
    ['at one minute', MIN, 1],
    ['1 ms before the second minute', 2 * MIN - 1, 1],
    ['at 9 min 59.999 s', 10 * MIN - 1, 9],
    ['after an hour and a half', 90 * MIN, 90],
  ])('counts whole minutes, rounded down: %s', (_label, after, minutes) => {
    expect(minutesOnCourt(game(start), start + after)).toBe(minutes)
  })

  it.each<[string, string, string, number]>([
    ['a late night game past midnight in Manila', '2026-12-23T23:50:00+08:00', '2026-12-24T00:05:30+08:00', 15],
    ['an early morning game past 8 AM in Manila (midnight in UTC)', '2026-12-24T07:55:00+08:00', '2026-12-24T08:07:00+08:00', 12],
  ])('%s', (_label, from, to, minutes) => {
    expect(minutesOnCourt(game(Date.parse(from)), Date.parse(to))).toBe(minutes)
  })

  it('a game with no start time has no minutes', () => {
    expect(minutesOnCourt(game(), start)).toBeNull()
  })

  it.each([1, 30_000, MIN, 180 * MIN])('a clock %i ms behind the start gives no minutes, never a negative number', (behind) => {
    expect(minutesOnCourt(game(start), start - behind)).toBeNull()
  })

  it('a start time of 0 is a start time', () => {
    expect(minutesOnCourt(game(0), 5 * MIN)).toBe(5)
  })
})
