/**
 * The head of `/paddle-stack` for search results and link previews (T5.6; formats updated in T8.8). The site is a single-page app, so
 * the Worker (`src/worker.ts`) writes these into `index.html` for that path; `/` keeps index.html's own tags.
 * No amounts here: only `src/config/pricing.ts` sets them.
 */
export const paddleStackMeta = {
  path: '/paddle-stack',
  title: 'PaddleLine by Plotline: a free open-play queue for pickleball',
  description:
    'Run open play from one phone: singles or doubles, locked pairs, and six formats including Americano and Mexicano. The courts rotate on their own. Free, no account needed.',
  url: 'https://plotline.fit/paddle-stack',
  image: 'https://plotline.fit/og-paddle-stack.jpg',
  imageAlt: 'PaddleLine by Plotline: a free open-play queue for your pickleball group, at plotline.fit/paddle-stack',
}

/** index.html's own title, for a page that sets its own and is left again. */
export const siteTitle = 'Plotline: online court booking for your venue'

/** What `public/og.jpg` shows, the share picture of `/` (index.html's `og:image:alt`, word for word) and of `/review`. */
export const siteImageAlt = 'Plotline, “Fill your hours.” Your own booking page, free for your venue. Behind it, a covered pickleball court.'

export type PageMeta = typeof paddleStackMeta & { noindex?: boolean }

/**
 * Every `/paddle-stack/live/<code>` (T6.4): the same head for any code, and `noindex`, since a player link belongs to
 * one group and lives for a day. Its preview points at PaddleLine itself.
 */
export const liveStackMeta: PageMeta & { prefix: string } = {
  prefix: '/paddle-stack/live/',
  path: '/paddle-stack/live',
  title: 'Live open play board | PaddleLine by Plotline',
  description: 'Follow this open play session live: the courts, who’s up next and the standings, on your own phone.',
  url: 'https://plotline.fit/paddle-stack',
  image: 'https://plotline.fit/og-paddle-stack.jpg',
  imageAlt: paddleStackMeta.imageAlt,
  noindex: true,
}

/** `/review` (T11.7): the review form's page. The site's own share picture. */
export const reviewMeta: PageMeta = {
  path: '/review',
  title: 'Write a review | Plotline',
  description: 'Do you book or run courts on Plotline? Write a review and tell others how it went.',
  url: 'https://plotline.fit/review',
  image: 'https://plotline.fit/og.jpg',
  imageAlt: siteImageAlt,
}
