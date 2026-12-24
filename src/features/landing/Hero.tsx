import { contactAnchor, hero } from '../../config/site'
import { turnstileSiteKey } from '../../lib/turnstile'
import { VenueForm } from '../contact/VenueForm'

/** The first screen: the court photo, one line of promise, two ways on, and the form. */
export function Hero() {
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
        </div>
        <div className="hp-hero-card" id="contact">
          <VenueForm place="hero" siteKey={turnstileSiteKey} />
        </div>
      </div>
    </section>
  )
}
