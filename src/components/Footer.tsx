import { Link } from 'react-router-dom'
import { reviews, site, stackLink } from '../config/site'

export function Footer() {
  return (
    <footer className="foot">
      <div className="in">
        <span>
          © {new Date().getFullYear()} {site.name} · {site.slogan}
        </span>
        <span>
          <Link to={stackLink.href}>{stackLink.label}</Link>
          <Link to={reviews.link.href}>{reviews.link.label}</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/privacy">Privacy</Link>
          {site.facebookUrl && (
            <a href={site.facebookUrl} target="_blank" rel="noreferrer">
              Facebook
            </a>
          )}
          <a href={`mailto:${site.supportEmail}`}>Email us</a>
        </span>
      </div>
    </footer>
  )
}
