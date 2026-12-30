// T12.6: the Privacy notice says who can change a live session (TASKS.md Milestone 12, "Plan approved": user, 2026-12-31:
// "The privacy notice gets one sentence: anyone with the co-host link can change the session"). The rest of the section is
// in legal.test.ts, legal.t102.test.ts, legal.t106a.test.ts and legal.t124.test.ts.
import { describe, expect, it } from 'vitest'
import { privacy } from './legal'

const page = privacy('support@example.test')
const live = page.sections.find((s) => s.title === 'Live PaddleLine stacks')
const text = [...(live?.paragraphs ?? []), ...(live?.list ?? [])].join(' ')

describe('privacy(): the co-host link (T12.6)', () => {
  it('says anyone with the co-host link can change the session', () => {
    expect(text).toMatch(/anyone (with|who has) (the|a|its) co-host link can (also )?change the session/i)
  })

  it('still says anyone with the players’ link or QR code can see the stack', () => {
    expect(text).toMatch(/anyone with the stack’s link or QR code can see it/i)
  })
})
