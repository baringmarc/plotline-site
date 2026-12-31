// T12.7 The Full standings popup is wider on a wide screen: the recap (TASKS.md Milestone 12, the user's change of
// 2026-12-31). Acceptance: "the Full standings popup is wider on a wide screen, in the recap and on a player's phone page
// … Every other popup keeps its width".
//
// Plan names: the sheet `recap.standings` opens has the class `st-full`, which stack.css widens. The player's page is in
// live/PlayerView.t127.test.tsx, how wide the class makes a sheet at each width in ../../styles/stack.t127.test.tsx, and
// what fits in the table (long names, "10–12", "100%", "+105", both themes) needs a browser.
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { paddleStack } from '../../config/site'
import { Recap } from './Recap'
import type { Session } from './types'

const { recap } = paddleStack

/** Ana beat Ben 11–5. */
const session: Session = {
  title: 'Friday night',
  play: 'singles',
  format: 'fair',
  courts: 1,
  players: ['Ana', 'Ben'].map((name) => ({ id: name, name, status: 'waiting' as const })),
  line: ['Ana', 'Ben'],
  games: [{ id: 'g1', court: 1, teamA: ['Ana'], teamB: ['Ben'], status: 'scored', scoreA: 11, scoreB: 5 }],
}
const show = () => render(<Recap session={session} date={new Date(2026, 11, 31, 21, 15)} />)
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('which of the recap’s popups is the wide one (T12.7)', () => {
  it('Full standings is', () => {
    show()
    press(recap.standings)
    expect(screen.getByRole('dialog', { name: recap.standings })).toHaveClass('sb-sheet', 'st-full')
  })

  it('All games isn’t, also right after Full standings', () => {
    show()
    press(recap.standings)
    fireEvent.keyDown(window, { key: 'Escape' })
    press(recap.games)
    const sheet = screen.getByRole('dialog', { name: recap.games })
    expect(sheet).toHaveClass('sb-sheet')
    expect(sheet).not.toHaveClass('st-full')
  })

  it('a player’s own page isn’t', () => {
    show()
    const box = screen.getByRole('searchbox', { name: recap.find })
    fireEvent.change(box, { target: { value: 'Ana' } })
    fireEvent.submit(box.closest('form')!)
    const sheet = screen.getByRole('dialog', { name: 'Ana' })
    expect(sheet).toHaveClass('sb-sheet')
    expect(sheet).not.toHaveClass('st-full')
  })
})
