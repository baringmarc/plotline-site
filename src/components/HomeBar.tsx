import { useEffect, useState } from 'react'
import { contactAnchor, messageLink, nav, site } from '../config/site'

/**
 * How long the bar waits to come back. Pressing a form's button takes the focus off its field first: back at once, the
 * bar would land under the finger and take the tap.
 */
const BACK_AFTER = 400

const isField = (el: EventTarget | null) => el instanceof Element && el.matches('input, select, textarea')

/**
 * The phone's bar at the bottom of the homepage: the form, or a message. It makes way while someone types, when the
 * keyboard leaves little room. Hidden on wider screens (home.css).
 */
export function HomeBar() {
  const [typing, setTyping] = useState(false)

  useEffect(() => {
    let back: number | undefined
    const onMove = (e: FocusEvent) => {
      window.clearTimeout(back)
      if (e.type === 'focusin' && isField(e.target)) return setTyping(true)
      // Also when something else gets the focus: Firefox and Safari don't say that a removed field lost it.
      back = window.setTimeout(() => setTyping(false), BACK_AFTER)
    }
    document.addEventListener('focusin', onMove)
    document.addEventListener('focusout', onMove)
    return () => {
      window.clearTimeout(back)
      document.removeEventListener('focusin', onMove)
      document.removeEventListener('focusout', onMove)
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
