# Plotline site

The marketing site for **Plotline**, a court booking platform for venues in the Philippines (target: `https://plotline.fit`). Venue owners read about the product, try the live demo, read reviews, and send a contact form; we then set their venue up with them. Built with Vite, React 19, TypeScript and Supabase.

All copy, prices and brand details live in [`src/config/site.ts`](src/config/site.ts) and aren't final.

## How it fits into Plotline

Plotline is two repositories:

| Repo | Role | Where |
| --- | --- | --- |
| **plotline-site** (this one) | Marketing frontend | `plotline.fit` |
| [court-booking-system](https://github.com/baringmarc/court-booking-system) | The product every venue runs on, **plus the platform**: the database, all Edge Functions, the SaaS plan and the brand guide | `<venue>.plotline.fit`, `app.plotline.fit` |

Both use the same Supabase project (staging or production), but **only court-booking-system changes its schema or deploys functions**. This site uses the publishable key, calls the `site-contact` and `site-review` functions, and reads approved reviews. The full contract (fields, replies, env vars) is in court-booking-system's [`docs/PLATFORM.md`](https://github.com/baringmarc/court-booking-system/blob/master/docs/PLATFORM.md).

The live demo it links to is the product's demo venue: `https://claudex-courts.plotline.fit`.

## Page structure

`src/routes/LandingPage.tsx`, top to bottom:

| Section | Component | Notes |
| --- | --- | --- |
| Header | `Nav`, `HomeBar` (`src/components/`) | Over the photo on `/`, sticky elsewhere; the phone's bottom bar |
| Hero | `Hero` (`features/landing/Hero.tsx`) | The form in a card (`#contact`), court picture (`public/home/hero.webp`, `hero-phone.webp`; AI-made, not a real venue: swap the two files to change it), CTA, find a court |
| Four steps on a court | `HowItWorks` | How a venue gets online, drawn on a court that fills in with the name typed in the form |
| This is your venue | `BookingPreview` | The booking page and the payment screen, drawn in the name, city and number of courts typed in the form (`previewData.ts`), three facts, the demo venue |
| The same Tuesday | `DayBoard` | One sample day by court, before and with Plotline (`sampleDay.ts` works out the proofs and the open slots; the day itself is in `site.ts`) |
| Your admin | `AdminTour` (`features/landing/AdminTour.tsx`) | Seven tabs of real screenshots (`public/admin-tour/`, made in court-booking-system), one line of shipped features each; a button puts the silent demo video (self-hosted) in their place |
| Venues | `VenuesSection` (`features/venues/`) | Reads `public_venues`; a large card for a venue with a photo in `config/venuePhotos.ts`, six venues then "Show all", the demo venue, the visitor's own place; a line to PaddleLine |
| Reviews | `Reviews`, `ReviewForm` (`features/reviews`) | Approved reviews under the venues, only when there is one; the form is on `/review` (`routes/ReviewPage.tsx`) |
| What it costs | `Pricing` (`features/landing/Pricing.tsx`) | ₱0 and the fee, "Try your own rate" (`rateExample.ts`), four facts |
| FAQ | `Faq` (`features/landing/Faq.tsx`) | Three tabs (Players, Money, Your setup) with `<details>` answers, objection-led; all Q&As stay in the DOM |
| Form | `VenueForm` (`features/contact`), `VenueDraftProvider`, `draft.ts` (`features/landing`) | Two steps → `site-contact`, with Turnstile (`components/Turnstile.tsx`); in the hero and in the closing band, sharing one draft |
| Closing band + footer | `ClosingBand` (`features/landing/ClosingBand.tsx`), `components/Footer.tsx` | The form again, in the venue's name once it's typed |

All pricing reads `src/config/pricing.ts`, and every claim must match SPEC §3.1 ("Pricing claims", "Feature claims").

Styles (`src/styles/`): `global.css` for every page (palette, header, buttons, forms, the text pages), `home.css` for the homepage and the footer (classes `hp-`), and `stack.css` for PaddleLine, loaded only by its own two pages.

Other routes: `/review` (the review form, linked from the footer), `/terms` and `/privacy`, and `/paddle-stack` (PaddleLine, called Paddle Stack until T11.10; the address and the code keep that name; the free open-play queue for organizers: singles or doubles, locked pairs, levels, six formats, points or winner-only scoring, undo, courts added or removed during play, replacing a player on court, fixed matches, a TV board, Win % in the standings, a recap when the session ends, with each player's own stats, and share cards made in a card studio (four fonts, four layouts, see-through if you like) that open full screen to check, press and hold, save or share; `features/stack/`, lazy-loaded, copy in `src/config/paddleStack.ts`; rules in SPEC §4), linked from the top bar and the footer. **Live stacks** (Milestone 6, `features/stack/live/`, backend in court-booking-system, PLATFORM.md §4 "Live stacks"): the organizer taps Go live (Turnstile) and gets a link and QR, and a second link for co-hosts, `/paddle-stack?host=<code>#key=<secret>`, who run the session with them from their own phones (T12.6); players follow the board, view-only, at `/paddle-stack/live/<code>` (lazy-loaded, noindex), pick their name to see where they stand, get the recap when it ends and can make their own share card; the TV board shows the join QR while live; a venue's open-play session hands a stack off with `/paddle-stack?live=<code>#key=<secret>`. The Privacy notice covers it. The Worker gives `/paddle-stack` and `/review` their own title and share tags (`src/config/pageMeta.ts`, `withPageMeta` in `src/worker.ts`). `public/sitemap.xml` lists the five pages.

## How the forms work

1. **Contact form** (two steps, shown twice, one draft): validated in the browser with `src/lib/siteForms.ts` (an exact copy of the platform's rules), protected by Cloudflare Turnstile and a honeypot, then posted to `site-contact`. That stores a **lead**; no account is created and there's no trial. We follow up and set the venue up together.
2. **Review form:** posted to `site-review`, stored unapproved, and shown once we approve it.

## Local development

```bash
npm install
cp .env.example .env    # VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_TURNSTILE_SITE_KEY
npm run dev             # http://localhost:5173
```

- Point `.env` at the staging project, or at court-booking-system's local stack (`npx supabase start` in that repo; its API is on port 54321). This repo has no database or functions of its own.
- Regenerate the types after a schema change in court-booking-system: `SUPABASE_PROJECT_REF=<staging-ref> npm run db:types` (needs `npx supabase login`).

## Checks

```bash
npm run verify    # typecheck + lint + unit tests + build + drift check
npm run test:e2e  # browser tests: Chromium, WebKit and Firefox at every device size (see below)
npm run test:live # live stack smoke against court-booking-system's local stack (see below)
```

**Browser tests** (`e2e/`, Playwright). One-time setup: `npx playwright install chromium webkit firefox` (a few hundred MB). `npm run test:e2e` builds the site, serves it with `vite preview` on port 4173 (a server already on that port is reused, so if it holds an older build, pick another with `E2E_PORT=4273`; not 4190, which Firefox blocks) and runs every spec in 18 projects, one per engine × viewport (`e2e/matrix.ts`: phone 390×844, Android 360×740, iPad portrait and landscape, laptop 1366×768, PC 1920×1080), in both themes; the TV board runs only in the `*-pc` projects. Each check fails on sideways scroll, overlapping cards or a console error, and saves a full-page screenshot under `test-results/` (git-ignored). Requests off localhost and Google Fonts get an empty reply, so the tests never reach production. Run one project with `npx playwright test --project=webkit-phone`. It isn't part of `npm run verify` or the commit gate (slow, and the browsers are a big download); tasks that change the screen list it in their Acceptance. WebKit isn't real Safari: the share sheet, photo picker, full screen and wake lock still need a real iPhone or iPad.

**Live stack smoke** (`e2e/live/`, `npm run test:live`). Start court-booking-system's local stack (`npx supabase start` there), then run `LIVE_SUPABASE_PUBLISHABLE_KEY=<publishable key from npx supabase status> npm run test:live`. It goes live, publishes and reads back through the Edge Function and RPCs, and a Chromium spec (`e2e/live/organizer.spec.ts`) clicks Go live on the board in a build made with `.env.live` (the local stack's URL and publishable key; Turnstile's test key). `LIVE_SUPABASE_URL` overrides the default `http://127.0.0.1:54321`. The device matrix doesn't run it. The player spec (`e2e/live/player.spec.ts`) follows a stack from a second, phone-sized context, live and with the WebSocket refused. The hosts spec (`e2e/live/hosts.spec.ts`) runs one session from two phone-sized contexts, the second opened with the co-host link: scores at the same moment, the same game scored on both, one of them offline for a while, a made-up key, and a third phone added by the co-host. The hand-off spec (`e2e/live/handoff.spec.ts`) also needs a local venue admin and an open-play session: `LIVE_HANDOFF_EMAIL`, `LIVE_HANDOFF_PASSWORD` and `LIVE_HANDOFF_SESSION_ID`. Make them with court-booking-system's own e2e helpers against the local stack (the open-play stack spec shows how); nothing is committed here. To try it on a phone on the same Wi-Fi: `npx vite --mode live --host` with the local stack running, then open `http://<this Mac's IP>:5173/paddle-stack`. For a phone to follow a live stack, set `VITE_SUPABASE_URL=http://<this Mac's IP>:54321` too and open the organizer page on the Mac's IP, not `localhost`: the share link and the TV's QR use the page's own address.

## Deploying

Cloudflare Workers with static assets, on `plotline.fit` and `www.plotline.fit` (`wrangler.jsonc`). `src/worker.ts` sends `www` to the apex and answers byte-range requests for video and audio with 206 (static assets alone reply 200 with the whole file, and Safari won't play a video that way); everything else is `dist/` with single-page-app fallback, so `/terms` and `/privacy` deep links work.

1. Once: `npx wrangler login`. In the Cloudflare dashboard, make sure the DNS records for `plotline.fit` and `www` exist and are **proxied** (a proxied `AAAA` record to `100::` works for both), and that the `*` wildcard record stays pointed at court-booking-system.
2. `npm run build` reads `.env.production` (committed: the production Supabase URL, the publishable key and the Turnstile site key are public values). Never put a secret in it.
3. **Automatic:** Cloudflare Workers Builds deploys every push to `master` (the `plotline-site` Worker → Settings → Builds, connected to this repo; build `npm run build`, deploy `npx wrangler deploy`), the same way court-booking-system deploys. It doesn't run `npm run verify`, so run that before merging. **By hand:** `npm run cf:deploy` (it builds first). `npm run cf:dev` serves the build locally first.
4. Check `https://plotline.fit/`, `https://plotline.fit/terms`, that `curl -s https://plotline.fit/paddle-stack | grep '<title>'` shows PaddleLine's title (then re-scrape it in Facebook's Sharing Debugger), that `https://www.plotline.fit/terms` redirects to the apex, and send the contact form once (Turnstile, the lead in the console, the alert email). For live stacks: Go live on `https://plotline.fit/paddle-stack` and open the link on a phone (it follows the board), then end the session.
5. Delete `vercel.json` once nothing deploys there.
- court-booking-system's `SITE_ORIGINS` already lists `https://plotline.fit` and `https://www.plotline.fit` on production (checked 2026-11-02).
- Facebook's link scraper needs a 200 from the page (`public/robots.txt` allows it). If the Sharing Debugger still shows 403 after deploy, check Cloudflare Security → WAF and Bot settings for a rule blocking `facebookexternalhit`.

## Before launch

- Deploy (above), then check the Messenger preview of `og.jpg`, and send a test review and approve it in the console.
- `bookCallUrl` stays empty (`src/config/site.ts`). The venue list is live: a venue appears once a platform admin approves it in the console (court-booking-system).
- Match features and pricing to what ships.
