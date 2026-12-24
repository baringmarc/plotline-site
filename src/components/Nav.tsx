import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { contactAnchor, messageLink, nav, navLinks, site } from '../config/site'

/** A page (`/paddle-stack`) rather than a landing-page anchor (`#faq`). */
const isRoute = (href: string) => href.startsWith('/')

/**
 * The site's header. Over the photo on the homepage, where it scrolls away with it; a sticky bar everywhere else.
 * On narrow screens the links fold into a menu, and on a phone the two buttons too.
 */
export function Nav() {
  const over = useLocation().pathname === '/'
  const [open, setOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const close = () => setOpen(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      menuButton.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className={['nav', over && 'hp-over', open && 'open'].filter(Boolean).join(' ')}>
      <div className="in">
        <Link className="logo" to="/" onClick={close}>
          <img src="/logo.svg" alt="" />
          <span>
            {site.name} {site.nameSuffix && <b>{site.nameSuffix}</b>}
          </span>
        </Link>
        <nav className="navlinks" aria-label="Main">
          {navLinks.map((l) =>
            isRoute(l.href) ? (
              <Link key={l.href} className="l" to={l.href}>
                {l.label}
              </Link>
            ) : (
              <a key={l.href} className="l" href={`/${l.href}`}>
                {l.label}
              </a>
            ),
          )}
          <span className="hp-navbtns">
            <a className="hp-btn hp-btn-sm hp-btn-line" href={site.demoUrl} target="_blank" rel="noreferrer">
              {nav.demo}
            </a>
            <a className="hp-btn hp-btn-sm hp-btn-sage" href={`/${contactAnchor}`}>
              {nav.cta}
            </a>
          </span>
          <button
            ref={menuButton}
            type="button"
            className="menubtn"
            aria-label="Menu"
            aria-expanded={open}
            aria-controls="menupanel"
            onClick={() => setOpen((o) => !o)}
          >
            <span />
          </button>
        </nav>
      </div>
      <div className="menupanel" id="menupanel">
        {navLinks.map((l) =>
          isRoute(l.href) ? (
            <Link key={l.href} to={l.href} onClick={close}>
              {l.label}
            </Link>
          ) : (
            <a key={l.href} href={`/${l.href}`} onClick={close}>
              {l.label}
            </a>
          ),
        )}
        <a href={site.demoUrl} target="_blank" rel="noreferrer" onClick={close}>
          {nav.demo}
        </a>
        <a href={`/${contactAnchor}`} onClick={close}>
          {nav.cta}
        </a>
        {/* a new tab only for Messenger; the email fallback opens the mail app */}
        <a
          href={messageLink}
          {...(site.messengerUrl ? { target: '_blank', rel: 'noreferrer' } : {})}
          onClick={close}
        >
          {nav.messenger}
        </a>
      </div>
    </header>
  )
}
