# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: venue owners and managers** of pickleball and other court-sports venues in the Philippines (badminton, basketball, tennis too). They currently take bookings by hand over Messenger and group chats ("available pa po?") and decide whether to let Plotline set up an online booking page for their venue. The homepage sells to them first (confirmed 2026-12-11).
- **Secondary: players** who want to see how booking works or find a venue, and **open-play organizers** who use Paddle Stack. They are routed to their own paths (Paddle Stack page, live venues, demo) without diluting the owner pitch.

## Product Purpose

The marketing site for Plotline, a court booking platform. Owners learn what they get, see the product working (demo venue, admin screenshots, video), read the terms in plain words, and send the contact form. Plotline then sets the venue up with them. Success is a qualified owner lead through the contact form or Messenger.

## Positioning

- Free for venues: no subscription, no setup fee, nothing per hour or per court. Plotline earns only a booking fee per confirmed online booking, paid by the player (amount in `src/config/pricing.ts`, from court-booking-system `docs/facts.json`; not final).
- Players pay the venue directly into its own GCash, Maya or bank (QR or transfer, with a proof the venue approves). Plotline never holds venue money; one monthly invoice for the fees.
- Assisted setup: Plotline builds the booking page with the owner and trains their staff. No self-serve sign-up and no free trial.
- Paddle Stack: a free open-play queue for organizers (formats, levels, TV board, live link), no sign-up.

## Operating Context

Owners run venues from the counter computer or their phone; players arrive from Facebook pages and Messenger links on phones, with no app to install. Each venue gets `<slug>.plotline.fit`. Demo venue: Claudex Courts (`claudex-courts.plotline.fit`).

## Capabilities and Constraints

- Feature and pricing claims follow SPEC §3.1 exactly: only what court-booking-system ships. Never claim a free trial, self-serve sign-up, reminders, paying at the venue, open-play sign-ups or waitlists, or walk-ins.
- All visitor copy lives in `src/config/site.ts`; backend contract lives in court-booking-system `docs/PLATFORM.md`.

## Brand Commitments

Brand follows court-booking-system `docs/BRAND.md` and is binding for this redesign round (confirmed 2026-12-11: keep the brand, rethink layout): lowercase "plotline" wordmark and logo tile, Fraunces (headlines) and DM Sans (body), palette warm brown `#3B2F2A`, soft brown `#5A4A42`, cream `#F5EFE6`, dusty rose `#E8C4B8`, sage `#B7C4A8`, sand `#E6D9C6`, terracotta `#7A3F2C`. Tagline "Plot your day. Fill your hours." Light and dark themes by system preference. `/paddle-stack` may use Bricolage Grotesque for names, scores and headings (SPEC §6).

## Evidence on Hand

- Real admin screenshots and a 70-second silent demo video of the demo venue (`public/admin-tour/`).
- A live demo venue anyone can book on.
- Three real venues live in the `public_venues` feed (checked 2026-12-24): Leonard's Pickleball, Cebu; PRJ Pickle Court Sports Center, Consolacion; Three S Paddle Court, Lapu-Lapu City. The photos and logos of the first two may be shown (user, 2026-12-11), and Three S's logo (user, 2026-12-24).
- The homepage's main court picture is AI-made (user, 2026-12-24): never present it as a real venue.
- No reviews or testimonials yet; no usage numbers. Never invent testimonials, venue counts, logos, booking totals or benchmarks.

## Product Principles

1. Show the product working before asking for trust: the demo and real screens are the strongest proof Plotline has.
2. Say the money terms once, plainly, and make them impossible to misread.
3. Owners first; players and organizers get a clear door, not a competing pitch.
4. Every claim is one court-booking-system ships today.
