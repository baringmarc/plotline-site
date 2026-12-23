// T9.7: the how-to under the tool names Milestone 9's options with the labels the organizer sees on screen. T10.8 (user,
// 2026-12-24) changed the courts sentence: any court can close.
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
    // T10.3a: the buttons read "Add a court" and "Close court 2" (any number in the guide, or none).
    expect(board.addCourt).toBe('Add a court')
    expect(guideText).toContain(board.addCourt)
    expect(guideText).toContain(board.closeCourt(2).replace(/ 2$/, ''))
    expect(guideText, 'the old button names').not.toMatch(/[+−] Court/)
    // T10.8 (user, 2026-12-24): any court can close, not only the last.
    expect(guideText).not.toMatch(/Close court takes away the last/i)
  })

  it('Replace and Fixed match, and the formats that offer fixed matches', () => {
    expect(guideText).toContain('Replace')
    // T10.3a: names on a court are no longer buttons; Replace is in the court's options.
    expect(guideText).not.toMatch(/tap a name on a court/i)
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
    expect(leaving!.a, 'names on a court are no longer buttons (T10.3a)').not.toMatch(/tap their name on the court/i)
  })
})
