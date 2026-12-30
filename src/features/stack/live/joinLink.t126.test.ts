// T12.6 The two links of a live session (TASKS.md Milestone 12; court-booking-system docs/PLATFORM.md §4 "Co-host link"):
// the co-host's, `/paddle-stack?host=<code>#key=<secret>`, with the key in the fragment alone, and the players', as it was.
// Name from the approved plan: `cohostUrl(code, secret)`.
import { describe, expect, it } from 'vitest'
import { parseCohostLink, parseHandoff } from './handoff'
import { cohostUrl, joinUrl, shortJoinLink } from './joinLink'

const CODE = 'abcDEF123_-xyz'
const SECRET = 's3cr3t_VALUE-9'

describe('cohostUrl (T12.6)', () => {
  it('is this site’s /paddle-stack with the code in ?host= and the key in the fragment', () => {
    expect(cohostUrl(CODE, SECRET)).toBe(`${window.location.origin}/paddle-stack?host=${CODE}#key=${SECRET}`)
  })

  it('has the key in the fragment only, never in the path or the query string', () => {
    const url = new URL(cohostUrl(CODE, SECRET))
    expect(url.hash).toBe(`#key=${SECRET}`)
    expect(`${url.pathname}${url.search}`).not.toContain(SECRET)
    expect(url.searchParams.has('key')).toBe(false)
  })

  it('is read back as the same code and key, and not as a venue’s hand-off', () => {
    const { search, hash } = new URL(cohostUrl(CODE, SECRET))
    expect(parseCohostLink(search, hash)).toEqual({ code: CODE, secret: SECRET })
    expect(parseHandoff(search, hash)).toBeNull()
  })
})

describe('the players’ link still can’t change anything (T12.6)', () => {
  it('holds the code alone, and isn’t read as a co-host’s', () => {
    expect(joinUrl(CODE)).toBe(`${window.location.origin}/paddle-stack/live/${CODE}`)
    expect(shortJoinLink(CODE)).toBe(`${window.location.host}/paddle-stack/live/${CODE}`)
    const { search, hash } = new URL(joinUrl(CODE))
    expect([search, hash]).toEqual(['', ''])
    expect(parseCohostLink(search, hash)).toBeNull()
  })
})
