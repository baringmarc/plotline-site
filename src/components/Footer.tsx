import { Link } from 'react-router-dom'
import { footer, reviews, site, stackLink } from '../config/site'

/** The same on every page. */
export function Footer() {
  return (
    <footer className="hp-foot hp-dark">
      <div className="hp-foot-in">
        <div className="hp-foot-brand">
          <img src="/logo.svg" alt="" width={34} height={34} />
          <p>
            <b>{site.name}</b>
            {site.slogan}
          </p>
        </div>
        <nav aria-label={footer.label}>
          <a href="/#faq">{footer.faq}</a>
          <Link to={stackLink.href}>{stackLink.label}</Link>
          <Link to={reviews.link.href}>{reviews.link.label}</Link>
          <Link to="/terms">{footer.terms}</Link>
          <Link to="/privacy">{footer.privacy}</Link>
          {site.facebookUrl && (
            <a href={site.facebookUrl} target="_blank" rel="noreferrer">
              {footer.facebook}
            </a>
          )}
          <a href={`mailto:${site.supportEmail}`}>{footer.email}</a>
        </nav>
      </div>
    </footer>
  )
}
