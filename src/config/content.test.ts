// Placeholder rules (T1.9): values still to be provided are marked PLACEHOLDER in site.ts and never point
// at someone else's page, and the page never lists a venue that doesn't use Plotline.
import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import legalSource from './legal.ts?raw'
import source from './site.ts?raw'
import * as content from './site'
import { faqGroups, hero, messageLink, peso, pricing, site } from './site'

describe('site content', () => {
  it('has no sample or example values left', () => {
    for (const text of [source, html]) expect(text).not.toMatch(/example\.com|your-page|Sample /)
  })

  it('names only the demo venue in config, linked to the demo; real venues come from the live feed (T3.1, T11.7)', () => {
    expect(site.demoUrl).toBe('https://claudex-courts.plotline.fit')
    expect(content.venues.demo.title).toContain('Claudex Courts')
    // `venues` is the section's words, not a list; the feed's Leonard's and Three S have their pictures in venuePhotos.ts
    expect(Array.isArray(content.venues)).toBe(false)
    expect(source).not.toMatch(/Leonard|Three S\b|PRJ/)
  })

  it('has the words of "Players already book here", in place of the old Venues section\'s (T11.7)', () => {
    const { venues } = content
    expect(venues).toMatchObject({
      title: 'Players already book here',
      lead: 'Courts that take bookings on Plotline. Open one to book the way your players would.',
      book: 'Book a court',
      demo: {
        title: 'Book a slot at Claudex Courts, our demo venue',
        body: 'See what your players will see, from picking a court to the GCash QR.',
        open: 'Open the demo',
      },
      stack: {
        lead: 'Running open play?',
        link: 'PaddleLine rotates your courts and keeps the score.', // T11.10
        note: 'Free, no account needed.',
      },
    })
    expect(['Your courts', 'Sample Pickle Park'].map((name) => venues.next.title(name))).toEqual([
      'Your courts, next',
      'Sample Pickle Park, next',
    ])
    expect(venues.next.sample).toBe('Your courts')
    for (const key of ['venuesHead', 'venuesLive']) expect(content, key).not.toHaveProperty(key)
  })

  it('says of the "next" card which step the form is at, or that it was sent (T11.7)', () => {
    const { steps, sent } = content.venues.next
    expect(steps).toHaveLength(2)
    expect(steps[0]).toBe('Start step 1')
    expect(steps[1]).toMatch(/\bstep 2\b/i)
    expect(sent.trim()).not.toBe('')
    expect(sent).not.toMatch(/\bstep\b/i)
  })

  it('says how many venues "show all" brings, and what is loading (T11.7)', () => {
    const { showAll, loading } = content.venues
    for (const n of [7, 24]) expect(showAll(n)).toMatch(new RegExp(`(?<!\\d)${n}(?!\\d)`))
    expect(loading).toMatch(/venues/i)
  })

  it('doesn\'t say players already book here when only the demo shows (T11.7)', () => {
    const { titleDemo, leadDemo } = content.venues
    for (const words of [titleDemo, leadDemo]) {
      expect(words.trim()).not.toBe('')
      expect(words).not.toMatch(/already|courts that take bookings/i)
    }
    expect(leadDemo).toMatch(/\bdemo\b/i)
  })

  it('has the reviews\' words, the form\'s included (T11.7)', () => {
    const { reviews } = content
    expect(reviews.link).toEqual({ href: '/review', label: 'Write a review' })
    expect(reviews.roles).toEqual({ player: 'Player', owner: 'Venue owner' })
    expect([1, 4].map((n) => reviews.stars(n))).toEqual(['1 out of 5 stars', '4 out of 5 stars'])
    expect([1, 4].map((n) => reviews.form.star(n))).toEqual(['1 star', '4 stars'])
    for (const words of [reviews.title, reviews.sliderLabel, reviews.page.title, reviews.page.lead]) expect(words.trim()).not.toBe('')
    // the consent PLATFORM.md §4 asks for: to show the review, with the name given
    expect(reviews.form.consent).toMatch(/\bshow my review\b/i)
    expect(reviews.form.consent).toMatch(/\bname\b/i)
    expect(reviews.form.optional).toMatch(/optional/i)
    const words = Object.values(reviews.form).filter((w) => typeof w === 'string')
    expect(words).toHaveLength(11)
    for (const w of words) expect(w.trim()).not.toBe('')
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

  it('drops the tagline, which nothing shows any more; the slogan stays, in the footer (T11.9)', () => {
    expect(site).not.toHaveProperty('tagline')
    expect(site.slogan).toBe('Plot your day. Fill your hours.')
  })

  it('drops the hero stat tiles (T2.1)', () => {
    expect(hero).not.toHaveProperty('stats')
  })

  it('has the pricing section\'s words, and "Try your own rate" with its rates and lengths (T11.8)', () => {
    const { costs } = content
    expect(costs.venue.amount).toBe(peso(0))
    for (const what of [/\bsetup\b/i, /\bmonth\b/i]) expect(costs.venue.note).toMatch(what)
    expect(costs.booking.amount).toBe(peso(pricing.bookingFee))
    for (const what of [/\bper confirmed online booking\b/i, /\bplayer\b/i]) expect(costs.booking.note).toMatch(what)
    expect(costs.body).toMatch(/\ball we earn\b/i)
    expect(costs.body).toMatch(/\bcourt price stays yours\b/i)
    expect(costs.tryIt).toMatchObject({
      title: 'Try your own rate',
      rate: 'Your hourly rate',
      rates: [200, 300, 400, 600],
      hours: 'Hours booked',
      lengths: [1, 2, 3],
      start: { rate: 400, hours: 2 },
      playerPays: 'The player pays you',
      youKeep: 'You keep',
    })
    expect(costs.tryIt.lengths.map((n) => costs.tryIt.lengthLabel(n))).toEqual(['1 hour', '2 hours', '3 hours'])
    expect(costs.tryIt.note).toContain(peso(pricing.bookingFee))
    expect(costs.tryIt.note).toMatch(/\bmonthly invoice\b/i)
  })

  it('has four facts under the prices, the last with a link to the Terms (T11.8)', () => {
    const { facts } = content.costs
    expect(facts.map((f) => f.title)).toEqual(['Never billed', 'Paid straight to you', 'One invoice a month', 'Leave any time'])
    for (const f of facts) expect(f.body.trim(), f.title).not.toBe('')
    expect(facts.map((f) => f.link?.to)).toEqual([undefined, undefined, undefined, '/terms'])
    expect(facts[3].link?.label).toMatch(/\bTerms\b/)
  })

  it('claims nothing in the pricing that isn\'t offered (SPEC §3.1 "Pricing claims") (T11.8)', () => {
    // its values, wherever in site.ts they're written, and its own source for the words inside functions
    const from = source.indexOf('export const costs')
    expect(from).toBeGreaterThanOrEqual(0)
    const next = source.indexOf('\nexport ', from + 1)
    const words = `${JSON.stringify(content.costs)} ${source.slice(from, next < 0 ? undefined : next)}`
    expect(words).toContain('Try your own rate')
    expect(words).not.toMatch(/PayMongo|\btrial\b|sign(ing)?[ -]?up|weekly|per month|\/month|\bplan\b|credit card|walk-?in/i)
  })

  it('keeps nothing of the short version, the timeline, the percentage comparison and "At a glance" (T11.8)', () => {
    for (const key of ['shortVersion', 'moneyFlow', 'atAGlance']) expect(content, key).not.toHaveProperty(key)
    for (const key of ['label', 'title', 'lead', 'stats', 'example', 'compare']) expect(content.costs, key).not.toHaveProperty(key)
  })

  it('has the footer\'s words (T11.8)', () => {
    expect(content.footer).toEqual({
      label: 'Footer',
      faq: 'FAQ',
      terms: 'Terms',
      privacy: 'Privacy',
      facebook: 'Facebook',
      email: 'Email us',
    })
  })

  it('has the redesigned hero\'s words, none of the old hero\'s (T11.1), and no "On Plotline now" (T11.9)', () => {
    expect(hero).toMatchObject({
      title: 'Fill your hours.',
      lead: 'Your own booking page, so players stop asking and start booking. Free for your venue, and we set it up with you.',
      primaryCta: 'Get your venue online',
      playerLink: 'Here to play? Find a court',
    })
    for (const key of ['eyebrow', 'titleHighlight', 'promisesLabel', 'promises', 'secondaryCta', 'nowOn']) {
      expect(hero, key).not.toHaveProperty(key)
    }
    expect(JSON.stringify(content)).not.toMatch(/on plotline now/i)
  })

  it('has the redesigned nav\'s links and buttons (T11.1)', () => {
    expect(content.navLinks).toEqual([
      { href: '#start', label: 'How it works' },
      { href: '#players', label: 'For players' },
      { href: '#venues', label: 'Venues' },
      { href: '#pricing', label: 'Pricing' },
      { href: '/paddle-stack', label: 'PaddleLine' }, // T11.10: the new name, the same address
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

  it('has the drawn booking page\'s words, in place of the player\'s side and "Your venue, your way" (T11.4)', () => {
    const { bookingPreview } = content
    expect(bookingPreview).toMatchObject({
      lead: 'Your photos, your courts and every free hour on one page. Players open it from Messenger or Facebook, pick a time and pay you.',
      sample: { name: 'Your venue', city: 'Your city or town', rate: 400, hours: 2 },
      includesFee: 'includes ₱10 booking fee',
      demo: 'Book at our demo venue',
    })
    expect(['your venue', 'Sample Pickle Park'].map((name) => bookingPreview.title(name))).toEqual([
      'This is your venue on Plotline',
      'This is Sample Pickle Park on Plotline',
    ])
    expect(bookingPreview.facts.map((f) => f.title)).toEqual([
      'No app, no account needed',
      'The money goes to you',
      'Held, then released',
    ])
    expect(bookingPreview.gridLabel.trim()).not.toBe('')
    for (const key of ['playerSide', 'openPlay', 'highlights', 'highlightsHead', 'highlightsAlso', 'highlightsAlsoLabel']) {
      expect(content, key).not.toHaveProperty(key)
    }
    expect(source).not.toMatch(/\bScreenMock\b/)
  })

  it('writes the drawn page and pay screen in court-booking-system\'s own words (T11.4)', () => {
    // its Layout, BookPage, SlotGrid, stripWindow, SelectionBar, BookingSummary, PaymentAccountList and ProofForm
    const { page, pay } = content.bookingPreview
    expect(page).toMatchObject({
      book: 'Book',
      logIn: 'Log in',
      bookCourt: 'Book a court',
      booked: 'Booked',
      full: 'Full',
      continue: 'Continue',
    })
    expect(page.openNow).toMatch(/^Open now until \d{1,2} PM$/)
    expect([0, 1, 12].map((n) => (n ? page.slots(n) : page.full))).toEqual(['Full', '1 slot', '12 slots'])
    expect([1, 4].map((n) => page.court(n))).toEqual(['Pickleball 1', 'Pickleball 4'])
    expect(page.days).toHaveLength(8)
    expect(pay).toMatchObject({
      title: 'Your booking',
      held: 'Your courts are held',
      within: 'Pay within',
      due: 'Amount due',
      choose: 'Choose how you’ll pay',
      qrNote: 'Press and hold the QR to save it to Photos',
      submit: 'Submit proof of payment',
    })
    // the time left on the hold, as the app counts it: "59:07", "0:05"
    expect(pay.timer).toMatch(/^\d{1,2}:[0-5]\d$/)
  })

  it('claims in the three facts only what ships: guest booking, the venue\'s own accounts, a hold that ends (T11.4)', () => {
    const [app, money, held] = content.bookingPreview.facts.map((f) => f.body)
    expect(app).toMatch(/\bguest\b/i)
    expect(app).toMatch(/\bsign in\b/i)
    expect(app).toMatch(/\blink to their booking\b/i)
    for (const account of ['GCash', 'Maya', 'bank']) expect(money).toContain(account)
    expect(money).toMatch(/Plotline never holds/i)
    expect(held).toMatch(/\bback on sale\b/i)
  })

  it('claims nothing in the drawn booking page that hasn\'t shipped or isn\'t offered (SPEC §3.1) (T11.4)', () => {
    // read in site.ts itself, so the words inside its functions (the title, the text alternative) count too
    const from = source.indexOf('export const bookingPreview')
    expect(from).toBeGreaterThanOrEqual(0)
    const next = source.indexOf('\nexport ', from + 1)
    const words = source.slice(from, next < 0 ? undefined : next)
    expect(words).toContain('Submit proof of payment')
    // "Feature claims": not until court-booking-system ships them
    expect(words).not.toMatch(
      /waitlist|skill level|all levels|remind|\blogo|pay at the venue|pay when they arrive|walk-?in|join open play|staff account/i,
    )
    // "Pricing claims": never
    expect(words).not.toMatch(/PayMongo|\btrial\b|sign(ing)?[ -]?up|weekly|per month|monthly|subscription|credit card/i)
  })

  it('has the day board\'s words (T11.5)', () => {
    const { dayBoard } = content
    expect(dayBoard).toMatchObject({
      title: 'The same Tuesday, run two ways',
      lead: 'Same courts, same players. Switch between a day in the group chat and a day on Plotline.',
      sampleName: 'Your venue',
      views: { before: 'Before', with: 'With Plotline' },
      legend: [
        { status: 'paid', label: 'Paid' },
        { status: 'proof', label: 'Proof to review' },
        { status: 'open', label: 'Open play' },
        { status: 'closed', label: 'Closed' },
      ],
      // court-booking-system's own words for them (its NeedsAttention.tsx and slotsImage.ts)
      attention: 'Needs attention',
      proof: 'Proof to review',
      review: 'Review',
      openSlots: { picture: 'Open slots today', title: 'Post what’s still open' },
      chat: { title: 'Messages' },
    })
    expect([dayBoard.sampleName, 'Sample Pickle Park'].map((name) => dayBoard.heading(name))).toEqual([
      'Your venue, Tuesday',
      'Sample Pickle Park, Tuesday',
    ])
    const labels = [dayBoard.switchLabel, dayBoard.boardLabel, dayBoard.legendLabel]
    for (const label of labels) expect(label.trim()).not.toBe('')
    expect(new Set(labels).size, 'each of the three says what it is').toBe(3)
  })

  it('says the board is a sample, on both days (T11.5)', () => {
    const { before, with: withPlotline } = content.dayBoard.notes
    for (const note of [before, withPlotline]) expect(note).toMatch(/\bsample\b/i)
    expect(before).not.toBe(withPlotline)
  })

  it('has more messages unanswered than it shows, each with who sent it and when (T11.5)', () => {
    const { chat } = content.dayBoard
    const unanswered = /^(\d+) unanswered$/.exec(chat.unanswered)
    expect(Number(unanswered?.[1])).toBeGreaterThanOrEqual(chat.messages.length)
    for (const m of chat.messages) {
      expect(m.text.trim()).not.toBe('')
      expect(m.who.trim(), m.text).not.toBe('')
      expect(m.time, m.text).toMatch(/^(1[0-2]|[1-9]):[0-5]\d [AP]M$/)
    }
  })

  it('claims with the day board only what ships: the email while payments wait, and the open slots picture (T11.5)', () => {
    const { away, openSlots } = content.dayBoard
    // court-booking-system M56, live since 2026-12-22
    expect(away).toMatch(/\bwe email you when payments are waiting\b/i)
    // T31.1: a picture and a caption the owner posts; it posts nothing by itself
    expect(openSlots.body).toMatch(/\bpicture\b/i)
    expect(openSlots.body).toMatch(/\bcaption\b/i)
    expect(openSlots.body).not.toMatch(/\b(post(s|ed)?|share[sd]?) (it |them )?(for you|by itself|automatically)/i)
  })

  it('claims nothing on the day board that hasn\'t shipped or isn\'t offered (SPEC §3.1) (T11.5)', () => {
    // its values, wherever in site.ts they're written, and its own source for the words inside functions
    const from = source.indexOf('export const dayBoard')
    expect(from).toBeGreaterThanOrEqual(0)
    const next = source.indexOf('\nexport ', from + 1)
    const words = `${JSON.stringify(content.dayBoard)} ${source.slice(from, next < 0 ? undefined : next)}`
    expect(words).toContain('Never billed')
    expect(words).not.toMatch(
      /waitlist|skill level|all levels|\b(beginner|intermediate|advanced)\b|remind|\blogo|pay at the venue|pay when they arrive|walk-?in|join open play|staff account/i,
    )
    expect(words).not.toMatch(/PayMongo|\btrial\b|sign(ing)?[ -]?up|weekly|per month|monthly|subscription|credit card/i)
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
