/// <reference types="node" />
// The admin tour's config (T4.1; one screenshot and one line per page since T11.6, without the label, the lead, the
// callouts and the Earnings shot). Plan names: adminTourHead { title, tabsLabel }, adminTour, AdminTourTab
// { id, label, title, body, shot, phone? }. Files live in public/admin-tour/ and are served from /admin-tour/.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import source from './site.ts?raw'
import * as content from './site'
import { adminDemo, adminTour, adminTourHead, navLinks } from './site'

const IDS = ['dashboard', 'bookings', 'schedule', 'open-play', 'courts', 'reports', 'settings']
const LABELS = ['Dashboard', 'Bookings', 'Schedule', 'Open Play', 'Courts', 'Reports', 'Settings']
const WITH_PHONE = ['dashboard', 'bookings']

const tab = (id: string) => adminTour.find((t) => t.id === id)!
const allShots = () => adminTour.flatMap((t) => [t.shot, ...(t.phone ? [t.phone] : [])])
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
const publicFile = (src: string) => resolve(process.cwd(), 'public', src.slice(1))

/** Every visitor-facing string of the tour (file paths left out). */
function copy(): string[] {
  const out: string[] = [adminTourHead.title, adminTourHead.tabsLabel]
  for (const t of adminTour) {
    out.push(t.label, t.title, t.body, t.shot.alt)
    if (t.phone) out.push(t.phone.alt)
  }
  return out
}

describe('admin tour config (T4.1, T11.6)', () => {
  it('replaces the old features copy: featuresHead, features, featuresAlsoLabel and featuresAlso are gone', () => {
    for (const name of ['featuresHead', 'features', 'featuresAlsoLabel', 'featuresAlso']) {
      expect(content, name).not.toHaveProperty(name)
    }
  })

  it('has exactly seven tabs in the app’s sidebar order, with these ids and labels', () => {
    expect(adminTour.map((t) => t.id)).toEqual(IDS)
    expect(adminTour.map((t) => t.label)).toEqual(LABELS)
  })

  it('is headed "Your admin, at the counter or on your phone", with a name for the tabs, and no label or lead (T11.6)', () => {
    expect(adminTourHead.title).toBe('Your admin, at the counter or on your phone')
    expect(adminTourHead.tabsLabel.trim()).not.toBe('')
    for (const key of ['label', 'lead']) expect(adminTourHead, key).not.toHaveProperty(key)
  })

  it('isn’t in the nav, which no longer links to #features (T11.1, was "For venue owners")', () => {
    for (const href of ['#features', '#tour']) expect(navLinks.map((l) => l.href)).not.toContain(href)
    expect(navLinks.map((l) => l.label)).not.toContain('For venue owners')
  })

  it('gives every tab one title and one line, in place of the callouts and the list of shots (T11.6)', () => {
    for (const t of adminTour) {
      expect(t.title.trim(), t.id).not.toBe('')
      expect(t.body.trim(), t.id).not.toBe('')
      expect(`${t.title}${t.body}`, t.id).not.toMatch(/\n/)
      expect(words(t.body), t.body).toBeLessThanOrEqual(25)
      for (const key of ['callouts', 'shots']) expect(t, `${t.id}: ${key}`).not.toHaveProperty(key)
    }
    expect(new Set(adminTour.map((t) => t.title)).size).toBe(7)
    expect(new Set(adminTour.map((t) => t.body)).size).toBe(7)
  })

  it('maps the shots: one desktop shot for each page, and a phone shot for Dashboard and Bookings only (T11.6)', () => {
    for (const id of IDS) {
      expect(tab(id).shot.src, id).toBe(`/admin-tour/${id}-desktop.png`)
      expect(tab(id).phone?.src, id).toBe(WITH_PHONE.includes(id) ? `/admin-tour/${id}-phone.png` : undefined)
    }
  })

  it('declares the real pixel size of each shot: 1280 x 800 desktop, 720 x 1520 phone', () => {
    for (const t of adminTour) {
      expect([t.shot.width, t.shot.height], t.shot.src).toEqual([1280, 800])
      if (t.phone) expect([t.phone.width, t.phone.height], t.phone.src).toEqual([720, 1520])
    }
  })

  it('gives every shot alt text of more than 10 characters, none repeated', () => {
    const alts = allShots().map((s) => s.alt)
    expect(alts).toHaveLength(9)
    for (const a of alts) expect(a.trim().length, a).toBeGreaterThan(10)
    expect(new Set(alts).size).toBe(alts.length)
  })

  it('points every src at a root-relative file that exists in public/admin-tour/', () => {
    for (const s of allShots()) {
      expect(s.src).toMatch(/^\/admin-tour\/[a-z0-9-]+\.png$/)
      expect(() => readFileSync(publicFile(s.src)), s.src).not.toThrow()
    }
  })

  it('declares the width and height that are in each PNG header (bytes 16-24, big-endian)', () => {
    for (const s of allShots()) {
      const file = readFileSync(publicFile(s.src))
      expect(file.subarray(1, 4).toString('latin1'), s.src).toBe('PNG')
      expect([file.readUInt32BE(16), file.readUInt32BE(20)], s.src).toEqual([s.width, s.height])
    }
  })

  it('shows the Earnings shot on no page, and public/admin-tour/ holds what the page uses plus that one file (T11.6)', () => {
    // court-booking-system keeps it there: the two repos' ten pictures stay byte-identical (its PLATFORM.md §6), and its
    // `npm run tour:shots` copies it back. Any other file the page doesn't use is one to remove.
    const keptByPlatform = '/admin-tour/earnings-desktop.png'
    expect(allShots().map((s) => s.src)).not.toContain(keptByPlatform)
    expect(source).not.toContain('earnings-desktop')
    const used = [
      ...allShots().map((s) => s.src),
      adminDemo.poster,
      adminDemo.captions.src,
      ...adminDemo.sources.map((s) => s.src),
    ]
    const files = readdirSync(publicFile('/admin-tour')).filter((file) => !file.startsWith('.'))
    expect(files.map((file) => `/admin-tour/${file}`).sort()).toEqual([...used, keptByPlatform].sort())
  })
})

describe('each page’s line says what the page does (T4.1; the mock’s facts since T11.6)', () => {
  const text = (id: string) => `${tab(id).title} ${tab(id).body}`

  it('Dashboard: today, the payment proofs to review, the courts, and who plays', () => {
    expect(text('dashboard')).toMatch(/\btoday\b/i)
    expect(text('dashboard')).toMatch(/\bproofs?\b/i)
    expect(text('dashboard')).toMatch(/\bcourts?\b/i)
    expect(text('dashboard')).toMatch(/\bplay(s|ing)?\b/i)
  })

  it('Bookings: payment proofs (approve, or reject with a reason) and moving a booking', () => {
    expect(text('bookings')).toMatch(/payment proofs?/i)
    expect(text('bookings')).toMatch(/approve/i)
    expect(text('bookings')).toMatch(/reject/i)
    expect(text('bookings')).toMatch(/reason/i)
    expect(text('bookings')).toMatch(/move a (confirmed )?booking/i)
  })

  it('Schedule: opening hours, closing a court and peak rates', () => {
    expect(text('schedule')).toMatch(/\bhours\b/i)
    expect(text('schedule')).toMatch(/\bblock|blackout/i)
    expect(text('schedule')).toMatch(/\bpeak\b.*\brates?\b/i)
  })

  it('Open Play: nobody can book over a session, and it’s never billed', () => {
    expect(text('open-play')).toMatch(/book over/i)
    expect(text('open-play')).toMatch(/never billed/i)
  })

  it('Courts: by sport, each with its photos and its own rate', () => {
    expect(text('courts')).toMatch(/\bsport\b/i)
    expect(text('courts')).toMatch(/\bphotos\b/i)
    expect(text('courts')).toMatch(/\brate\b/i)
  })

  it('Reports: the venue’s earnings and Plotline’s fees', () => {
    expect(text('reports')).toMatch(/\bearnings\b/i)
    expect(text('reports')).toMatch(/\bfees\b/i)
  })

  it('Settings: "up to 10 payment accounts", as many as the app takes (T11.6, gone from the page with T11.4)', () => {
    expect(text('settings')).toMatch(/\bup to 10 payment accounts\b/i)
  })
})

describe('admin tour claims only what ships (T4.1; SPEC §3.1 "Feature claims")', () => {
  const BANNED =
    /walk-?ins?|staff|promo(tion)?s?\b|colou?r presets?|presets?\b|themes?\b|reminders?|waitlist|wait list|free trial|trial|sign[ -]?up|booking alerts?|skill level|all levels|\blogo|pay at the venue|PayMongo|weekly|per month|subscription/i

  it('has none of the unshipped claims in any tour copy, alt text included', () => {
    for (const s of copy()) expect(s).not.toMatch(BANNED)
  })

  it('types no peso amount into the tour copy', () => {
    for (const s of copy()) expect(s).not.toMatch(/₱\s?\d/)
    expect(source).not.toMatch(/₱\s?\d/)
  })
})
