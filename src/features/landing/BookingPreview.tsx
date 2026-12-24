import type { CSSProperties, ReactNode } from 'react'
import { bookingPreview, peso, pricing, site } from '../../config/site'
import { courtCount, useVenueDraft, venueSlug } from './draft'
import { previewGrid } from './previewData'
import { rateExample } from './rateExample'

/** Amenity and page icons, drawn on a 24px grid. */
const ICONS = {
  pin: 'M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 0 1 16 0zM12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  parking: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 17V7h4a3 3 0 0 1 0 6H9',
  lights: 'M9 18h6M10 22h4M15 14c.2-1 .7-1.7 1.5-2.5A5.5 5.5 0 1 0 7.5 11.5c.8.8 1.3 1.5 1.5 2.5',
  shower: 'M4 20V7a4 4 0 0 1 8 0M8 11a4 4 0 0 1 8 0M10 15v.01M14 15v.01M12 18v.01M16 18v.01',
  wifi: 'M12 20h.01M2 8.8a15 15 0 0 1 20 0M5 12.9a10 10 0 0 1 14 0M8.5 16.4a5 5 0 0 1 7 0',
  copy: 'M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM4 16c-1 0-2-1-2-2V4c0-1 1-2 2-2h10c1 0 2 1 2 2',
}
const Icon = ({ d }: { d: string }) => (
  <svg className="hp-icon" viewBox="0 0 24 24">
    <path d={d} />
  </svg>
)

/** Everything in the drawing but its scrolling grid is one picture to a screen reader: `alt` says what it shows. */
const Drawn = ({ className, children }: { className: string; children: ReactNode }) => (
  <div className={className} aria-hidden="true">
    {children}
  </div>
)

/**
 * The visitor's own venue on Plotline: the booking page as court-booking-system draws it, in a browser window, and the
 * payment screen on a phone, both in the name, town and number of courts typed in the form.
 */
export function BookingPreview() {
  const { fields } = useVenueDraft()
  const t = bookingPreview
  const typed = fields.venueName.trim()
  const name = typed || t.sample.name
  const grid = previewGrid(courtCount(fields.courts))
  const sum = rateExample(t.sample.rate, t.sample.hours, pricing.bookingFee)
  const total = peso(sum.playerPays)

  return (
    <section className="hp-sec hp-page" id="players">
      <div className="hp-in">
        <div className="hp-page-head">
          <h2 className="hp-h2">{t.title(typed)}</h2>
          <p className="hp-lead">{t.lead}</p>
        </div>

        <div className="hp-stage">
          <p className="sr-only">{t.alt(name, grid.courts, grid.picked + 1, total)}</p>
          <div className="hp-window hp-paper">
            <Drawn className="hp-window-top">
              <span className="hp-dots">
                <i />
                <i />
                <i />
              </span>
              <span className="hp-window-url hp-cut">
                {venueSlug(typed)}.{site.domain}
              </span>
            </Drawn>
            <Drawn className="hp-window-nav">
              <b className="hp-cut">{name}</b>
              <span>{t.page.book}</span>
              <i>{t.page.logIn}</i>
            </Drawn>
            <div className="hp-window-body">
              <Drawn className="hp-mosaic">
                {t.photos.map((p) => (
                  <img key={p.src} src={p.src} alt="" width={p.width} height={p.height} loading="lazy" decoding="async" />
                ))}
              </Drawn>
              <Drawn className="hp-about">
                <b>{name}</b>
                <p>
                  <span>
                    <Icon d={ICONS.pin} />
                    <u>{fields.location.trim() || t.sample.city}</u>
                  </span>
                  <span className="hp-open">{t.page.openNow}</span>
                </p>
                <ul>
                  {t.page.amenities.map((a) => (
                    <li key={a.label}>
                      <Icon d={ICONS[a.icon]} />
                      {a.label}
                    </li>
                  ))}
                </ul>
              </Drawn>
              <Drawn className="hp-sports">
                <b>{t.page.bookCourt}</b>
                {t.page.sports(grid.courts).map((s) => (
                  <div key={s.name}>
                    <strong>{s.name}</strong>
                    {s.detail}
                    <em>{s.next}</em>
                  </div>
                ))}
              </Drawn>
              <Drawn className="hp-days">
                {t.page.days.map((d, i) => (
                  <span key={d.date}>
                    {d.day}
                    <b>{d.date}</b>
                    <small>{grid.days[i] ? t.page.slots(grid.days[i]) : t.page.full}</small>
                  </span>
                ))}
              </Drawn>
              <div className="hp-grid-box" role="region" aria-label={t.gridLabel} tabIndex={0}>
                <Drawn className="hp-grid">
                  <div style={{ '--courts': grid.drawn } as CSSProperties}>
                    <span />
                    {grid.free.map((n, c) => (
                      <span key={c} className="hp-grid-court">
                        <b className="hp-cut">{t.page.court(c + 1)}</b>
                        <small>{t.page.slots(n)}</small>
                      </span>
                    ))}
                    {grid.rows.map((row, r) => [
                      <span key={t.page.hours[r].from} className="hp-grid-hour">
                        <b>{t.page.hours[r].from}</b>
                        {t.page.hours[r].to}
                      </span>,
                      ...row.map((cell, c) => (
                        <span key={`${r}-${c}`} className={`hp-cell hp-cell-${cell}`}>
                          {cell === 'booked' ? t.page.booked : peso(t.sample.rate)}
                        </span>
                      )),
                    ])}
                  </div>
                </Drawn>
              </div>
              <Drawn className="hp-pick">
                <span>
                  <b>{t.page.pickedDay}</b> {t.page.pickedHours}
                </span>
                <span className="hp-pick-slot">
                  <b>{t.page.court(grid.picked + 1)}</b> {t.page.pickedTime}
                </span>
                <span className="hp-pick-sum">
                  <b>{total}</b>
                  {t.includesFee}
                </span>
                <i>{t.page.continue}</i>
              </Drawn>
            </div>
          </div>

          <Drawn className="hp-phone">
            <div className="hp-phone-screen hp-paper">
              <b className="hp-phone-title">{t.pay.title}</b>
              <p>
                <b>{t.pay.states[0]}</b> → {t.pay.states[1]} → {t.pay.states[2]}
              </p>
              <div className="hp-pay">
                <b className="hp-pay-held">{t.pay.held}</b>
                <span className="hp-pay-timer">
                  {t.pay.within} <b>{t.pay.timer}</b>
                </span>
                <div className="hp-pay-due">
                  <span>
                    {t.pay.due}
                    <b>{total}</b>
                  </span>
                  <i>
                    <Icon d={ICONS.copy} />
                  </i>
                </div>
                <b className="hp-pay-choose">{t.pay.choose}</b>
                <ul>
                  {t.pay.accounts.map((a, i) => (
                    <li key={a}>
                      <span>
                        <b>{a}</b>
                        {i === 0 && <small className="hp-cut">{name}</small>}
                      </span>
                      {i === 0 && (
                        <figure>
                          <img src="/demo/qr.svg" alt="" width={124} height={124} loading="lazy" />
                          <figcaption>{t.pay.qrNote}</figcaption>
                        </figure>
                      )}
                    </li>
                  ))}
                </ul>
                <i className="hp-pay-go">{t.pay.submit}</i>
              </div>
            </div>
          </Drawn>
        </div>

        <div className="hp-facts">
          {t.facts.map((f) => (
            <p key={f.title}>
              <b>{f.title}</b>
              <span>{f.body}</span>
            </p>
          ))}
          <a className="hp-btn hp-btn-strong" href={site.demoUrl} target="_blank" rel="noreferrer">
            {t.demo}
          </a>
        </div>
      </div>
    </section>
  )
}
