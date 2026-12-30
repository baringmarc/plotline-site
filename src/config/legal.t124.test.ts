// T12.4: the Privacy notice covers what a live stack now holds (TASKS.md Milestone 12, T12.4; SPEC §6 row of 2026-12-30:
// "skill levels go in the live snapshot openly, and the privacy notice says so"). Do: the section on live stacks "says a
// live stack holds players' skill levels when the organizer set them, in place of 'It holds no levels'". Plan: it also
// lists the pairs, and says when each game started (every game, not only those on court). The rest of the section is in
// legal.test.ts, legal.t102.test.ts and legal.t106a.test.ts.
import { describe, expect, it } from 'vitest'
import { privacy } from './legal'

const page = privacy('support@example.test')
const live = page.sections.find((s) => s.title === 'Live PaddleLine stacks')
const paragraphs = [...(live?.paragraphs ?? []), ...(live?.list ?? [])]
const holds = () => paragraphs.find((p) => /a live stack holds/i.test(p)) ?? ''

describe('privacy(): what a live stack holds for a co-host (T12.4)', () => {
  it('lists the skill levels and the pairs the organizer set', () => {
    expect(holds()).toMatch(/skill levels?/i)
    expect(holds()).toMatch(/\bpairs?\b/i)
    expect(holds()).toMatch(/organizer (has )?set/i)
  })

  it('says when each game started, not only the games on court', () => {
    expect(holds()).toMatch(/when each game (started|began)/i)
    expect(holds()).not.toMatch(/each game on court/i)
  })

  it('still says it holds no emails or phone numbers, and no longer that it holds no levels', () => {
    expect(holds()).toMatch(/no emails or phone numbers/i)
    expect(paragraphs.join(' ')).not.toMatch(/no (skill )?levels/i)
  })

  it('the notice stays dated December 2026', () => {
    expect(page.updated).toBe('December 2026')
  })
})
