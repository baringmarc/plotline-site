// T12.6 The co-host link (TASKS.md Milestone 12; court-booking-system docs/PLATFORM.md §4 "Co-host link"):
// `/paddle-stack?host=<code>#key=<secret>`. The key is in the fragment, which browsers never send to a server. Names from
// the approved plan: `HOST_QUERY`, `parseCohostLink(search, hash)` -> { code, secret } | null, with the hand-off's rules
// (URL-safe base64 without padding). A chat app may add its own parameters. The venue hand-off is unchanged.
import { describe, expect, it } from 'vitest'
import { HANDOFF_QUERY, HOST_QUERY, parseCohostLink, parseHandoff } from './handoff'

describe('parseCohostLink: a good link (T12.6)', () => {
  it('is the query parameter host, not the hand-off’s', () => {
    expect(HOST_QUERY).toBe('host')
    expect(HANDOFF_QUERY).toBe('live')
  })

  it('reads the code from ?host= and the key from #key=, and nothing else', () => {
    expect(parseCohostLink('?host=abcDEF123_-xyz', '#key=s3cr3t_VALUE-9')).toEqual({ code: 'abcDEF123_-xyz', secret: 's3cr3t_VALUE-9' })
  })

  it.each([
    ['after it', '?host=CODE123&fbclid=IwAR0_x-9.z%2F', '#key=SECRET456'],
    ['before it', '?utm_source=messenger&host=CODE123', '#key=SECRET456'],
    ['in the fragment too', '?host=CODE123&igsh=abc%3D%3D', '#from=chat&key=SECRET456'],
  ])('a chat app’s own parameters %s change nothing', (_label, search, hash) => {
    expect(parseCohostLink(search, hash)).toEqual({ code: 'CODE123', secret: 'SECRET456' })
  })
})

describe('parseCohostLink: a malformed link gives null (T12.6)', () => {
  it.each([
    ['no query at all', '', '#key=SECRET456'],
    ['no host parameter', '?tv=1', '#key=SECRET456'],
    ['an empty code', '?host=', '#key=SECRET456'],
    ['a code with a space', '?host=ab%20cd', '#key=SECRET456'],
    ['a code with a slash', '?host=ab%2Fcd', '#key=SECRET456'],
    ['a code with padding', '?host=abcd%3D', '#key=SECRET456'],
    ['no fragment (the app cut it off)', '?host=CODE123', ''],
    ['an empty fragment', '?host=CODE123', '#'],
    ['a fragment without key', '?host=CODE123', '#secret=SECRET456'],
    ['an empty key', '?host=CODE123', '#key='],
    ['a key with a slash', '?host=CODE123', '#key=ab/cd'],
    ['a key with a plus', '?host=CODE123', '#key=ab+cd'],
    ['a key with padding', '?host=CODE123', '#key=abcd='],
    ['a key with a non-ASCII letter', '?host=CODE123', '#key=ab%C3%B1cd'],
  ])('%s', (_label, search, hash) => {
    expect(parseCohostLink(search, hash)).toBeNull()
  })

  it('a key in the query string instead of the fragment is not accepted', () => {
    expect(parseCohostLink('?host=CODE123&key=SECRET456', '')).toBeNull()
  })
})

describe('the co-host link and the venue’s hand-off are two links (T12.6)', () => {
  it('neither is read as the other', () => {
    expect(parseCohostLink('?live=CODE123', '#key=SECRET456')).toBeNull()
    expect(parseHandoff('?host=CODE123', '#key=SECRET456')).toBeNull()
    expect(parseHandoff('?live=CODE123', '#key=SECRET456')).toEqual({ code: 'CODE123', secret: 'SECRET456' })
  })
})
