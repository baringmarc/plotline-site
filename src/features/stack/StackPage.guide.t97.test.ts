// T9.7: the how-to under the tool names Milestone 9's options with the labels the organizer sees on screen.
import { describe, expect, it } from 'vitest'
import { paddleStack } from '../../config/site'

const { guide, faq, start, board } = paddleStack
const guideText = guide.sections.map((s) => `${s.title} ${s.body}`).join(' ')

describe('paddleStack guide names the Milestone 9 options (T9.7)', () => {
  it('both scoring modes, by their start-screen labels, and the 11-point rule', () => {
    for (const s of start.scorings) expect(guideText).toContain(s.label)
    expect(guideText).toMatch(/\b11\b/)
  })

  it('adding and removing a court, by the board buttons', () => {
    expect(guideText).toContain(board.addCourt)
    expect(guideText).toContain(board.removeCourt)
  })

  it('Replace and Fixed match, and the formats that offer fixed matches', () => {
    expect(guideText).toContain('Replace')
    expect(guideText).toContain(board.matchButton)
    for (const id of ['fair', 'skill-groups', 'winners-losers']) {
      const f = paddleStack.formats.find((x) => x.id === id)
      expect(f, `format ${id}`).toBeDefined()
      expect(guideText).toContain(f!.label)
    }
  })

  it('the FAQ answer about someone leaving mentions Replace', () => {
    const leaving = faq.items.find((i) => /leaves early/i.test(i.q))
    expect(leaving).toBeDefined()
    expect(leaving!.a).toContain('Replace')
  })
})
