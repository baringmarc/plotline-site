import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { costs, peso, pricing, provider, site } from '../config/site'
import { PrivacyPage, TermsPage } from './SimplePages'

function text(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>).container.textContent ?? ''
}

describe('TermsPage', () => {
  it('states the offer as in SAAS-PLAN §1, with the fee from config', () => {
    const t = text(<TermsPage />)
    expect(t).toContain(`A booking fee of ${peso(pricing.bookingFee)} per confirmed online booking`)
    expect(t).toContain('The player pays it')
    expect(t).toContain(`No setup fee, no subscription and no monthly fee: ${peso(0)}`)
    expect(t).toContain('Plotline never holds your money')
    expect(t).toContain('within 7 days')
    expect(t).toContain('bookings already made are still honored')
    for (const n of pricing.notBilled.slice(1)) expect(t).toContain(n.toLowerCase())
    expect(t).not.toMatch(/trial|walk-in|subscription plan|\/month/i)
  })

  it('shows no draft notice and leaves no "[to be decided]" text (T1.11b)', () => {
    render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    )
    expect(screen.queryByText(/^Draft\./)).not.toBeInTheDocument()
    const t = document.body.textContent ?? ''
    expect(t).not.toMatch(/to be decided|to be added|to be named/i)
    expect(t).not.toMatch(/\[[^\]]*\]/)
  })

  it('names Plotline as the provider and follows Philippine law (SPEC §6, 2026-10-29)', () => {
    render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    )
    const t = document.body.textContent ?? ''
    expect(screen.getByText(/^These terms cover/).textContent).toMatch(/\bPlotline\b(?! is run by \[)/)
    expect(t).not.toMatch(/Provider name/i)
    expect(t).toContain('These terms follow the laws of the Philippines.')
  })

  it('no longer mentions PayMongo, and says a booking is confirmed when the venue approves the proof (T27.9)', () => {
    render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    )
    const t = document.body.textContent ?? ''
    expect(t).not.toMatch(/PayMongo/i)
    expect(screen.queryByRole('heading', { name: 'Your PayMongo account' })).toBeNull()
    expect(t).toContain('A booking counts as confirmed when you approve the player’s payment proof.')
  })

  it('says a suspension is lifted once the overdue invoice is paid, usually within one business day', () => {
    render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    )
    const t = screen.getByRole('heading', { name: 'Late payment' }).closest('section')!.textContent ?? ''
    expect(t).toMatch(/overdue invoice is paid/i)
    expect(t).toMatch(/within one business day/i)
  })

  it('gives 1 week’s notice before a fee change', () => {
    render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    )
    const t = screen.getByRole('heading', { name: 'Changes to the fee' }).closest('section')!.textContent ?? ''
    expect(t).toMatch(/at least (1|one) week/i)
    expect(t).toContain('A change applies only to bookings made after it takes effect.')
  })

  it('states the exit terms: any time by email, no notice period, a final invoice in 7 days, 30 days of access, then deletion', () => {
    render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    )
    const t = screen.getByRole('heading', { name: 'Leaving Plotline' }).closest('section')!.textContent ?? ''
    expect(t).toMatch(/any time/i)
    expect(t).toMatch(/email/i)
    expect(t).toMatch(/no notice period/i)
    expect(t).toMatch(/final invoice/i)
    expect(t).toMatch(/within 7 days/)
    expect(t).toMatch(/30 days/)
    expect(t).toMatch(/CSV/)
    expect(t).toMatch(/deleted/i)
    expect(t).toMatch(/invoices/i)
  })

  it('names the provider from config', () => {
    render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    )
    expect(provider).toMatch(/^Plotline\b/)
    expect(screen.getByText(/^These terms cover/).textContent).toContain(provider)
  })
})

// In place of the "At a glance" sheet, whose facts these are now.
describe('the four facts under the homepage’s pricing agree with the Terms (T11.8)', () => {
  /** The words of the Terms' section with that title. */
  function inTerms(title: string): string {
    render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>,
    )
    return screen.getByRole('heading', { name: title }).closest('section')!.textContent ?? ''
  }
  /** A fact's title and words, by its place. */
  const fact = (i: number) => `${costs.facts[i].title}. ${costs.facts[i].body}`

  it('never billed: open play, blocked times and bookings the venue cancels, whose fee the player gets back', () => {
    const t = inTerms('What it costs')
    const kinds = [/open play/i, /\bblocked\b/i, /\bbookings you cancel\b/i]
    // the Terms list `pricing.notBilled`: a kind added there needs its words in the fact too
    expect(pricing.notBilled).toHaveLength(kinds.length)
    kinds.forEach((kind, i) => {
      expect(pricing.notBilled[i]).toMatch(kind)
      expect(t).toMatch(kind)
      expect(fact(0)).toMatch(kind)
    })
    for (const words of [t, fact(0)]) {
      expect(words).toMatch(/never billed/i)
      expect(words).toMatch(/player gets the fee back/i)
    }
  })

  it('paid straight to the venue: GCash, Maya or bank, with a proof it approves', () => {
    const t = inTerms('Payments')
    expect(t).toMatch(/players pay you directly/i)
    expect(fact(1)).toMatch(/\bto you\b/i)
    for (const words of [t, fact(1)]) {
      for (const how of [/GCash/, /Maya/, /\bbank\b/i, /\bproof\b/i, /\byou approve\b/i]) expect(words).toMatch(how)
    }
  })

  it('one invoice a month, with every booking listed', () => {
    const t = inTerms('Invoices')
    for (const words of [t, fact(2)]) {
      for (const what of [/\bone invoice\b/i, /\bmonth\b/i, /\bevery booking listed\b/i]) expect(words).toMatch(what)
    }
  })

  it('leave any time: the admin pages and the CSV export stay open for as many days as the Terms say', () => {
    const t = inTerms('Leaving Plotline')
    const days = /stay open for (\d+) days after you leave/.exec(t)?.[1]
    expect(days).toBe('30')
    expect([...fact(3).matchAll(/(\d+) days/g)].map((m) => m[1])).toEqual([days])
    for (const words of [t, fact(3)]) {
      for (const what of [/\bany time\b/i, /\badmin\b/i, /\bCSV export\b/, /\bstay open\b/i]) expect(words).toMatch(what)
    }
  })
})

describe('PrivacyPage', () => {
  it('names every field the forms send and the Data Privacy Act', () => {
    const t = text(<PrivacyPage />)
    for (const field of [
      'first and last name',
      'email',
      'mobile number',
      'venue name',
      'city or town',
      'number of courts',
      'Facebook page',
      'your review',
      'star rating',
    ])
      expect(t).toContain(field)
    expect(t).toContain('Data Privacy Act of 2012')
    expect(t).toContain('Cloudflare Turnstile')
    expect(t).toContain('National Privacy Commission')
    expect(t).toContain(site.supportEmail)
  })

  it('no longer says the contact form keeps "your message", which it doesn’t ask for (user, 2026-12-24; T11.9)', () => {
    const t = text(<PrivacyPage />)
    expect(t).toContain('number of courts and, if you add it, your Facebook page.')
    expect(t).not.toMatch(/\byour messages?\b/i)
  })

  it('says approved reviews are public, and promises no first-name-only display', () => {
    const t = text(<PrivacyPage />)
    expect(t).toContain('once we approve a review, it is public')
    expect(t).not.toMatch(/first name/i)
    expect(t).not.toMatch(/only the Plotline team\. It is stored/)
  })

  it('states the 1-year lead retention and names no undecided period (T1.11a)', () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    )
    const t = document.body.textContent ?? ''
    expect(screen.getByRole('heading', { name: 'How long we keep it' })).toBeInTheDocument()
    expect(t).toMatch(/1 year after our last contact/)
    expect(t).not.toMatch(/to be decided|to be added/i)
    expect(t).toMatch(/email service, Resend/)
    expect(t).not.toMatch(/\[[^\]]*\]/)
  })

  it('names Plotline as the controller, and says emails to us are kept in our Gmail inbox (Google)', () => {
    const t = text(<PrivacyPage />)
    expect(t).toMatch(/personal information controller is Plotline\b/)
    expect(t).toMatch(/Gmail/)
    expect(t).toMatch(/Google/)
  })
})
