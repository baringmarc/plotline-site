// T9.3 Winner-only scoring: picking the mode on the start screen (TASKS.md Milestone 9; SPEC §6 rows of 2026-12-07).
// Do: "a session-wide scoring mode picked on the start screen: Points (default, today's behavior with T9.2's rule) or
// Winner only … The mode is fixed for the session."
// Plan names: `StartForm` has a "Scoring" fieldset (`paddleStack.start.scoringLabel` = "Scoring") with radios from
// `paddleStack.start.scorings` = [{ id: 'points', label: 'Points' }, { id: 'winner', label: 'Winner only' }], Points
// checked by default; the started session carries the choice. `startSession({ …, scoring })` passes it to `createSession`.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import { StackError, scoringOf } from './engine'
import { StartForm } from './StartForm'
import { startSession } from './startOptions'
import type { Session } from './types'

const { start } = paddleStack

function renderForm() {
  const onStart = vi.fn<(s: Session) => void>()
  render(
    <MemoryRouter>
      <StartForm onStart={onStart} />
    </MemoryRouter>,
  )
  return onStart
}

const scoringGroup = () => screen.getByRole('group', { name: start.scoringLabel })
const scoringRadio = (label: string) => within(scoringGroup()).getByRole('radio', { name: label })
const labelOf = (id: 'points' | 'winner') => start.scorings.find((x) => x.id === id)!.label

async function fillAndStart(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('textbox', { name: start.namesLabel }))
  await user.paste('Andrew\nMaria\nJuan\nJose\nAna')
  await user.click(screen.getByRole('button', { name: start.submitWith(5, 2) }))
}

describe('scoring copy (T9.3)', () => {
  it('the fieldset is "Scoring" with Points and Winner only, in that order', () => {
    expect(start.scoringLabel).toBe('Scoring')
    expect(start.scorings).toEqual([
      { id: 'points', label: 'Points' },
      { id: 'winner', label: 'Winner only' },
    ])
  })
})

describe('StartForm: the Scoring choice (T9.3)', () => {
  it('shows a Scoring group with one radio per mode, Points checked by default', () => {
    renderForm()
    const radios = within(scoringGroup()).getAllByRole('radio') as HTMLInputElement[]
    expect(radios).toHaveLength(2)
    expect(scoringRadio(labelOf('points'))).toBeChecked()
    expect(scoringRadio(labelOf('winner'))).not.toBeChecked()
  })

  it('starts a Points session by default (no scoring field written)', async () => {
    const user = userEvent.setup()
    const onStart = renderForm()
    await fillAndStart(user)
    expect(onStart).toHaveBeenCalledTimes(1)
    const s = onStart.mock.calls[0][0]
    expect(scoringOf(s)).toBe('points')
    expect(s.scoring).toBeUndefined()
  })

  it('starts a Winner only session when Winner only is picked', async () => {
    const user = userEvent.setup()
    const onStart = renderForm()
    await user.click(scoringRadio(labelOf('winner')))
    expect(scoringRadio(labelOf('winner'))).toBeChecked()
    expect(scoringRadio(labelOf('points'))).not.toBeChecked()
    await fillAndStart(user)
    const s = onStart.mock.calls[0][0]
    expect(scoringOf(s)).toBe('winner')
    expect(s.players.map((p) => p.name)).toEqual(['Andrew', 'Maria', 'Juan', 'Jose', 'Ana'])
  })

  it('keeps the choice across a play change (singles, Winner only)', async () => {
    const user = userEvent.setup()
    const onStart = renderForm()
    await user.click(scoringRadio(labelOf('winner')))
    const singles = start.plays.find((p) => p.id === 'singles')!.label
    await user.click(within(screen.getByRole('group', { name: start.playLabel })).getByRole('radio', { name: new RegExp(`^${singles}`) }))
    await fillAndStart(user)
    const s = onStart.mock.calls[0][0]
    expect(s.play).toBe('singles')
    expect(scoringOf(s)).toBe('winner')
  })
})

describe('startSession passes the scoring to createSession (T9.3)', () => {
  const base = { title: '', play: 'doubles' as const, format: 'fair' as const, courts: 1, players: ['A', 'B', 'C', 'D'], pairs: [] as [string, string][] }

  it("scoring: 'winner' starts a Winner only session", () => {
    const s = startSession({ ...base, scoring: 'winner' })
    expect(scoringOf(s)).toBe('winner')
    expect(s.scoring).toBe('winner')
  })

  it("scoring: 'points' starts a Points session with no scoring field", () => {
    const s = startSession({ ...base, scoring: 'points' })
    expect(scoringOf(s)).toBe('points')
    expect(s.scoring).toBeUndefined()
  })

  it('an unknown scoring is refused with bad-scoring', () => {
    let caught: unknown
    try {
      startSession({ ...base, scoring: 'sets' as 'points' })
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(StackError)
    expect((caught as StackError).code).toBe('bad-scoring')
  })

  it('keeps pairs and the scoring together (locked pair in a Winner only session)', () => {
    const s = startSession({ ...base, players: ['A', 'B', 'C', 'D', 'E', 'F'], pairs: [['A', 'B']], scoring: 'winner' })
    expect(scoringOf(s)).toBe('winner')
    const a = s.players.find((p) => p.name === 'A')!
    expect(s.players.find((p) => p.id === a.partner)?.name).toBe('B')
  })
})
