import { contactAnchor, hero } from '../../config/site'
import { usePublicVenues } from '../venues/hooks'

/** How many venues the "On Plotline now" line names. */
const NAMED = 3

/** The first screen: the court photo, one line of promise, and two ways on. The venue names come from the live feed. */
export function Hero() {
  const venues = usePublicVenues()
  const named = (venues.data ?? []).slice(0, NAMED)
  const { photo } = hero

  return (
    <section className="hp-hero hp-dark">
      <picture className="hp-hero-photo">
        <source media="(max-width: 820px)" srcSet={photo.phone.src} width={photo.phone.width} height={photo.phone.height} />
        <img src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} loading="eager" fetchPriority="high" decoding="async" />
      </picture>
      <div className="hp-hero-shade" aria-hidden="true" />
      <div className="hp-hero-in">
        <div className="hp-hero-text">
          <h1>{hero.title}</h1>
          <p className="hp-hero-lead">{hero.lead}</p>
          <div className="hp-hero-ctas">
            <a className="hp-btn hp-btn-sage" href={contactAnchor}>
              {hero.primaryCta}
            </a>
            <a className="hp-hero-player" href="#venues">
              {hero.playerLink}
            </a>
          </div>
          {named.length > 0 && (
            <p className="hp-hero-now">
              {hero.nowOn}{' '}
              {named.map((v, i) => (
                <span key={v.slug}>
                  {i > 0 && (i === named.length - 1 ? ' and ' : ', ')}
                  <b>{v.name}</b>
                </span>
              ))}
              .
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
