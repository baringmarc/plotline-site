import { useEffect, useRef, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Turnstile } from '../../components/Turnstile'
import { contact, messageLink, site } from '../../config/site'
import { useVenueDraft, type FormPlace, type VenueFields } from '../landing/draft'
import { useSendContact } from './hooks'

const newTab = site.messengerUrl ? { target: '_blank', rel: 'noreferrer' } : {}

/** A long name in smaller type, so more of it stays in view. */
function nameSize(name: string): string {
  const n = name.trim().length
  return n <= 14 ? 'hp-name' : n <= 20 ? 'hp-name hp-name-m' : n <= 28 ? 'hp-name hp-name-s' : 'hp-name hp-name-xs'
}

/**
 * The owner's form in two steps: the venue, then how to reach its owner. It stands in the hero and in the closing band;
 * both show one draft (VenueDraftProvider). `siteKey` empty: no human check is shown (the server decides).
 */
export function VenueForm({ place, siteKey }: { place: FormPlace; siteKey: string }) {
  const draft = useVenueDraft()
  const post = useSendContact()
  const { fields: f, set, step, sent } = draft
  const t = contact.fields
  // The form in use shows the messages and runs the human check; its twin keeps the check's room, so nothing moves under a click.
  const inPlace = draft.place === place
  // The hero's form comes right under the page's h1, the closing band's under that band's h2.
  const Title = place === 'hero' ? 'h2' : 'h3'
  const venueName = useRef<HTMLInputElement>(null)
  const firstName = useRef<HTMLInputElement>(null)
  const thanks = useRef<HTMLHeadingElement>(null)
  // Focus follows the step only in the form that was used, never in its twin.
  const inUse = useRef(false)
  const acted = useRef(false)

  useEffect(() => {
    inUse.current = inPlace
  })
  useEffect(() => {
    if (!acted.current || !inUse.current) return
    acted.current = false
    const target = sent ? thanks : step === 2 ? firstName : venueName
    target.current?.focus()
  }, [step, sent])

  if (sent) {
    return (
      <div className="hp-form hp-paper" role="status">
        <span className="hp-sent" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <Title ref={thanks} tabIndex={-1}>
          {contact.thanksTitle}
        </Title>
        <p>{contact.thanksBody}</p>
        {site.bookCallUrl && (
          <a className="hp-btn hp-btn-sm hp-btn-brown" href={site.bookCallUrl} target="_blank" rel="noreferrer">
            {contact.bookCall}
          </a>
        )}
      </div>
    )
  }

  // Safari doesn't focus a clicked button, so using one counts as touching the form too.
  const act = () => {
    draft.touch(place)
    acted.current = true
  }
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    act()
    if (step === 1) draft.next()
    else draft.send(siteKey, post.mutateAsync)
  }
  const text = (key: Exclude<keyof VenueFields, 'consent'>) => ({
    value: f[key],
    onChange: (e: { target: { value: string } }) => set(key, e.target.value),
  })

  return (
    <form className="hp-form hp-paper" onSubmit={onSubmit} onFocus={() => draft.touch(place)} noValidate>
      <div className="hp-form-head">
        <Title>{step === 1 ? contact.stepOneTitle : contact.stepTwoTitle}</Title>
        <span>{contact.stepNote(step)}</span>
      </div>

      {step === 1 ? (
        <>
          <label className="hp-label">
            {t.venueName}
            <input ref={venueName} className={nameSize(f.venueName)} {...text('venueName')} maxLength={80} placeholder={t.venueNamePlaceholder} autoComplete="organization" required />
          </label>
          <div className="hp-form-place">
            <label className="hp-label">
              {t.location}
              <input {...text('location')} maxLength={120} placeholder={t.locationPlaceholder} required />
            </label>
            <label className="hp-label">
              {t.courts}
              <input inputMode="numeric" maxLength={3} placeholder={t.courtsPlaceholder} {...text('courts')} required />
            </label>
          </div>
        </>
      ) : (
        <>
          <div className="hp-form-two">
            <label className="hp-label">
              {t.firstName}
              <input ref={firstName} {...text('firstName')} autoComplete="given-name" required />
            </label>
            <label className="hp-label">
              {t.lastName}
              <input {...text('lastName')} autoComplete="family-name" required />
            </label>
          </div>
          <label className="hp-label">
            {t.phone}
            <input type="tel" inputMode="tel" placeholder={t.phonePlaceholder} {...text('phone')} autoComplete="tel" required />
          </label>
          <label className="hp-label">
            {t.email}
            <input type="email" inputMode="email" {...text('email')} autoComplete="email" required />
          </label>
          <label className="hp-label">
            <span>
              {t.facebook} <small>{t.optional}</small>
            </span>
            <input inputMode="url" maxLength={200} placeholder={t.facebookPlaceholder} {...text('facebook')} />
          </label>
          <label className="hp-consent">
            <input type="checkbox" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} />
            <span>
              {contact.consentBefore}{' '}
              {/* a new tab: leaving the page would lose what's typed */}
              <Link to="/privacy" target="_blank">
                {contact.consentLink}
              </Link>
              .
            </span>
          </label>
          {siteKey && !inPlace && <div className="turnstile" />}
          {siteKey && inPlace && !draft.checkFailed && (
            <Turnstile
              siteKey={siteKey}
              theme="light"
              onToken={draft.setToken}
              resetSignal={draft.resetSignal}
              onLoadError={() => draft.setCheckFailed(true)}
            />
          )}
          {draft.checkFailed && inPlace && (
            <p className="err" role="alert">
              {contact.turnstileFailed} <a href={messageLink} {...newTab}>{contact.messageUs}</a>
            </p>
          )}
        </>
      )}

      {/* Honeypot: off-screen and skipped by keyboard and password managers. */}
      <div className="hp-trap" aria-hidden="true">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" data-lpignore="true" data-1p-ignore {...text('website')} />
        </label>
      </div>

      {draft.error && inPlace && (
        <p className="err" role="alert">
          {draft.error}
        </p>
      )}

      {step === 1 ? (
        <>
          <div className="hp-form-go">
            <button className="hp-btn hp-btn-sm hp-btn-brown" type="submit">
              {contact.continue}
            </button>
            <span>
              {contact.or} <a href={messageLink} {...newTab}>{contact.messageInstead}</a>
            </span>
          </div>
          <p className="hp-form-note">{contact.note}</p>
        </>
      ) : (
        <div className="hp-form-go">
          <button className="hp-btn hp-btn-sm hp-btn-brown" type="submit" disabled={draft.sending}>
            {draft.sending ? contact.sending : contact.submit}
          </button>
          <button
            className="hp-textbtn"
            type="button"
            onClick={() => {
              act()
              draft.back()
            }}
          >
            {contact.back}
          </button>
        </div>
      )}
    </form>
  )
}
