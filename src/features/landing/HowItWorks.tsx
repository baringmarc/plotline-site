import type { CSSProperties } from 'react'
import { howItWorks, peso, site } from '../../config/site'
import { courtCount, useVenueDraft, venueSlug } from './draft'

const Tick = () => (
  <svg className="hp-tick" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
)

/**
 * The four steps, drawn on a pickleball court: ours on the left of the net and the venue's launch on the right (on a
 * phone the court stands upright). What the visitor types in the form shows up on it.
 */
export function HowItWorks() {
  const { fields } = useVenueDraft()
  const t = howItWorks
  const name = fields.venueName.trim()
  const shown = name || t.sample.name
  const host = `${venueSlug(name)}.${site.domain}`
  const courts = courtCount(fields.courts)

  return (
    <section className="hp-sec hp-how hp-dark" id="start">
      <div className="hp-in">
        <div className="hp-how-head">
          <h2 className="hp-h2">{t.title}</h2>
          <p className="hp-lead">{t.lead}</p>
        </div>
        <div className={name ? 'hp-court hp-court-live' : 'hp-court'}>
          {/* role: Safari drops the list from an <ol> laid out with display: contents */}
          <ol role="list">
            {t.steps.map((s, i) => (
              <li key={s.title} style={{ '--box': `s${i + 1}` } as CSSProperties}>
                <h3>
                  {/* read out: the list has no markers of its own */}
                  <span className="hp-num">{i + 1}</span> {s.title}
                </h3>
                <p>{s.body}</p>
                {i === 0 && (
                  <div className="hp-court-card">
                    <small>{t.sample.nameLabel}</small>
                    <b className="hp-cut">{shown}</b>
                    {/* a long city is cut short, the number of courts never */}
                    <span className="hp-court-place">
                      <span>
                        <span className="hp-cut">{fields.location.trim() || t.sample.city}</span> ·{' '}
                      </span>
                      <span>{courts > 0 ? t.courts(courts) : t.sample.courts}</span>
                    </span>
                  </div>
                )}
                {i === 1 && (
                  <div className="hp-court-card hp-court-page" aria-hidden="true">
                    <span className="hp-court-url hp-cut">{host}</span>
                    <span className="hp-court-photos">
                      {t.photos.map((src) => (
                        <img key={src} src={src} alt="" loading="lazy" decoding="async" />
                      ))}
                    </span>
                    <b className="hp-cut">{shown}</b>
                    <span className="hp-court-slots">
                      {[0, 1, 2, 3].map((n) => (
                        <span key={n} className={n === 1 ? 'hp-slot-off' : undefined}>
                          {n === 1 ? t.sample.booked : peso(t.sample.rate)}
                        </span>
                      ))}
                    </span>
                  </div>
                )}
                {i === 2 && (
                  <ul>
                    {t.checks.map((c) => (
                      <li key={c}>
                        <Tick />
                        {c}
                      </li>
                    ))}
                  </ul>
                )}
                {i === 3 && (
                  <div className="hp-court-card hp-court-link">
                    <img src="/demo/qr.svg" alt="" width={92} height={92} loading="lazy" />
                    <span>
                      <b>
                        {venueSlug(name)}
                        <wbr />.{site.domain}
                      </b>
                      <small>{t.linkNote}</small>
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ol>
          <div className="hp-kitchen" aria-hidden="true">
            <span className="hp-net" />
            <svg className="hp-arc" viewBox="0 0 100 100" preserveAspectRatio="none">
              <path d="M10 82 Q 42 8 88 18" />
            </svg>
            <svg className="hp-ball" viewBox="0 0 34 34">
              <circle cx="17" cy="17" r="16" />
              <path d="M17 6.500v.01M17 14.800v.01M17 23.500v.01M9.600 10.800v.01M24.400 10.800v.01M9.600 19.200v.01M24.400 19.200v.01" />
            </svg>
            <span className="hp-kitchen-a">{t.kitchen[0]}</span>
            <span className="hp-kitchen-b">{t.kitchen[1]}</span>
          </div>
        </div>
      </div>
    </section>
  )
}
