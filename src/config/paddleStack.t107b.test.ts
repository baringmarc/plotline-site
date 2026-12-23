// T10.7b Share cards, the card studio: the copy (TASKS.md Milestone 10, T10.7b; CLAUDE.md "Visitor-facing copy lives in
// src/config/site.ts"). The words the Do and the Plan set are checked as written; the rest only for being there.
import { describe, expect, it } from 'vitest'
import { paddleStack } from './site'

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const share = () => paddleStack.share

describe('paddleStack.share: the card studio (T10.7b)', () => {
  it('names the four tabs', () => {
    expect(share().tabs).toMatchObject({ font: 'Font', court: 'Court', layout: 'Layout', show: 'Show' })
  })

  it('has Save beside Share, and calls the backgrounds Court', () => {
    expect(share()).toMatchObject({ dialogTitle: 'Share a card', saveButton: 'Save', shareButton: 'Share', backgroundLabel: 'Court' })
  })

  it('asks for a photo, then offers to change it', () => {
    expect(share()).toMatchObject({ photoLabel: 'Your own photo', photoChange: 'Change photo' })
    expect(share().photoNote).toMatch(/device/i)
    expect(new Set([share().photoLabel, share().photoChange, share().photoChoice]).size, 'three different names').toBe(3)
  })

  it('has the Sticker’s name, its hint and its win rate', () => {
    expect(share().layout.looks.sticker).toBe('Sticker')
    expect(share().layout.stickerHint.trim()).not.toBe('')
    expect([83, 0, 100].map((n) => share().winsPercent(n))).toEqual(['83% wins', '0% wins', '100% wins'])
  })

  it('says how many images a long session’s standings take', () => {
    expect(share().pagesLabel(2)).toContain('2')
    expect(share().pagesLabel(2)).not.toBe(share().pagesLabel(3))
  })
})
