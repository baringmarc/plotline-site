// Placeholder rules (T1.9): values still to be provided are marked PLACEHOLDER in site.ts and never point
// at someone else's page, and the page never lists a venue that doesn't use Plotline.
import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import legalSource from './legal.ts?raw'
import source from './site.ts?raw'
import * as content from './site'
import { demoVenue, faqGroups, hero, messageLink, shortVersion, site } from './site'

describe('site content', () => {
  it('has no sample or example values left', () => {
    for (const text of [source, html]) expect(text).not.toMatch(/example\.com|your-page|Sample /)
  })

  it('keeps only the demo venue in config, linked to the demo; real venues come from the live feed (T3.1)', () => {
    expect(demoVenue).toEqual(expect.objectContaining({ name: 'Claudex Courts', url: site.demoUrl }))
    expect(content).not.toHaveProperty('venues')
  })

  it('sends "Message us" to email until the Messenger link is set', () => {
    expect(messageLink).toBe(site.messengerUrl || `mailto:${site.supportEmail}`)
  })

  it('has the real support email, Messenger and Facebook links (SPEC §6, 2026-10-29)', () => {
    expect(site.supportEmail).toBe('plotline.admin1@gmail.com')
    expect(site.messengerUrl).toBe('https://m.me/61595759948011')
    expect(site.facebookUrl).toBe('https://www.facebook.com/profile.php?id=61595759948011')
    expect(messageLink).toBe('https://m.me/61595759948011')
  })

  it('keeps the book-a-call link empty (the user\'s call)', () => {
    expect(site.bookCallUrl).toBe('')
  })

  it('leaves a PLACEHOLDER marker only on bookCallUrl (the venue list is live since T3.1)', () => {
    /** The first code line after each `PLACEHOLDER:` marker: the value it marks. */
    const marked = (text: string) => {
      const lines = text.split('\n')
      return lines.flatMap((line, i) => {
        if (!line.includes('PLACEHOLDER:')) return []
        const rest = lines.slice(i + 1)
        const code = line.trim().startsWith('//') || line.includes('*/') ? rest[0] : rest[rest.findIndex((l) => l.includes('*/')) + 1]
        return [code.trim()]
      })
    }
    const inSite = marked(source)
    expect(inSite).toHaveLength(1)
    expect(inSite.some((l) => l.startsWith('bookCallUrl:'))).toBe(true)
    expect(inSite.some((l) => /export const (venues|demoVenue)/.test(l))).toBe(false)

    const inLegal = marked(legalSource)
    expect(inLegal).toHaveLength(0)
  })

  it('gives link previews an absolute share image', () => {
    expect(html).toMatch(/property="og:image" content="https:\/\/[^"]+\/og\.jpg"/)
  })

  it('drops the hero stat tiles and the short version\'s cost card (T2.1)', () => {
    expect(hero).not.toHaveProperty('stats')
    expect(shortVersion).not.toHaveProperty('cost')
    expect(shortVersion.get.points).toHaveLength(8)
  })

  it('has the redesigned hero\'s words, and none of the old hero\'s (T11.1)', () => {
    expect(hero).toMatchObject({
      title: 'Fill your hours.',
      lead: 'Your own booking page, so players stop asking and start booking. Free for your venue, and we set it up with you.',
      primaryCta: 'Get your venue online',
      playerLink: 'Here to play? Find a court',
      nowOn: 'On Plotline now:',
    })
    for (const key of ['eyebrow', 'titleHighlight', 'promisesLabel', 'promises', 'secondaryCta']) {
      expect(hero, key).not.toHaveProperty(key)
    }
  })

  it('has the redesigned nav\'s links and buttons (T11.1)', () => {
    expect(content.navLinks).toEqual([
      { href: '#start', label: 'How it works' },
      { href: '#players', label: 'For players' },
      { href: '#venues', label: 'Venues' },
      { href: '#pricing', label: 'Pricing' },
      { href: '/paddle-stack', label: 'Paddle Stack' },
    ])
    expect(content.nav).toEqual({ cta: 'Get your venue online', demo: 'Try the demo', messenger: 'Message us' })
  })

  it('has the two-step form\'s words, and none of the old Contact section\'s (T11.2)', () => {
    const { contact } = content
    expect(contact).toMatchObject({
      stepOneTitle: 'Put your name on it',
      stepTwoTitle: 'Where do we reach you?',
      continue: 'Continue',
      back: 'Back',
      or: 'or',
      messageInstead: 'message us',
      note: 'Nothing to pay and no account. This page fills in as you type.',
      submit: 'Send',
      thanksTitle: 'Thanks, we’ll be in touch',
    })
    expect([contact.stepNote(1), contact.stepNote(2)]).toEqual(['Step 1 of 2', 'Step 2 of 2'])
    expect(contact.fields).toEqual({
      venueName: 'Your venue’s name',
      venueNamePlaceholder: 'Type it here',
      location: 'City or town',
      locationPlaceholder: 'e.g. Mandaue',
      courts: 'Courts',
      courtsPlaceholder: 'e.g. 4',
      firstName: 'First name',
      lastName: 'Last name',
      phone: 'Mobile number',
      phonePlaceholder: '0917 123 4567',
      email: 'Email',
      facebook: 'Facebook page',
      facebookPlaceholder: 'facebook.com/yourvenue',
      optional: '(optional)',
    })
    for (const key of ['label', 'title', 'lead']) expect(contact, key).not.toHaveProperty(key)
  })

  it('has the closing band\'s words, with and without a venue\'s name, in place of the final band\'s (T11.2)', () => {
    const { titleNamed, ...words } = content.closing
    expect(words).toEqual({
      title: 'Ready to stop answering “available pa po?”',
      body: 'Free for your venue. Tell us about your courts and we’ll set you up.',
      bodyNamed: 'Step 1 is already started. Finish it here and we’ll get in touch to build the real page.',
      message: 'Message us on Messenger',
    })
    expect(titleNamed('Sample Pickle Park')).toBe('Put Sample Pickle Park online')
    expect(content).not.toHaveProperty('finalBand')
  })

  it('has the four steps\' words, in place of "Live in four steps" (T11.3)', () => {
    const { howItWorks } = content
    expect(howItWorks).toMatchObject({
      title: 'From “available pa po?” to booked online, in four steps',
      lead: 'You give us three answers. We do the rest of the setup with you, then stay a message away.',
      checks: ['Courts, sports and rates', 'Your GCash, Maya or bank QR', 'Photos, house rules, Maps pin'],
      kitchen: ['Set up with you', 'Then you’re live'],
      sample: {
        nameLabel: 'Venue name',
        name: 'Your venue',
        city: 'City or town',
        courts: 'number of courts',
        booked: 'Booked',
      },
      linkNote: 'Opens in any phone browser. No app.',
    })
    expect(howItWorks.steps.map((s) => s.title)).toEqual([
      'You tell us about your courts',
      'We build your page',
      'You check it',
      'We launch together',
    ])
    expect([1, 3, 50].map((n) => howItWorks.courts(n))).toEqual(['1 court', '3 courts', '50 courts'])
    for (const key of ['steps', 'stepsHead']) expect(content, key).not.toHaveProperty(key)
  })

  it('has the domain venues get their address on (T11.3)', () => {
    expect(site.domain).toBe('plotline.fit')
  })

  it('replaces the flat FAQ list with three groups of 5, 3 and 5 questions (T27.9) (T2.1, grown 2026-11-02)', () => {
    expect(content).not.toHaveProperty('faqs')
    expect(faqGroups.map((g) => g.id)).toEqual(['players', 'money', 'setup'])
    expect(faqGroups.map((g) => g.items.length)).toEqual([5, 3, 5])
  })

  it('types no peso amount into the copy: every amount is built from pricing (T2.1)', () => {
    // amounts come from `peso(...)` / `${fee}`; a literal "₱" followed by a digit in site.ts would bypass pricing
    expect(source).not.toMatch(/₱\s?\d/)
  })
})
