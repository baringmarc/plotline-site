import { useEffect, useState } from 'react'
import { contactAnchor, messageLink, nav, site } from '../config/site'

const isField = (el: EventTarget | null) => el instanceof Element && el.matches('input, select, textarea')

/**
 * The phone's bar at the bottom of the homepage: the form, or a message. It makes way while someone types, when the
 * keyboard leaves little room. Hidden on wider screens (home.css).
 */
export function HomeBar() {
  const [typing, setTyping] = useState(false)

  useEffect(() => {
    const onIn = (e: FocusEvent) => setTyping(isField(e.target))
    const onOut = (e: FocusEvent) => setTyping(isField(e.relatedTarget))
    document.addEventListener('focusin', onIn)
    document.addEventListener('focusout', onOut)
    return () => {
      document.removeEventListener('focusin', onIn)
      document.removeEventListener('focusout', onOut)
    }
  }, [])

  return (
    <div className="hp-bar hp-dark" hidden={typing}>
      <a className="hp-btn hp-btn-sage" href={contactAnchor}>
        {nav.cta}
      </a>
      <a
        className="hp-btn hp-btn-line"
        href={messageLink}
        {...(site.messengerUrl ? { target: '_blank', rel: 'noreferrer' } : {})}
      >
        {nav.messenger}
      </a>
    </div>
  )
}
