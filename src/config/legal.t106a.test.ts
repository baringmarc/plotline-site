// T10.6a: the Privacy notice covers the name a player picks on a live stack (TASKS.md Milestone 10, T10.6a: "The name is
// kept on that phone for that live link only … It's never sent"; Files: "src/config/legal.ts (the name stays on the
// phone)"). The rest of the section is in legal.test.ts and legal.t102.test.ts.
import { describe, expect, it } from 'vitest'
import { privacy } from './legal'

describe('privacy(): the name a player picks (T10.6a)', () => {
  it('"Live PaddleLine stacks" says the picked name stays on the player’s phone and is never sent', () => {
    const live = privacy('support@example.test').sections.find((s) => s.title === 'Live PaddleLine stacks')
    const text = [...(live?.paragraphs ?? []), ...(live?.list ?? [])]
    const picked = text.find((p) => /never sent/i.test(p))
    expect(picked, 'the paragraph about the picked name').toBeDefined()
    expect(picked).toMatch(/\bname\b/i)
    expect(picked).toMatch(/\bpick/i)
    expect(picked).toMatch(/\bphone\b/i)
  })
})
