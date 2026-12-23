// Everything a visitor reads on the landing page lives here: brand, links, copy, prices, FAQ.
// Change the words here, not in the components. Values still to be provided or decided are marked PLACEHOLDER;
// T1.11b replaces them (`grep -rn PLACEHOLDER src index.html`).

import { provider } from "./legal";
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

export type Venue = { name: string; location: string; url: string };

/** The demo venue. Real venues come from the live feed (`public_venues`); the demo is never one of them. */
export const demoVenue: Venue = {
  name: "Claudex Courts",
  location: "Our demo venue",
  url: site.demoUrl,
};

export const venuesHead = {
  label: "Venues",
  title: "See a venue on Plotline",
  lead: "Claudex Courts is our demo venue. Open it to see a booking page the way players see it.",
  open: "Open the demo",
};

/** The Venues section once at least one approved venue is in the feed. */
export const venuesLive = {
  label: "Venues",
  title: "Venues already booking online",
  lead: "Courts that take bookings on Plotline. Open one to book the way your players would.",
  open: "Book a court",
  demo: "Or try our demo venue, Claudex Courts",
};

/** The drawn phone screens, in the app's dark theme. */
export type ScreenMock = "pick" | "pay" | "confirmed" | "link";

/** The player's booking flow, step by step. All four screens are drawn. */
export const playerSide = {
  label: "The player’s side",
  title: "Send a booking in a minute, with no app to install",
  lead: "From your link to their booking.",
  stepLabel: (n: number, total: number) => `Step ${n} of ${total}`,
  steps: [
    {
      title: "Pick a free slot",
      body: "Every court and hour, with your peak and off-peak prices. Tap an hour, tap more to make it longer.",
      mock: "pick",
      alt: "The booking grid on a phone: three pickleball courts by the hour, open and booked slots, Pickleball 2 picked for 5 PM to 7 PM, the total and a Continue button.",
    },
    {
      title: "Pay you directly",
      body: `Court price plus the ${fee} fee, into your GCash, Maya or bank, by QR code or transfer.`,
      mock: "pay",
      alt: "The payment screen: court price plus the booking fee, a choice of GCash, Maya, bank or QR code, the venue’s GCash QR code, and an upload button.",
    },
    {
      title: "You confirm it",
      body: "A payment proof waits for your OK. You approve it, and the booking is confirmed.",
      mock: "confirmed",
      alt: "The confirmed booking with its reference and total.",
    },
    {
      title: "Their booking, one link",
      body: "A private link to their booking. If they sign in, it’s in My bookings too.",
      mock: "link",
      alt: "A private link to the booking, with a Copy link button.",
    },
  ] as { title: string; body: string; mock: ScreenMock; alt: string }[],
  /** The sample booking the drawn screens show; it continues the one picked in step 1. */
  sample: {
    court: "Pickleball 2",
    when: "Wed, Oct 28 · 5 PM–7 PM",
    day: "Wed, Oct 28",
    hoursLabel: "5 to 7 PM",
    hours: 2,
    courtPrice: 1000,
    reference: "CB-7K2QDM",
    link: "claudex-courts.plotline.fit/booking/…",
  },
  mocks: {
    findTitle: "Claudex Courts",
    findSub: "Booking by Plotline",
    days: ["Thu", "Fri", "Sat"],
    findCourts: ["Pickleball 1", "Pickleball 2", "Pickleball 3"],
    findHours: ["4 PM", "5 PM", "6 PM", "7 PM", "8 PM"],
    open: "Open",
    booked: "Booked",
    picked: "Yours",
    hoursPicked: "2 hours",
    continue: "Continue",
    payTitle: "Pay the venue",
    paySub: "Pickleball 2 · 5 to 7 PM",
    qrTitle: "Pay with GCash",
    qrNote: "Scan to pay the venue",
    court: (hours: number) => `Court, ${hours} hours`,
    fee: "Booking fee",
    total: "Total",
    methods: ["GCash", "Maya", "Bank", "QR code"],
    payButton: "Upload payment proof",
    confirmed: "Confirmed",
    reference: "Reference",
    confirmedTitle: "Booking",
    linkTitle: "Save this link",
    linkBody: "It opens this booking without an account.",
    copy: "Copy link",
  },
};

/** A one-line strip under the player's steps. Open play is a marked session on the grid; players don't sign up in the app. */
export const openPlay = {
  title: "Open play, on the same grid",
  text: "Post a session on any courts and hours. Nobody can book over it, and it is never billed.",
  chips: ["Your title and details", "Up to 3 links"],
};

/** One screenshot of the app's admin, made in court-booking-system (T21.1) and copied to public/admin-tour/. */
export type AdminShot = {
  src: string;
  alt: string;
  width: number;
  height: number;
};

/** One tab of the admin tour: an admin page, its screenshots and two or three callouts. */
export type AdminTourTab = {
  id: string;
  label: string;
  title: string;
  shots: AdminShot[];
  phone?: AdminShot;
  callouts: string[];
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
 * The owner's side: a tour of the seven admin pages, in the app's sidebar order, with real screenshots
 * of the demo venue. Only features court-booking-system ships today (SPEC §3.1 "Feature claims").
 */
export const adminTourHead = {
  label: "Your side",
  title: "Run your courts from your phone",
  lead: "Every venue gets its own admin, on the computer at the counter or on your phone. These are its seven pages, shown with our demo venue.",
};

export const adminTour: AdminTourTab[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    title: "Today at a glance",
    shots: [
      desktop(
        "dashboard-desktop.png",
        "The admin dashboard: payment proofs to review, today’s bookings and the next booking",
      ),
      desktop(
        "earnings-desktop.png",
        "Earnings for this month: money collected, booking fees and booked hours",
      ),
    ],
    phone: phone("dashboard-phone.png", "The same dashboard on a phone screen"),
    callouts: [
      "Every court and hour today, who is playing, and their reference.",
      "Earnings for today, this week or this month, with booked hours.",
      "Export your bookings and payments as CSV.",
    ],
  },
  {
    id: "bookings",
    label: "Bookings",
    title: "Payment proofs in a tap",
    shots: [
      desktop(
        "bookings-desktop.png",
        "The bookings list with a player’s payment proof open for review",
      ),
    ],
    phone: phone(
      "bookings-phone.png",
      "A payment proof under review on a phone screen",
    ),
    callouts: [
      "Check payment proofs: approve, or reject with a reason. You get a warning if the amount is off.",
      "Move a booking to another court or time in the same sport. The player sees your reason.",
    ],
  },
  {
    id: "schedule",
    label: "Schedule",
    title: "Hours, closures and rates",
    shots: [
      desktop(
        "schedule-desktop.png",
        "Opening hours for each day of the week, with a week-at-a-glance chart",
      ),
    ],
    callouts: [
      "Set your opening hours for each day of the week.",
      "Block off one court or the whole venue: blackouts nobody can book over.",
      "Set peak and off-peak rates for the busy hours.",
    ],
  },
  {
    id: "open-play",
    label: "Open Play",
    title: "Open play on the same grid",
    shots: [
      desktop(
        "open-play-desktop.png",
        "The open play page with upcoming sessions",
      ),
    ],
    callouts: [
      "Post a session on any courts and hours, with your title and details.",
      "Nobody can book over it, and it is never billed.",
    ],
  },
  {
    id: "courts",
    label: "Courts",
    title: "Every court, by sport",
    shots: [
      desktop(
        "courts-desktop.png",
        "The courts page: courts grouped by sport, each with its hourly rate",
      ),
    ],
    callouts: [
      "Add as many courts as you have, grouped by sport.",
      "Give each court its photos and its own hourly rate.",
    ],
  },
  {
    id: "reports",
    label: "Reports",
    title: "Plotline’s fees, in the open",
    shots: [
      desktop(
        "reports-desktop.png",
        "The fee statement: this month’s booking fees so far and the month’s totals",
      ),
    ],
    callouts: [
      "See this month’s booking fees as they add up.",
      "Each month’s totals and your past invoices in one place.",
    ],
  },
  {
    id: "settings",
    label: "Settings",
    title: "Your venue, your rules",
    shots: [
      desktop(
        "settings-desktop.png",
        "Venue settings in five groups, from the venue profile to policies",
      ),
    ],
    callouts: [
      "Your venue’s name, location and contact details.",
      "Payment accounts and the instructions players see.",
      "Booking window, payment hold, proof rejections and your waiver.",
    ],
  },
];

/**
 * "Watch the demo" under the tour: the scripted, silent admin video made in court-booking-system (T21.2), self-hosted
 * in public/admin-tour/. Click to play only. The captions are burned into the picture, so the track is off by default.
 */
export const adminDemo = {
  title: "Watch the demo",
  caption: "The admin in 70 seconds. No sound: the captions are on screen.",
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

/** Platform features that make a venue's page its own. No colour presets yet: they are being redone (SPEC §3.1). */
export const highlightsHead = {
  label: "Your venue, your way",
  title: "A booking page that looks like yours",
  lead: "Your name and your payment details, on a page players open without an app or an account.",
};

export const highlights = [
  {
    icon: "🎨",
    title: "Your look",
    body: "Banner, court photos, amenities, house rules, social links and a Google Maps pin.",
  },
  {
    icon: "🌐",
    title: "Your own address",
    body: "yourvenue.plotline.fit, ready for your Facebook page and group chats.",
  },
  {
    icon: "📲",
    title: "Your payment accounts",
    body: "Up to 10 GCash, Maya or bank accounts, each with its own QR code.",
  },
  {
    icon: "🏸",
    title: "Every sport on one page",
    body: "Badminton, pickleball, basketball and tennis, grouped by sport in your order.",
  },
];

export const highlightsAlsoLabel = "Players also get";
export const highlightsAlso = [
  "Guest booking, no account",
  "Booking emails in your venue’s name",
  "My bookings when they sign in",
];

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
