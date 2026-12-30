/**
 * The two links that bring a live key (court-booking-system docs/PLATFORM.md §4): the hand-off from a venue's
 * /admin/open-play (T6.3), `/paddle-stack?live=<code>#key=<secret>`, and the co-host link (T12.6), the same with
 * `?host=<code>`. The secret is in the fragment, which browsers never send to a server.
 */
export const HANDOFF_QUERY = 'live'
export const HOST_QUERY = 'host'

export type KeyLink = { code: string; secret: string }

const URL_SAFE = /^[A-Za-z0-9_-]+$/

/** The code and the secret from a link, or null when either is missing or malformed. */
function parseKeyLink(query: string, search: string, hash: string): KeyLink | null {
  const code = new URLSearchParams(search).get(query)
  const secret = new URLSearchParams(hash.replace(/^#/, '')).get('key')
  if (!code || !secret || !URL_SAFE.test(code) || !URL_SAFE.test(secret)) return null
  return { code, secret }
}

export const parseHandoff = (search: string, hash: string) => parseKeyLink(HANDOFF_QUERY, search, hash)
export const parseCohostLink = (search: string, hash: string) => parseKeyLink(HOST_QUERY, search, hash)

/** The venue's logo in the public `venue-media` bucket (PLATFORM.md §4: a path inside it). */
export function venueLogoUrl(logoPath: string): string {
  return `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/venue-media/${logoPath}`
}

/** A venue's booking page (T6.4): `https://<slug>.plotline.fit/book`. */
export function venueBookUrl(slug: string): string {
  return `https://${slug}.plotline.fit/book`
}
