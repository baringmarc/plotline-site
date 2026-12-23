// T10.1 copy (TASKS.md Milestone 10): copy that said "1st and 3rd against 2nd and 4th" now says partners change. Plan
// names in src/config/paddleStack.ts (re-exported by site.ts): the `fair` format's `details` and the guide's
// "Fair rotation" item. A new partner every game stays Americano's promise (SPEC §4 "Fair rotation": with a multiple of
// 4 players each has 3 partners).
import { describe, expect, it } from 'vitest'
import { paddleStack } from './site'

const fair = paddleStack.formats.find((f) => f.id === 'fair')!
const guideItem = paddleStack.guide.sections.find((x) => x.title === fair.label)!

/** The sentences that mention partners. */
const aboutPartners = (text: string) => text.split(/(?<=[.!?])\s+/).filter((x) => /partner/i.test(x))
const CHANGE = /\b(chang\w*|new|different|mix\w*|rotat\w*|swap\w*|haven[’']t|fewest|least|repeat\w*)\b/i

describe('Fair rotation copy says partners change (T10.1)', () => {
  it('no copy describes the fixed split any more', () => {
    expect(JSON.stringify(paddleStack)).not.toMatch(/1st (and|&) 3rd|2nd (and|&) 4th/i)
  })

  it.each([
    ['the format card’s explanation', fair.details],
    ['the guide’s Fair rotation item', guideItem.body],
  ])('%s says partners change', (_label, text) => {
    expect(aboutPartners(text).some((x) => CHANGE.test(x)), text).toBe(true)
  })

  it.each([
    ['the format card’s explanation', fair.details],
    ['the guide’s Fair rotation item', guideItem.body],
  ])('%s doesn’t promise a new partner every game (Americano’s promise)', (_label, text) => {
    expect(text).not.toMatch(/(new|different) partners? (every|each) (game|time)/i)
  })

  it('it still says the next in line play, everyone goes to the back, and games stay even', () => {
    expect(fair.details).toMatch(/waiting longest|next in line/i)
    expect(fair.details).toMatch(/back of the line/i)
    expect(fair.details).toMatch(/same number of games/i)
    expect(fair.details, 'singles is still explained').toMatch(/singles/i)
  })
})
