// T10.2: the Privacy notice covers the start times a live stack now holds (TASKS.md Milestone 10, T10.2: the section on
// live stacks, "Live PaddleLine stacks" since T11.10, also lists when each game started: every game since T12.4, not only
// those on court). T12.4 also drops "no levels"; what it lists instead is in legal.t124.test.ts, the rest of the section in
// legal.test.ts.
import { describe, expect, it } from 'vitest'
import { privacy } from './legal'

const page = privacy('support@example.test')
const live = page.sections.find((s) => s.title === 'Live PaddleLine stacks')
const paragraphs = [...(live?.paragraphs ?? []), ...(live?.list ?? [])]

describe('privacy(): start times in a live stack (T10.2)', () => {
  it('says a live stack holds when each game started, with what it already listed', () => {
    const holds = paragraphs.find((p) => /a live stack holds/i.test(p))
    expect(holds, 'the paragraph that lists what a live stack holds').toBeDefined()
    expect(holds).toMatch(/when each game (started|began)/i)
    for (const already of [/title/, /courts/, /player names/, /games and their scores/, /no emails or phone numbers/]) {
      expect(holds).toMatch(already)
    }
  })

  it('is dated December 2026', () => {
    expect(page.updated).toBe('December 2026')
  })
})
