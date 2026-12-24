import { useRef, useState, type KeyboardEvent } from 'react'
import { adminDemo, adminTour, adminTourHead } from '../../config/site'
import { nextTab } from './tabKeys'

/** The owner's side: seven admin pages, one tab each, with real screenshots, or the demo video in their place. */
export function AdminTour() {
  const [active, setActive] = useState(0)
  const [watching, setWatching] = useState(false)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  const pick = (i: number) => {
    setActive(i)
    setWatching(false)
  }

  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const next = nextTab(e.key, i, adminTour.length - 1)
    if (next === null) return
    e.preventDefault()
    pick(next)
    tabs.current[next]?.focus()
  }

  return (
    <section className="hp-sec hp-tour hp-dark" id="tour">
      <div className="hp-in">
        <div className="hp-tour-side">
          <h2>{adminTourHead.title}</h2>
          <div className="hp-tour-tabs" role="tablist" aria-label={adminTourHead.tabsLabel}>
            {adminTour.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => {
                  tabs.current[i] = el
                }}
                type="button"
                role="tab"
                id={`admin-tab-${t.id}`}
                aria-selected={i === active}
                aria-controls={`admin-panel-${t.id}`}
                tabIndex={i === active ? 0 : -1}
                onClick={() => pick(i)}
                onKeyDown={(e) => onKeyDown(e, i)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="hp-tour-stage">
          {adminTour.map((t, i) => {
            const demo = watching && i === active
            return (
              <div
                key={t.id}
                role="tabpanel"
                id={`admin-panel-${t.id}`}
                aria-labelledby={`admin-tab-${t.id}`}
                hidden={i !== active}
              >
                {demo ? (
                  <DemoVideo />
                ) : (
                  <div className={t.phone ? 'hp-shots hp-shots-two' : 'hp-shots'}>
                    <img {...t.shot} loading={i === 0 ? 'eager' : 'lazy'} decoding="async" />
                    {t.phone && <img className="hp-shot-phone" {...t.phone} loading="lazy" decoding="async" />}
                  </div>
                )}
                <div className="hp-tour-words">
                  <p>
                    <b>{demo ? adminDemo.title : t.title}</b> {demo ? adminDemo.caption : t.body}
                  </p>
                  <button type="button" className="hp-btn hp-btn-sm hp-btn-cream" onClick={() => setWatching(!demo)}>
                    {demo ? (
                      adminDemo.back
                    ) : (
                      <>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M7 4l13 8-13 8z" />
                        </svg>
                        {adminDemo.watch}
                      </>
                    )}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

/** The silent admin video. It exists only once asked for, so nothing of it loads before; the captions are in the picture. */
function DemoVideo() {
  return (
    <video
      className="hp-tour-video"
      controls
      autoPlay
      muted
      playsInline
      width={adminDemo.width}
      height={adminDemo.height}
      poster={adminDemo.poster}
      aria-label={adminDemo.label}
    >
      {adminDemo.sources.map((s) => (
        <source key={s.src} src={s.src} type={s.type} />
      ))}
      <track kind="captions" src={adminDemo.captions.src} srcLang={adminDemo.captions.srclang} label={adminDemo.captions.label} />
      {adminDemo.fallback}
    </video>
  )
}
