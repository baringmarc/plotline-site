import { VenueForm } from '../contact/VenueForm'
import { closing, messageLink, site } from '../../config/site'
import { turnstileSiteKey } from '../../lib/turnstile'
import { useVenueDraft } from './draft'

/** The last band: the same form again, for whoever read to the end. */
export function ClosingBand() {
  const { fields, sent } = useVenueDraft()
  const name = fields.venueName.trim()
  return (
    <section className="hp-sec hp-close hp-dark" id="final">
      <div className="hp-close-box">
        <div className="hp-close-text">
          <h2 className="hp-h2">{name ? closing.titleNamed(name) : closing.title}</h2>
          {!sent && <p>{name ? closing.bodyNamed : closing.body}</p>}
          <a className="hp-btn hp-btn-line" href={messageLink} {...(site.messengerUrl ? { target: '_blank', rel: 'noreferrer' } : {})}>
            {closing.message}
          </a>
        </div>
        <VenueForm place="close" siteKey={turnstileSiteKey} />
      </div>
    </section>
  )
}
