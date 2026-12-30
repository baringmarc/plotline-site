import { HOST_QUERY } from './handoff'

/** The players' link to a live stack (T6.2's share link, T6.6's TV QR). */
export function joinUrl(code: string): string {
  return `${window.location.origin}/paddle-stack/live/${code}`
}

/** The co-hosts' link (T12.6): whoever has it can run the session, so the key is in the fragment, which no server gets. */
export function cohostUrl(code: string, secret: string): string {
  return `${window.location.origin}/paddle-stack?${HOST_QUERY}=${code}#key=${secret}`
}

/** The players' link without the protocol, short enough to read off a TV. */
export function shortJoinLink(code: string): string {
  return `${window.location.host}/paddle-stack/live/${code}`
}
