// T10.6a Players' live view: its copy (TASKS.md Milestone 10, T10.6a, "Plan (2026-12-23)"). Keys under
// `paddleStack.viewer` in src/config/paddleStack.ts (re-exported by site.ts). How they are used is in
// features/stack/live/PlayerView.place.t106a.test.tsx, PlayerView.board.t106a.test.tsx and ShareMyCard.test.tsx.
import { describe, expect, it } from 'vitest'
import { paddleStack } from './site'

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const me = () => paddleStack.viewer.me
const viewer = () => paddleStack.viewer

describe('the place card’s copy (T10.6a)', () => {
  it('the place in line, with the right ending', () => {
    const places = [1, 2, 3, 4, 5, 10, 11, 12, 13, 20, 21, 22, 23, 24, 101, 111, 112, 113]
    expect(places.map((n) => me().inLine(n))).toEqual(
      ['1st', '2nd', '3rd', '4th', '5th', '10th', '11th', '12th', '13th', '20th', '21st', '22nd', '23rd', '24th', '101st', '111th', '112th', '113th'].map(
        (n) => `${n} in line`,
      ),
    )
  })

  it('how many games go on first', () => {
    expect(me().ahead(0)).toBe('You’re in the next game.')
    expect(me().ahead(1)).toBe('One game goes on before yours.')
    expect(me().ahead(2)).toBe('2 games go on before yours.')
    expect(me().ahead(11)).toBe('11 games go on before yours.')
  })

  it('the court, and with and against whom, in doubles and singles', () => {
    expect(me().onCourt(12)).toMatch(/court 12\b/i)
    const doubles = me().teams(['Cy'], ['Ben', 'Dee'])
    for (const name of ['Cy', 'Ben', 'Dee']) expect(doubles).toContain(name)
    expect(doubles).toMatch(/\bwith\b/i)
    expect(doubles).toMatch(/\bagainst\b/i)
    const singles = me().teams([], ['Ben'])
    expect(singles).toMatch(/\bagainst Ben\b/i)
    expect(singles).not.toMatch(/\bwith\b|undefined/i)
  })

  it('whose card it is, and "Change the name"', () => {
    expect(me().you('Ana')).toContain('Ana')
    expect(me().change('Ana')).toMatch(/change the name/i)
  })

  it('the rest is there', () => {
    const { label, ask, pickLabel, pickPrompt, show, lineOnly, onBreak, onBreakHint, waiting, waitingHint } = me()
    for (const [key, text] of Object.entries({ label, ask, pickLabel, pickPrompt, show, lineOnly, onBreak, onBreakHint, waiting, waitingHint })) {
      expect((text ?? '').trim(), key).not.toBe('')
    }
  })

  it('waiting (rounds, Round Robin) promises no place or number of games', () => {
    expect(`${me().waiting} ${me().waitingHint}`).not.toMatch(/\d|\b(one|next) game\b/i)
  })
})

describe('the rest of the player view’s copy (T10.6a)', () => {
  it('Full standings, Make my card and the player’s games', () => {
    expect(viewer().fullStandings).toBe('Full standings')
    expect(viewer().myCard.button).toBe('Make my card')
    expect(viewer().myCard.pickTitle.trim()).not.toBe('')
    expect(viewer().myCard.make.trim()).not.toBe('')
    expect(viewer().games.title.trim()).not.toBe('')
    expect(viewer().games.empty.trim()).not.toBe('')
    expect(viewer().games.record(3, 2)).toMatch(/\b3\b.*\b2\b/)
  })

  it('the old picker’s copy is gone', () => {
    for (const key of ['pickLabel', 'pickPrompt', 'cancel']) expect(viewer().myCard, key).not.toHaveProperty(key)
  })
})
