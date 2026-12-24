import { useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { contactAnchor, site, stackLink, venues as t } from '../../config/site'
import { venuePhotos } from '../../config/venuePhotos'
import { useVenueDraft } from '../landing/draft'
import { Reviews } from '../reviews/Reviews'
import type { PublicVenue } from './api'
import { usePublicVenues } from './hooks'

/** Cards beside the large one, cards in a full row, and how many of them show before "Show all". */
const BESIDE = 2
const ROW = 3
const FIRST = 6

/** The width of each of `n` cards on a 12-column grid: rows of three, and a last row that fills up. */
function spans(n: number): number[] {
  const left = n % ROW
  return Array.from({ length: n }, (_, i) => (i < n - left ? 12 / ROW : 12 / left))
}

/**
 * Venues that book on Plotline, from `public_venues`, then the demo venue and the visitor's own. While the feed loads
 * there are placeholders; when it fails or is empty, the demo and the visitor's own are all there is: never an error.
 */
export function VenuesSection() {
  const feed = usePublicVenues()
  const [all, setAll] = useState(false)
  const grid = useRef<HTMLDivElement>(null)
  const live = feed.data ?? []
  const large = live.find((v) => venuePhotos[v.slug]?.photo)
  const ordered = large ? [large, ...live.filter((v) => v !== large)] : live
  const shown = all ? ordered : ordered.slice(0, FIRST)
  const small = large ? shown.slice(1) : shown
  const beside = large ? small.slice(0, BESIDE) : []
  const rest = small.slice(beside.length)
  const restSpans = spans(rest.length)
  // Without two venues beside the large card, the last two cards fill up its side.
  const room = large ? BESIDE - beside.length : 0

  // The button goes away with the focus on it: the first venue it brought in takes over.
  const showAll = () => {
    flushSync(() => setAll(true))
    grid.current?.querySelectorAll<HTMLElement>('.hp-venue-large, .hp-venue')[FIRST]?.focus()
  }

  return (
    <section className="hp-sec hp-venues" id="venues">
      <div className="hp-in">
        <div className="hp-venues-head">
          <h2 className="hp-h2">{live.length > 0 || feed.isPending ? t.title : t.titleDemo}</h2>
          <p className="hp-lead">{live.length > 0 || feed.isPending ? t.lead : t.leadDemo}</p>
        </div>

        <div className="hp-venue-grid" ref={grid}>
          {feed.isPending && (
            <div className="hp-venue-wait" role="status" aria-label={t.loading}>
              <span />
              <span />
              <span />
            </div>
          )}
          {large && <LargeCard venue={large} />}
          {[...beside, ...rest].map((v, i) => (
            <VenueCard
              key={v.slug}
              venue={v}
              span={i < beside.length ? 5 : restSpans[i - beside.length]}
              last={i === small.length - 1 && small.length % 2 === 1}
            />
          ))}
          {ordered.length > shown.length && (
            <button type="button" className="hp-btn hp-btn-edge hp-venue-all" onClick={showAll}>
              {t.showAll(ordered.length)}
            </button>
          )}
          <div className="hp-venue-demo" style={span(room > 0 ? 5 : 7)}>
            <div>
              <h3>{t.demo.title}</h3>
              <p>{t.demo.body}</p>
            </div>
            <a className="hp-btn hp-btn-sm hp-btn-brown" href={site.demoUrl} target="_blank" rel="noreferrer">
              {t.demo.open}
            </a>
          </div>
          <NextCard span={room === 1 ? 12 : 5} />
        </div>

        <Reviews />

        <p className="hp-venue-stack">
          {t.stack.lead} <a href={stackLink.href}>{t.stack.link}</a> {t.stack.note}
        </p>
      </div>
    </section>
  )
}

const span = (n: number) => ({ '--span': n }) as CSSProperties

function LargeCard({ venue }: { venue: PublicVenue }) {
  const photo = venuePhotos[venue.slug]!.photo!
  return (
    <a className="hp-venue-large" href={venue.url} target="_blank" rel="noreferrer">
      <img {...photo} loading="lazy" decoding="async" />
      <span className="hp-venue-plate">
        <span>
          <b>{venue.name}</b>
          {venue.city && <small>{venue.city}</small>}
        </span>
        <span className="hp-btn hp-btn-sm hp-btn-sage">{t.book}</span>
      </span>
    </a>
  )
}

/** `last`: the odd one out where the cards stand in pairs. */
function VenueCard({ venue, span: n, last }: { venue: PublicVenue; span: number; last: boolean }) {
  // The feed's picture is a photo, which fills its square; a logo of ours fits inside it.
  const own = venue.logoUrl ? undefined : venuePhotos[venue.slug]?.logo
  const picture = venue.logoUrl ?? own
  const look = ['hp-venue', n === 12 / ROW && 'hp-venue-small', last && 'hp-venue-last'].filter(Boolean).join(' ')
  return (
    <a className={look} style={span(n)} href={venue.url} target="_blank" rel="noreferrer">
      <span className="hp-venue-logo" aria-hidden="true">
        {picture ? (
          <img className={own && 'hp-venue-own'} src={picture} alt="" width={124} height={124} loading="lazy" decoding="async" />
        ) : (
          venue.name.charAt(0).toUpperCase()
        )}
      </span>
      <span className="hp-venue-words">
        <b>{venue.name}</b>
        {venue.city && <small>{venue.city}</small>}
        <span>{t.book}</span>
      </span>
    </a>
  )
}

/** The place kept for the visitor's own venue: back to the form, wherever they left it. */
function NextCard({ span: n }: { span: number }) {
  const { fields, step, sent } = useVenueDraft()
  return (
    <a className="hp-venue-next" style={span(n)} href={contactAnchor}>
      <b>{t.next.title(fields.venueName.trim() || t.next.sample)}</b>
      <span>{sent ? t.next.sent : t.next.steps[step - 1]}</span>
    </a>
  )
}
