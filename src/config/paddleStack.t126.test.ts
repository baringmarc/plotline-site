// T12.6 What the page says about co-hosts (TASKS.md Milestone 12, "Plan approved"; SPEC §6 rows 2026-12-30 and
// 2026-12-31). Do: the co-host part has "a line saying that anyone who has it can run the session and that it works until
// the session ends"; "a link that doesn't work, a session that has ended, and a board published by a page too old to host
// from each say so in their own words", and so does a session not published yet; the question "says so when that session is
// live itself"; "the guide and the FAQ no longer say one device runs the session". Key names from the approved plan.
import { describe, expect, it } from 'vitest'
import { paddleStack } from './paddleStack'

/** Read inside the tests, so a missing key fails the test that uses it, not the whole file. */
const cohost = () => paddleStack.cohost
const live = () => paddleStack.live

describe('the two parts of the Live link dialog (T12.6)', () => {
  it('have names of their own, and so have their links', () => {
    expect(live().playersTitle).toMatch(/players?/i)
    expect(live().cohost.title).toMatch(/co-host/i)
    expect(live().cohost.title).not.toBe(live().playersTitle)
    expect(live().cohost.linkLabel).toMatch(/co-host/i)
    expect(live().cohost.linkLabel).not.toBe(live().linkLabel)
  })

  it('the button is "Add a co-host", and the share sheet’s is "Send link"', () => {
    expect(live().cohost.add).toBe('Add a co-host')
    expect(live().sendLink).toBe('Send link')
    expect(live().sendFailed).toMatch(/\w/)
    expect(live().sendFailed).not.toBe(live().copyFailed)
  })

  it('the co-host part says who can run the session with the link, and until when', () => {
    expect(live().cohost.note).toMatch(/\banyone\b/i)
    expect(live().cohost.note).toMatch(/\buntil\b.*\bends?\b/i)
  })

  it('the header says the device is a co-host’s', () => {
    expect(paddleStack.session.cohost).toBe('You’re a co-host')
  })
})

describe('opening the link (T12.6)', () => {
  it('every way it can end has words of its own, and none is the venue hand-off’s', () => {
    const { opening, bad, ended, notStarted, cannotHost, failed } = cohost()
    const said = [opening, bad, ended, notStarted, cannotHost, failed]
    for (const text of said) expect(text).toMatch(/\w/)
    const { bad: venueBad, expired, failed: venueFailed } = paddleStack.handoff
    expect(new Set([...said, venueBad, expired, venueFailed]).size).toBe(9)
    // A plotline.fit session has no venue to ask.
    for (const text of said) expect(text).not.toMatch(/ask the venue/i)
  })

  it('the question says more when the session on the device is live itself', () => {
    const { ask, askNote, askLiveNote, replace, keep } = cohost()
    for (const text of [ask, askNote, askLiveNote, replace, keep]) expect(text).toMatch(/\w/)
    expect(askLiveNote).not.toBe(askNote)
    expect(askLiveNote).toMatch(/\blive\b/i)
    expect(replace).not.toBe(keep)
  })

  it('inside an app: Safari or Chrome needs the link pasted there', () => {
    const { label, note, close } = cohost().inApp
    expect(note).toMatch(/\bSafari\b/)
    expect(note).toMatch(/\bChrome\b/)
    expect(note).toMatch(/\bpast(e|ed|ing)\b/i)
    expect(label).toMatch(/\w/)
    expect(close).toMatch(/\w/)
  })
})

describe('the guide and the FAQ name co-hosts (T12.6)', () => {
  const { guide, faq } = paddleStack
  const answer = (q: string) => faq.items.find((i) => i.q === q)?.a ?? ''

  it('the guide’s section on going live says others can help run the session', () => {
    const section = guide.sections.find((s) => s.body.includes(paddleStack.live.goLive))
    expect(section, 'the guide section on going live').toBeDefined()
    expect(section!.body).toMatch(/co-hosts?/i)
  })

  it('"Is it free? Do players need an account?": not only the organizer uses it', () => {
    const a = answer('Is it free? Do players need an account?')
    expect(a).toMatch(/co-hosts?/i)
    expect(a).not.toMatch(/only the organizer uses it/i)
  })

  it('"Where is my session saved? Can I use more than one phone?": yes, with a co-host', () => {
    expect(answer('Where is my session saved? Can I use more than one phone?')).toMatch(/co-hosts?/i)
  })

  it('nothing under the tool says one device runs the session', () => {
    const all = [...guide.sections.map((s) => s.body), ...faq.items.map((i) => i.a)].join(' ')
    expect(all).not.toMatch(/one (device|phone) runs/i)
  })
})
