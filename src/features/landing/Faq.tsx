import { useRef, useState, type KeyboardEvent } from 'react'
import { faqGroups, faqHead, messageLink, site } from '../../config/site'
import { nextTab } from './tabKeys'

/** What owners ask, in three tabs. Every question is in the page; the tabs only choose which ones show. */
export function Faq() {
  const [active, setActive] = useState(0)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  const onKeyDown = (e: KeyboardEvent, i: number) => {
    // the tabs stand side by side: Up and Down stay the page's own
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return
    const next = nextTab(e.key, i, faqGroups.length - 1)
    if (next === null) return
    e.preventDefault()
    setActive(next)
    tabs.current[next]?.focus()
  }

  return (
    <section className="hp-sec hp-faq" id="faq">
      <div className="hp-in">
        <div className="hp-faq-head">
          <h2 className="hp-h2">{faqHead.title}</h2>
          <p>
            {faqHead.lead}{' '}
            <a href={messageLink} {...(site.messengerUrl ? { target: '_blank', rel: 'noreferrer' } : {})}>
              {faqHead.leadLink}
            </a>
          </p>
        </div>
        <div>
          <div className="hp-faq-tabs" role="tablist" aria-label={faqHead.tabsLabel}>
            {faqGroups.map((g, i) => (
              <button
                key={g.id}
                ref={(el) => {
                  tabs.current[i] = el
                }}
                type="button"
                role="tab"
                className="hp-pill"
                id={`faq-tab-${g.id}`}
                aria-selected={i === active}
                aria-controls={`faq-panel-${g.id}`}
                tabIndex={i === active ? 0 : -1}
                onClick={() => setActive(i)}
                onKeyDown={(e) => onKeyDown(e, i)}
              >
                {g.label}
              </button>
            ))}
          </div>
          {faqGroups.map((g, i) => (
            <div key={g.id} role="tabpanel" id={`faq-panel-${g.id}`} aria-labelledby={`faq-tab-${g.id}`} hidden={i !== active}>
              {g.items.map((f) => (
                <details key={f.q}>
                  <summary>
                    {f.q}
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
