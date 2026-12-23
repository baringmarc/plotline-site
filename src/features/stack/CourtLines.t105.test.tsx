// T10.5 TV board (TASKS.md Milestone 10): "the courts are drawn as in T10.3a". Plan: "`CourtLines({ singles })` in its
// own file, shared by the board and the TV"; on the TV it is in `.stack-tv-pitch`, on the board in `.sb-pitch`.
// The drawing itself is T10.3a's; here, that both screens use it, for singles and doubles.
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { CourtCard } from './CourtCard'
import { CourtLines } from './CourtLines'
import { createSession, fillCourts } from './engine'
import { DEFAULT_TARGET } from './score'
import { TvBoard } from './TvBoard'
import type { Play } from './types'

const { tv } = paddleStack

/** The drawing alone, as markup. */
function lines(play: Play): string {
  const { container, unmount } = render(<CourtLines singles={play === 'singles'} />)
  const svg = container.querySelector('svg')
  expect(svg, 'the drawn court').not.toBeNull()
  const markup = svg!.outerHTML
  unmount()
  return markup
}

const session = (play: Play) => fillCourts(createSession({ format: 'fair', courts: 1, play, names: ['Ana', 'Ben', 'Cy', 'Dee', 'Eli'] }))

describe('CourtLines (T10.5: one drawing for the board and the TV)', () => {
  it('is decoration, with no text for screen readers', () => {
    const { container } = render(<CourtLines singles={false} />)
    const svg = container.querySelector('svg')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg!.textContent).toBe('')
  })

  it('a singles court is drawn differently from a doubles court', () => {
    expect(lines('singles')).not.toBe(lines('doubles'))
  })

  it.each(['singles', 'doubles'] as const)('the TV’s and the board’s courts have it, %s', (play) => {
    const want = lines(play)
    const s = session(play)
    const { unmount } = render(<TvBoard session={s} nowOn={null} onExit={vi.fn()} />)
    const pitch = screen.getByRole('region', { name: `${tv.court} 1` }).querySelector('.stack-tv-pitch')
    expect(pitch?.querySelector('svg')?.outerHTML, 'on the TV').toBe(want)
    unmount()
    const { container } = render(
      <CourtCard number={1} game={s.games[0]} session={s} now={0} target={DEFAULT_TARGET} onTarget={vi.fn()} act={vi.fn()} />,
    )
    expect(container.querySelector('.sb-pitch svg')?.outerHTML, 'on the board').toBe(want)
  })
})
