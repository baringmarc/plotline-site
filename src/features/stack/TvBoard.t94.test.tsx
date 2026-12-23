// T9.4 Add or remove a court during a session: the TV board (TASKS.md Milestone 9; SPEC §4; SPEC §6 rows of
// 2026-12-07). Do: "The TV board and the live snapshot follow". Acceptance: "tests cover … the TV and the snapshot
// showing the new count". Plan: one court region (`${tv.court} ${n}`) per open court, driven here with sessions
// changed by `addCourt` and `closeCourt` (T10.8). Closing a court other than the last is in TvBoard.t108close.test.tsx.
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { paddleStack } from '../../config/site'
import { addCourt, closeCourt, createSession, fillCourts, recordScore } from './engine'
import { TvBoard } from './TvBoard'
import type { Session } from './types'

const { tv } = paddleStack
const NAMES = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ida', 'Jo']

const start = (courts: number, count = 8) => fillCourts(createSession({ format: 'fair', courts, names: NAMES.slice(0, count) }))
const playingOn = (s: Session, court: number) => s.games.find((g) => g.court === court && g.status === 'playing')!

const renderTv = (session: Session) => render(<TvBoard session={session} nowOn={null} onExit={() => {}} />)
const courtLabel = new RegExp(`^${tv.court} \\d+$`)
const courtRegions = () => screen.queryAllByRole('region', { name: courtLabel })
const tvCourt = (n: number) => screen.getByRole('region', { name: `${tv.court} ${n}` })

describe('the TV board follows the court count (T9.4)', () => {
  it('after adding a court, the TV shows Court 2 with the players who went on it', () => {
    const s = fillCourts(addCourt(start(1)))
    renderTv(s)
    expect(courtRegions().map((r) => r.getAttribute('aria-label'))).toEqual([`${tv.court} 1`, `${tv.court} 2`])
    const c2 = tvCourt(2)
    // T10.5: the teams are one sentence for screen readers; the drawn names are decoration beside it.
    expect(within(c2).getByText(`Eli & Gus ${tv.vs} Fay & Hal`)).toBeInTheDocument()
  })

  it('a court added with too few waiting shows as waiting on the TV', () => {
    const s = fillCourts(addCourt(start(1, 6)))
    renderTv(s)
    expect(courtRegions()).toHaveLength(2)
    expect(within(tvCourt(2)).getByText(tv.waiting)).toBeInTheDocument()
  })

  it('after removing the last court, the TV no longer shows it', () => {
    let s = start(2)
    s = fillCourts(closeCourt(recordScore(s, playingOn(s, 2).id, 11, 3), 2))
    renderTv(s)
    expect(courtRegions().map((r) => r.getAttribute('aria-label'))).toEqual([`${tv.court} 1`])
    expect(screen.queryByRole('region', { name: `${tv.court} 2` })).toBeNull()
  })

  it('12 courts: the TV shows all twelve, in order', () => {
    const s = fillCourts(addCourt(start(11, 10)))
    renderTv(s)
    expect(courtRegions().map((r) => r.getAttribute('aria-label'))).toEqual(
      Array.from({ length: 12 }, (_, i) => `${tv.court} ${i + 1}`),
    )
  })
})
