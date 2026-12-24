// T10.2: the Privacy notice covers the start times a live stack now holds (TASKS.md Milestone 10, T10.2: the section on
// live stacks, "Live PaddleLine stacks" since T11.10, also lists when each game on court started). The rest of the
// section is in legal.test.ts.
import { describe, expect, it } from 'vitest'
import { privacy } from './legal'

const page = privacy('support@example.test')
const live = page.sections.find((s) => s.title === 'Live PaddleLine stacks')
const paragraphs = [...(live?.paragraphs ?? []), ...(live?.list ?? [])]

describe('privacy(): start times in a live stack (T10.2)', () => {
  it('says a live stack holds when each game on court started, with what it already listed', () => {
    const holds = paragraphs.find((p) => /a live stack holds/i.test(p))
    expect(holds, 'the paragraph that lists what a live stack holds').toBeDefined()
    expect(holds).toMatch(/when each game on court (started|began)/i)
    for (const already of [/title/, /courts/, /player names/, /games and their scores/, /no levels, emails or phone numbers/]) {
      expect(holds).toMatch(already)
    }
  })

  it('is dated December 2026', () => {
    expect(page.updated).toBe('December 2026')
  })
})
