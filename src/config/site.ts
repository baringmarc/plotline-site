// Everything a visitor reads on the landing page lives here: brand, links, copy, prices, FAQ.
// Change the words here, not in the components. Values still to be provided or decided are marked PLACEHOLDER;
// T1.11b replaces them (`grep -rn PLACEHOLDER src index.html`).

import { provider } from "./legal";
import type { BlockStatus, DayCourt } from "../features/landing/sampleDay";
import { peso, pricing } from "./pricing";

/** The pricing model lives in ./pricing; re-exported so components import copy from one place. */
export { peso, pricing };
/** Paddle Stack's copy lives in ./paddleStack, so the landing page's first load doesn't carry it (only the lazy /paddle-stack chunk does). */
export { paddleStack } from "./paddleStack";
/** The Terms and Privacy text live in ./legal (too long for this file). */
export {
  legalDraftNotice,
  privacy,
  provider,
  terms,
  type LegalPage,
} from "./legal";

export const site = {
  name: "Plotline",
  /** Shown after the name in the logo, in the accent colour. Empty to hide. */
  nameSuffix: "",
  tagline: "Online court booking for your venue",
  /** The brand line from the style guide, shown in the footer. */
  slogan: "Plot your day. Fill your hours.",
  supportEmail: "plotline.admin1@gmail.com",
  /** Plotline's Messenger link. Empty: "Message us" links fall back to email. */
  messengerUrl: "https://m.me/61595759948011",
  /** Plotline's Facebook page. Empty: the footer hides the link. */
  facebookUrl: "https://www.facebook.com/profile.php?id=61595759948011",
  /** A live booking site visitors can try. */
  demoUrl: "https://claudex-courts.plotline.fit",
  /** Every venue's page is a subdomain of it. */
  domain: "plotline.fit",
  /** PLACEHOLDER: a scheduling page (Google Calendar or Cal.com) shown after the contact form. Empty hides the link (SPEC §7). */
  bookCallUrl: "",
};

/** Where "Message us" goes: Messenger once it's set, email until then. */
export const messageLink = site.messengerUrl || `mailto:${site.supportEmail}`;

const fee = peso(pricing.bookingFee);

/** Paddle Stack's page (Milestone 5), linked from the top bar and the footer. */
export const stackLink = { href: "/paddle-stack", label: "Paddle Stack" };

/**
 * Links in the top bar: section anchors (`#…`, each must match a section id on the landing page) and
 * pages (`/…`, a route).
 */
export const navLinks = [
  { href: "#start", label: "How it works" },
  { href: "#players", label: "For players" },
  { href: "#venues", label: "Venues" },
  { href: "#pricing", label: "Pricing" },
  stackLink,
];

/** Shown while a lazy page (Paddle Stack) loads, or when its file can't be fetched (offline, or an old tab after a deploy). */
export const routeStatus = {
  loading: "Loading…",
  failed: "This page didn’t load. Check your connection and try again.",
  reload: "Reload",
};

/** The contact form's anchor, the target of every call to action. */
export const contactAnchor = "#contact";

export const nav = {
  cta: "Get your venue online",
  demo: "Try the demo",
  messenger: "Message us",
};

export const hero = {
  title: "Fill your hours.",
  lead: "Your own booking page, so players stop asking and start booking. Free for your venue, and we set it up with you.",
  primaryCta: "Get your venue online",
  playerLink: "Here to play? Find a court",
  /** Before the names of venues from the live feed. */
  nowOn: "On Plotline now:",
  /** The court photo and its phone crop. Swapping it means swapping the files in public/home/ (at most 200 kB each). */
  photo: {
    src: "/home/hero.webp",
    width: 1800,
    height: 1200,
    alt: "A covered pickleball court in the late afternoon, with a green court and a terracotta surround",
    phone: { src: "/home/hero-phone.webp", width: 800, height: 1200 },
  },
};

/** A slim card that points to Pricing; the cost story is told there once. */
export const shortVersion = {
  label: "The short version",
  title: `Free for your venue. Players pay ${fee}.`,
  titleHighlight: "Free",
  lead: "That fee is all we earn. Players pay you, not us, and Plotline never holds your money.",
  link: "See the full pricing",
  get: {
    title: "What you get, free",
    titleHighlight: "free",
    points: [
      "Your own booking page",
      "Unlimited courts",
      "Live slot grid per court",
      "Bookings and proofs on your phone",
      "Peak and off-peak rates",
      "Open play on your grid",
      "Setup done with you",
      "Walkthrough for your staff",
    ],
  },
};

/** "Players already book here": the live feed's venues, then the demo venue and the visitor's own place. */
export const venues = {
  title: "Players already book here",
  lead: "Courts that take bookings on Plotline. Open one to book the way your players would.",
  /** While no venue is in the feed, or it can't be read. */
  titleDemo: "See a venue on Plotline",
  leadDemo: "Open our demo venue to see a booking page the way players see it.",
  loading: "Loading venues",
  book: "Book a court",
  showAll: (n: number) => `Show all ${n} venues`,
  demo: {
    title: "Book a slot at Claudex Courts, our demo venue",
    body: "See what your players will see, from picking a court to the GCash QR.",
    open: "Open the demo",
  },
  next: {
    title: (name: string) => `${name}, next`,
    sample: "Your courts",
    steps: ["Start step 1", "Finish step 2"],
    sent: "Thanks, we’ll be in touch",
  },
  stack: {
    lead: "Running open play?",
    link: "Paddle Stack rotates your courts and keeps the score.",
    note: "Free, no account needed.",
  },
};

/** Approved reviews under the venues (only when there is one), and the page to write one. */
export const reviews = {
  title: "What players and owners say",
  sliderLabel: "Reviews",
  stars: (n: number) => `${n} out of 5 stars`,
  roles: { player: "Player", owner: "Venue owner" },
  link: { href: "/review", label: "Write a review" },
  page: {
    title: "Write a review",
    lead: "Do you book or run courts on Plotline? Tell others how it went. We read every review before it shows on the site.",
  },
  form: {
    rating: "Rating",
    star: (n: number) => (n === 1 ? "1 star" : `${n} stars`),
    name: "Your name",
    namePlaceholder: "e.g. Ana R.",
    role: "I am a",
    venue: "Venue",
    optional: "(optional)",
    venuePlaceholder: "The one you play at or run",
    quote: "Your review",
    consent: "You may show my review, with the name I give, on this site.",
    send: "Send review",
    sending: "Sending...",
  },
};

/** One screenshot of the app's admin, made in court-booking-system (T21.1) and copied to public/admin-tour/. */
export type AdminShot = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

/** One tab of the admin tour: an admin page, one line about it and its screenshot. */
export type AdminTourTab = {
  id: string;
  label: string;
  title: string;
  body: string;
  shot: AdminShot;
  phone?: AdminShot;
};

const desktop = (file: string, alt: string): AdminShot => ({
  src: `/admin-tour/${file}`,
  alt,
  width: 1280,
  height: 800,
});
const phone = (file: string, alt: string): AdminShot => ({
  src: `/admin-tour/${file}`,
  alt,
  width: 720,
  height: 1520,
});

/**
 * The owner's side: seven admin pages, in the app's sidebar order, with real screenshots of the demo venue.
 * Only features court-booking-system ships today (SPEC §3.1 "Feature claims").
 */
export const adminTourHead = {
  title: "Your admin, at the counter or on your phone",
  tabsLabel: "Admin pages",
};

export const adminTour: AdminTourTab[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    title: "Today at a glance.",
    body: "Proofs to review, which courts are free now and who plays next.",
    shot: desktop(
      "dashboard-desktop.png",
      "The admin dashboard: payment proofs to review and which courts are free now",
    ),
    phone: phone("dashboard-phone.png", "The dashboard on a phone"),
  },
  {
    id: "bookings",
    label: "Bookings",
    title: "Payment proofs in a tap.",
    body: "Check the receipt, then approve it or reject it with a reason. Move a booking and the player sees why.",
    shot: desktop(
      "bookings-desktop.png",
      "The bookings list with a player’s GCash proof open for review",
    ),
    phone: phone(
      "bookings-phone.png",
      "A payment proof under review on a phone",
    ),
  },
  {
    id: "schedule",
    label: "Schedule",
    title: "Hours, closures and rates.",
    body: "Set each day’s hours, block a court, and charge peak rates for the busy hours.",
    shot: desktop(
      "schedule-desktop.png",
      "Opening hours for each day of the week",
    ),
  },
  {
    id: "open-play",
    label: "Open Play",
    title: "Open play on the same grid.",
    body: "Post a session on any courts. Nobody can book over it, and it’s never billed.",
    shot: desktop(
      "open-play-desktop.png",
      "The open play page with upcoming sessions",
    ),
  },
  {
    id: "courts",
    label: "Courts",
    title: "Every court, by sport.",
    body: "Add as many as you have, each with its photos and its own rate.",
    shot: desktop(
      "courts-desktop.png",
      "The courts page: courts grouped by sport, each with its rate",
    ),
  },
  {
    id: "reports",
    label: "Reports",
    title: "Money, in the open.",
    body: "Each day’s earnings, and Plotline’s fees as they add up.",
    shot: desktop("reports-desktop.png", "The fee statement for this month"),
  },
  {
    id: "settings",
    label: "Settings",
    title: "Your venue, your rules.",
    body: "Your profile, up to 10 payment accounts, booking rules and house rules.",
    shot: desktop(
      "settings-desktop.png",
      "Venue settings, from the venue profile to policies",
    ),
  },
];

/**
 * The scripted, silent admin video made in court-booking-system (T21.2), self-hosted in public/admin-tour/. It takes
 * the screenshot's place when asked for. The captions are burned into the picture, so the track is off by default.
 */
export const adminDemo = {
  watch: "Watch the admin in 70 seconds",
  back: "Back to the screenshots",
  label: "The Plotline admin in 70 seconds",
  title: "A quick look around the admin.",
  caption: "70 seconds, no sound: the captions are on screen.",
  width: 1280,
  height: 720,
  poster: "/admin-tour/admin-demo-poster.jpg",
  sources: [
    { src: "/admin-tour/admin-demo.webm", type: "video/webm" },
    { src: "/admin-tour/admin-demo.mp4", type: "video/mp4" },
  ],
  captions: {
    src: "/admin-tour/admin-demo.vtt",
    srclang: "en",
    label: "English",
  },
  fallback: "Your browser can’t play this video.",
};

export const costs = {
  label: "What it costs",
  title: `${fee} per online booking. Nothing else.`,
  lead: "The player pays the fee on top of your court price, so your rate stays yours.",
  stats: [
    {
      label: "Setup and monthly",
      value: peso(0),
      note: "No subscription and no setup fee",
    },
    {
      label: "Per confirmed online booking",
      value: fee,
      note: "Paid by the player, whatever the length",
    },
  ],
  example: {
    title: "One booking, worked out",
    ratePerHour: 400,
    hours: 2,
    caption: (hours: number, rate: string) =>
      `${hours} hours at ${rate} an hour.`,
    courtPrice: "Court price",
    fee: "Booking fee, paid by the player",
    playerPays: "The player pays you",
    venueKeeps: "You keep",
    courtLabel: "Court",
    feeLabel: "Fee",
    playerPaysLine: "The player pays",
    ourFee: "Our fee",
    notToScale: "The fee is drawn wider than its true share so it can be read.",
  },
  compare: {
    title: "A flat fee vs a percentage",
    /** An illustrative percentage fee, not any company's price. */
    percent: 5,
    courtPrices: [300, 600, 1200, 2400],
    columns: {
      courtPrice: "Court price",
      flat: "Plotline",
      percentage: (percent: number) => `A ${percent}% fee`,
    },
    note: (percent: number) =>
      `The ${percent}% column only illustrates a percentage fee. It isn’t anyone’s actual price.`,
  },
  cta: "Get your venue online",
};

export const moneyFlow = {
  label: "Where the money goes",
  lead: "Players pay you, not us. Plotline never holds your money.",
  steps: [
    {
      title: "Player books",
      body: `Sees the court price and the ${fee} fee first.`,
    },
    {
      title: "They pay you",
      body: "Into your GCash, Maya or bank, by QR code or transfer, with a proof.",
    },
    { title: "Booking confirmed", body: "When you approve the proof." },
    {
      title: "One invoice a month",
      body: "The fees from last month, every booking listed.",
    },
  ],
  neverBilled: "Never billed",
  quiet: "A quiet month costs you nothing.",
};

/** The four steps from the first message to a live page: the assisted set-up of court-booking-system (T41.5). */
export const howItWorks = {
  title: "From “available pa po?” to booked online, in four steps",
  lead: "You give us three answers. We do the rest of the setup with you, then stay a message away.",
  steps: [
    {
      title: "You tell us about your courts",
      body: "Name, city and how many courts. Or skip the form and message us.",
    },
    {
      title: "We build your page",
      body: "Courts, prices, photos and payment QR codes, entered for you.",
    },
    {
      title: "You check it",
      body: "The link stays private. Look it over before anyone has it.",
    },
    {
      title: "We launch together",
      body: "Post your link on Facebook and in your group chats, and show the QR code at the counter. We train your staff.",
    },
  ],
  /** What the venue looks over in step 3. */
  checks: ["Courts, sports and rates", "Your GCash, Maya or bank QR", "Photos, house rules, Maps pin"],
  /** On the drawn court's kitchen, either side of the net. */
  kitchen: ["Set up with you", "Then you’re live"],
  /** On the court until the visitor types their own. */
  sample: {
    nameLabel: "Venue name",
    name: "Your venue",
    city: "City or town",
    courts: "number of courts",
    rate: 400,
    booked: "Booked",
  },
  courts: (n: number) => `${n} ${n === 1 ? "court" : "courts"}`,
  linkNote: "Opens in any phone browser. No app.",
  photos: ["/home/hero-phone.webp", "/demo/court-2.webp", "/demo/court-3.webp"],
};

export const faqHead = {
  label: "Questions",
  title: "What owners ask us",
  /** Shown before the "Message us" link. */
  lead: "Something else?",
  leadLink: "Message us",
};

export type FaqGroup = {
  id: "players" | "money" | "setup";
  label: string;
  items: { q: string; a: string }[];
};

export const faqGroups: FaqGroup[] = [
  {
    id: "players",
    label: "Players",
    items: [
      {
        q: "Do my players need an app?",
        a: "No. Your page opens in any phone browser, straight from a Messenger or Facebook link. Players can book as a guest or sign in.",
      },
      {
        q: "Can players see their booking later?",
        a: "Yes. Each booking has a private link that opens without an account, and signed-in players find it under My bookings.",
      },
      {
        q: "What if a player books and doesn’t pay?",
        a: "The slot is held for a set time. If no payment or proof arrives, it goes back on sale by itself, and nothing is billed.",
      },
      {
        q: "What if a player cancels?",
        a: "Until they pay, they can cancel online and nothing is billed. Then they ask you to move or cancel it.",
      },
      {
        q: "Can I cancel or move a booking?",
        a: "Yes. Move it to another court or time in the same sport; the player sees your reason. If you cancel it, the player gets the fee back and you aren’t billed.",
      },
    ],
  },
  {
    id: "money",
    label: "Money",
    items: [
      {
        q: "How do I pay Plotline?",
        a: "One invoice a month for the fees your venue collected, with every booking listed. Pay by GCash or bank transfer.",
      },
      {
        q: "Do I need a payment processor?",
        a: "No. Players pay you directly into your GCash, Maya or bank (by QR code or transfer) and send a proof, and you approve it.",
      },
      {
        q: "Does open play cost anything?",
        a: "No. It shows on your grid so nobody books over it, and it is never billed.",
      },
    ],
  },
  {
    id: "setup",
    label: "Your setup",
    items: [
      {
        q: "Is there a limit on courts?",
        a: "No. Add every court you have, in any mix of sports. Nothing extra per court.",
      },
      {
        q: "Can I manage more than one facility?",
        a: "Yes. Each branch is its own venue with its own booking page, and each is billed separately.",
      },
      {
        q: "Can I change rates and hours later?",
        a: "Any time from your admin pages. Your booking page updates right away.",
      },
      {
        q: "Can my staff log in too?",
        a: "Yes. We set up the logins for you and your team when we set up your venue.",
      },
      {
        q: "Can I block off a court for maintenance?",
        a: "Yes. Block any court, or all of them, for the hours you choose. Players can’t book those times, and blocked times are never billed.",
      },
    ],
  },
];

/** How long a leaving venue's admin pages and CSV export stay open (the Terms say the same). */
const exportDays = 30;

/** The offer as a fact sheet. It must agree with the Terms (./legal). */
export const atAGlance = {
  label: "At a glance",
  title: "The whole offer, on one card",
  lead: "Everything in writing, in plain words. It matches our Terms.",
  keyFigures: [
    { value: peso(0), label: "setup" },
    { value: peso(0), label: "monthly" },
    { value: fee, label: "per online booking" },
    { value: `${exportDays} days`, label: "to export after leaving" },
  ],
  groups: [
    {
      title: "The service",
      rows: [
        {
          label: "Service",
          value:
            "An online booking page for your courts, and admin pages to run them",
        },
        { label: "Courts", value: "No limit, and nothing extra per court" },
        { label: "Provider", value: provider },
      ],
    },
    {
      title: "The money",
      rows: [
        {
          label: "Booking fee",
          value: `${fee} per confirmed online booking, paid by the player`,
        },
        {
          label: "Not billed",
          value: pricing.notBilled
            .map((n, i) => (i ? n[0].toLowerCase() + n.slice(1) : n))
            .join(", "),
        },
        {
          label: "Payments",
          value:
            "Players pay you directly: GCash, Maya or bank, by QR code or transfer, with a proof you approve",
        },
        {
          label: "Billing",
          value: "One invoice a month, with every booking listed",
        },
      ],
    },
    {
      title: "Your data and leaving",
      rows: [
        {
          label: "Your data",
          value:
            "Export your bookings and payments to CSV from your admin pages",
        },
        {
          label: "Leaving",
          value: `Leave any time, with no notice period; your admin pages and CSV export stay open for ${exportDays} days`,
        },
      ],
    },
  ],
};

/** The owner contact form (court-booking-system docs/PLATFORM.md §4 `site-contact`). */
export const contact = {
  stepOneTitle: "Put your name on it",
  stepTwoTitle: "Where do we reach you?",
  stepNote: (step: 1 | 2) => `Step ${step} of 2`,
  fields: {
    venueName: "Your venue’s name",
    venueNamePlaceholder: "Type it here",
    location: "City or town",
    locationPlaceholder: "e.g. Mandaue",
    courts: "Courts",
    courtsPlaceholder: "e.g. 4",
    firstName: "First name",
    lastName: "Last name",
    phone: "Mobile number",
    phonePlaceholder: "0917 123 4567",
    email: "Email",
    facebook: "Facebook page",
    facebookPlaceholder: "facebook.com/yourvenue",
    optional: "(optional)",
  },
  continue: "Continue",
  back: "Back",
  or: "or",
  messageInstead: "message us",
  note: "Nothing to pay and no account. This page fills in as you type.",
  consentBefore: "You may contact me about Plotline. I’ve read the",
  consentLink: "privacy notice",
  turnstileNeeded: "Please complete the check above the button.",
  turnstileFailed:
    "The security check didn’t load. Reload the page, or message us instead.",
  messageUs: "Message us",
  submit: "Send",
  sending: "Sending...",
  thanksTitle: "Thanks, we’ll be in touch",
  thanksBody: "We got your message and will contact you soon to set up a call.",
  bookCall: "Or book a call now",
};

/** The last band: the form again, in the venue's name once it's typed. */
export const closing = {
  title: "Ready to stop answering “available pa po?”",
  titleNamed: (name: string) => `Put ${name} online`,
  body: "Free for your venue. Tell us about your courts and we’ll set you up.",
  bodyNamed:
    "Step 1 is already started. Finish it here and we’ll get in touch to build the real page.",
  message: "Message us on Messenger",
};

/** "This is your venue": the booking page and the payment screen as court-booking-system draws them, with sample hours. */
export const bookingPreview = {
  title: (name: string) => `This is ${name || "your venue"} on Plotline`,
  lead: "Your photos, your courts and every free hour on one page. Players open it from Messenger or Facebook, pick a time and pay you.",
  /** What the drawing shows, for screen readers. */
  alt: (name: string, courts: number, court: number, total: string) =>
    `A drawing of a booking page for ${name}: court photos, the city, opening hours and amenities, then the free hours by day and by hour, for ${courts} ${courts === 1 ? "court" : "courts"}. Pickleball ${court} is picked from 6 to 8 PM for ${total}, which includes a ${fee} booking fee. Beside it, the payment screen on a phone: ${total} due, a timer, and a choice of GCash with a QR code, Maya or bank transfer.`,
  gridLabel: "Free hours by court, a sample",
  sample: { name: "Your venue", city: "Your city or town", rate: 400, hours: 2 },
  photos: [
    { src: "/home/hero-phone.webp", width: 800, height: 1200 },
    { src: "/demo/court-2.webp", width: 480, height: 671 },
    { src: "/demo/court-1.webp", width: 480, height: 822 },
    { src: "/demo/court-3.webp", width: 480, height: 742 },
  ],
  page: {
    book: "Book",
    logIn: "Log in",
    openNow: "Open now until 8 PM",
    amenities: [
      { icon: "parking", label: "Parking" },
      { icon: "lights", label: "Night lights" },
      { icon: "shower", label: "Showers" },
      { icon: "wifi", label: "Wi-Fi" },
    ] as { icon: "parking" | "lights" | "shower" | "wifi"; label: string }[],
    bookCourt: "Book a court",
    sports: (courts: number) => [
      {
        name: "Pickleball",
        detail: `${courts} ${courts === 1 ? "court" : "courts"}, from ${peso(400)}`,
        next: "Next free today: 4 PM",
      },
      { name: "Badminton", detail: `2 courts, from ${peso(350)}`, next: "Next free today: 5 PM" },
    ],
    days: [
      { day: "TUE", date: 12 },
      { day: "WED", date: 13 },
      { day: "THU", date: 14 },
      { day: "FRI", date: 15 },
      { day: "SAT", date: 16 },
      { day: "SUN", date: 17 },
      { day: "MON", date: 18 },
      { day: "TUE", date: 19 },
    ],
    slots: (n: number) => `${n} ${n === 1 ? "slot" : "slots"}`,
    full: "Full",
    court: (n: number) => `Pickleball ${n}`,
    hours: [
      { from: "4 PM", to: "– 5 PM" },
      { from: "5 PM", to: "– 6 PM" },
      { from: "6 PM", to: "– 7 PM" },
      { from: "7 PM", to: "– 8 PM" },
    ],
    booked: "Booked",
    pickedDay: "Tue, Jan 12",
    pickedHours: "2 hours",
    pickedTime: "6 PM–8 PM",
    continue: "Continue",
  },
  includesFee: `includes ${fee} booking fee`,
  pay: {
    title: "Your booking",
    states: ["Reserved", "Payment sent", "Confirmed"],
    held: "Your courts are held",
    within: "Pay within",
    timer: "59:49",
    due: "Amount due",
    choose: "Choose how you’ll pay",
    accounts: ["GCash", "Maya", "Bank transfer"],
    qrNote: "Press and hold the QR to save it to Photos",
    submit: "Submit proof of payment",
  },
  facts: [
    {
      title: "No app, no account needed",
      body: "They book as a guest or sign in, and keep a link to their booking.",
    },
    {
      title: "The money goes to you",
      body: "Into your own GCash, Maya or bank. Plotline never holds it.",
    },
    {
      title: "Held, then released",
      body: "If nobody pays in time, the slot goes back on sale by itself.",
    },
  ],
  demo: "Book at our demo venue",
};

/** One sample Tuesday, twice: as the group chat knows it, and on Plotline. Hours are on a 24-hour clock. */
const onPlotline: DayCourt[] = [
  {
    court: "Pickleball 1",
    rate: 400,
    blocks: [
      { start: 6, hours: 2, who: "Ana R.", note: "Paid", status: "paid" },
      { start: 9, hours: 1, who: "Ben", note: "Paid", status: "paid" },
      { start: 11, hours: 2, who: "Kim & Lara", note: "Paid", status: "paid" },
      { start: 16, hours: 2, who: "Mika S.", note: "Proof to review", status: "proof", method: "GCash" },
      { start: 18, hours: 3, who: "Open play", note: "Never billed", status: "open" },
    ],
  },
  {
    court: "Pickleball 2",
    rate: 400,
    blocks: [
      { start: 7, hours: 2, who: "Jules P.", note: "Paid", status: "paid" },
      { start: 10, hours: 2, who: "Carlo D.", note: "Paid", status: "paid" },
      { start: 14, hours: 1, who: "Mae", note: "Paid", status: "paid" },
      { start: 15, hours: 2, who: "Rina V.", note: "Paid", status: "paid" },
      { start: 18, hours: 2, who: "Diego C.", note: "Proof to review", status: "proof", method: "Maya" },
      { start: 20, hours: 2, who: "Paolo G.", note: "Paid", status: "paid" },
    ],
  },
  {
    court: "Badminton 1",
    rate: 350,
    blocks: [
      { start: 6, hours: 1, who: "Lea", note: "Paid", status: "paid" },
      { start: 8, hours: 2, who: "Team Smash", note: "Paid", status: "paid" },
      { start: 13, hours: 2, who: "Repairs", note: "Closed", status: "closed" },
      { start: 17, hours: 3, who: "Bea L.", note: "Paid", status: "paid" },
      { start: 20, hours: 2, who: "Joy A.", note: "Proof to review", status: "proof", method: "GCash" },
    ],
  },
  {
    court: "Basketball",
    rate: 600,
    blocks: [
      { start: 8, hours: 2, who: "Coach Ian", note: "Paid", status: "paid" },
      { start: 14, hours: 2, who: "Barkada 5", note: "Paid", status: "paid" },
      { start: 17, hours: 5, who: "League night", note: "Paid", status: "paid" },
    ],
  },
];

const inTheChat: DayCourt[] = [
  {
    court: "Pickleball 1",
    rate: 400,
    blocks: [
      { start: 6, hours: 2, who: "Ana", note: "Said yes in chat", status: "maybe" },
      { start: 9, hours: 1, who: "Ben", note: "Paid?", status: "maybe" },
      { start: 11, hours: 2, who: "Kim & Lara", note: "Deposit?", status: "maybe" },
      { start: 16, hours: 2, who: "Mika", note: "Sent GCash?", status: "maybe" },
      { start: 18, hours: 3, who: "Open play", note: "Posted in the group", status: "maybe" },
    ],
  },
  {
    court: "Pickleball 2",
    rate: 400,
    blocks: [
      { start: 7, hours: 2, who: "Jules", note: "The usual?", status: "maybe" },
      { start: 10, hours: 2, who: "Carlo", note: "In the notebook", status: "maybe" },
      { start: 14, hours: 1, who: "Mae", note: "Seen", status: "maybe" },
      { start: 15, hours: 2, who: "Rina", note: "Paid cash?", status: "maybe" },
      { start: 18, hours: 2, who: "Diego + Paolo", note: "Both told yes", status: "clash" },
    ],
  },
  {
    court: "Badminton 1",
    rate: 350,
    blocks: [
      { start: 8, hours: 2, who: "Team Smash", note: "No reply yet", status: "maybe" },
      { start: 17, hours: 3, who: "Bea", note: "Asked to move", status: "maybe" },
      { start: 20, hours: 2, who: "Joy", note: "Which court?", status: "maybe" },
    ],
  },
  {
    court: "Basketball",
    rate: 600,
    blocks: [
      { start: 8, hours: 2, who: "Coach Ian", note: "In the notebook", status: "maybe" },
      { start: 14, hours: 2, who: "Barkada 5", note: "Deposit later", status: "maybe" },
      { start: 17, hours: 5, who: "League night", note: "Will call back", status: "maybe" },
    ],
  },
];

export const dayBoard = {
  title: "The same Tuesday, run two ways",
  lead: "Same courts, same players. Switch between a day in the group chat and a day on Plotline.",
  heading: (name: string) => `${name}, Tuesday`,
  sampleName: "Your venue",
  switchLabel: "Show the day",
  views: { before: "Before", with: "With Plotline" },
  notes: {
    before: "A sample day. The same players, and nobody is sure.",
    with: "A sample day. Every hour is booked, open or closed.",
  },
  boardLabel: "The day’s bookings by court",
  days: { before: inTheChat, with: onPlotline },
  legendLabel: "What the colours mean",
  legend: [
    { status: "paid", label: "Paid" },
    { status: "proof", label: "Proof to review" },
    { status: "open", label: "Open play" },
    { status: "closed", label: "Closed" },
  ] as { status: BlockStatus; label: string }[],
  attention: "Needs attention",
  proof: "Proof to review",
  review: "Review",
  away: "Away from the desk? We email you when payments are waiting.",
  openSlots: {
    picture: "Open slots today",
    title: "Post what’s still open",
    body: "Today’s free hours as a picture, with a caption, for your Facebook page.",
  },
  chat: {
    title: "Messages",
    unanswered: "14 unanswered",
    note: "Who paid? Who’s coming at 6? It’s all in here somewhere.",
    messages: [
      { text: "Available pa po Court 2 mamayang 6?", who: "Diego", time: "4:12 PM" },
      { text: "Pwede pa reserve bukas 6 to 8 AM?", who: "Ana", time: "4:20 PM" },
      { text: "Magkano po per hour sa badminton?", who: "Lea", time: "4:31 PM" },
      { text: "Sent na po GCash, pa-check po", who: "Mika", time: "4:47 PM" },
      { text: "Court 2 at 6 po ha, papunta na kami", who: "Paolo", time: "5:02 PM" },
    ],
  },
};
