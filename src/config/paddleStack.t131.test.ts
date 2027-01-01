// T13.1 The share card full screen: the copy (TASKS.md Milestone 13, the user's calls, 2027-01-02; SPEC §6 row of that
// date; CLAUDE.md "Visitor-facing copy lives in src/config/site.ts"). "Save stays a download on every device …; the note
// says how to get the picture into Photos." "Inside Messenger, Facebook or Instagram the studio keeps its own note, which
// now says to tap the card first, and the full-screen view shows it too. … the way out to Safari or Chrome stays in it";
// settled at the plan: "the in-app note in the view leaves out 'tap the card', which is done by then". Which note shows
// where: src/features/stack/shareCards/ShareCardDialog.inApp.test.tsx.
import { describe, expect, it } from 'vitest'
import { paddleStack } from './site'

/** Read lazily so a missing key fails the test that uses it, not the whole file. */
const share = () => paddleStack.share
const full = () => paddleStack.share.full

describe('paddleStack.share.full: the card full screen (T13.1)', () => {
  it('names the button that opens it, the view and the picture in it', () => {
    for (const text of [full().open, full().title, full().alt]) expect(text.trim()).not.toBe('')
    // Two dialogs are open at once, and the box over the preview is a button of its own.
    expect(full().title).not.toBe(share().dialogTitle)
    expect(full().open).not.toBe(share().layout.move)
  })

  it('tells several pictures apart, and says which of them is shown', () => {
    for (const say of [full().pageAlt, full().count]) {
      expect(say(2, 3)).toMatch(/2.*3/)
      expect(new Set([say(1, 2), say(2, 2), say(1, 3)]).size).toBe(3)
    }
  })

  it('on a touch screen: press and hold the card to save it to Photos', () => {
    expect(full().holdNote).toMatch(/hold/i)
    expect(full().holdNote).toMatch(/save/i)
    expect(full().holdNote).toMatch(/Photos/)
    expect(share(), 'the note under the studio’s preview is gone').not.toHaveProperty('holdHint')
  })

  it('inside Messenger, Facebook or Instagram: tap the card first, then press and hold it, or Safari or Chrome', () => {
    for (const note of [share().inAppNote, full().inAppNote]) {
      expect(note).toMatch(/hold/i)
      expect(note).toMatch(/Safari/)
      expect(note).toMatch(/Chrome/)
    }
    expect(share().inAppNote).toMatch(/\btap\b.*\bcard\b.*\bhold\b/i)
    expect(full().inAppNote, 'done by then').not.toMatch(/\btap the card\b/i)
    expect(new Set([share().inAppNote, full().inAppNote, full().holdNote]).size).toBe(3)
  })
})
