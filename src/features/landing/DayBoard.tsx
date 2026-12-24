import { Fragment, useEffect, useRef, useState, type CSSProperties } from 'react'
import { dayBoard, peso, pricing } from '../../config/site'
import { CLOSES, hourLabel, hourRange, OPENS, openSlots, proofsToReview } from './sampleDay'
import { useVenueDraft } from './draft'

type View = 'before' | 'with'

/** Where the evening fills up: a board that shows only part of the day starts here, on a block's edge. */
const EVENING = 16
const HOURS = CLOSES - OPENS

/** One sample day by court, as the group chat knows it and as Plotline shows it. */
export function DayBoard() {
  const { fields } = useVenueDraft()
  const [view, setView] = useState<View>('with')
  const scroller = useRef<HTMLDivElement>(null)
  const t = dayBoard
  const day = t.days[view]
  const proofs = proofsToReview(t.days.with, pricing.bookingFee)

  useEffect(() => {
    const box = scroller.current
    const lane = box?.querySelector<HTMLElement>('.hp-lane')
    if (!box || !lane) return
    const hour = lane.offsetWidth / HOURS
    // Where all but an hour or two of the day is in view, it starts at its start.
    if (box.scrollWidth - box.clientWidth > 2 * hour) box.scrollLeft = hour * (EVENING - OPENS)
  }, [])

  return (
    <section className="hp-sec hp-day hp-dark" id="features">
      <div className="hp-in">
        <div className="hp-day-head">
          <h2 className="hp-h2">{t.title}</h2>
          <p className="hp-lead">{t.lead}</p>
        </div>

        <div className="hp-board">
          <div className="hp-board-top">
            <div>
              <h3>{t.heading(fields.venueName.trim() || t.sampleName)}</h3>
              <p aria-live="polite">{t.notes[view]}</p>
            </div>
            <div className="hp-switch" role="group" aria-label={t.switchLabel}>
              {(['before', 'with'] as const).map((v) => (
                <button key={v} type="button" aria-pressed={v === view} onClick={() => setView(v)}>
                  {t.views[v]}
                </button>
              ))}
            </div>
          </div>

          <div className="hp-board-scroll" ref={scroller} role="region" aria-label={t.boardLabel} tabIndex={0}>
            <div className="hp-board-wide">
              <div className="hp-board-hours" aria-hidden="true">
                <span />
                <div>
                  {Array.from({ length: HOURS / 2 }, (_, i) => (
                    <span key={i}>{hourLabel(OPENS + i * 2)}</span>
                  ))}
                </div>
              </div>
              <ul>
                {day.map((c) => (
                  <li key={c.court}>
                    <b>{c.court}</b>
                    <ul className="hp-lane">
                      {c.blocks.map((b) => (
                        <li
                          key={b.start}
                          className={`hp-block hp-block-${b.status}${b.hours === 1 ? ' hp-block-short' : ''}`}
                          style={{ '--from': b.start - OPENS + 1, '--hours': b.hours } as CSSProperties}
                        >
                          <span className="sr-only">{hourRange(b.start, b.start + b.hours)}: </span>
                          <b className="hp-cut">{b.who}</b>
                          <span className="hp-cut">{b.note}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {view === 'with' ? (
            <>
              <ul className="hp-legend" aria-label={t.legendLabel}>
                {t.legend.map((l) => (
                  <li key={l.status}>
                    <i className={`hp-block-${l.status}`} aria-hidden="true" />
                    {l.label}
                  </li>
                ))}
              </ul>
              <div className="hp-under">
                <div className="hp-proofs hp-paper">
                  <h4>
                    {t.attention} <span>{proofs.length}</span>
                  </h4>
                  <ul>
                    {proofs.map((p) => (
                      <li key={p.who}>
                        <p>
                          <b>{t.proof}</b>
                          {p.who} · {p.court}
                          <br />
                          {p.time} · {peso(p.amount)} · {p.method}
                        </p>
                        <i aria-hidden="true">{t.review}</i>
                      </li>
                    ))}
                  </ul>
                  <p className="hp-proofs-note">{t.away}</p>
                </div>
                <div className="hp-open-slots">
                  <div>
                    <b>{t.openSlots.picture}</b>
                    <ul>
                      {t.days.with.map((c) => (
                        <li key={c.court}>
                          <b>{c.court}</b>
                          {openSlots(c.blocks).map((slot, i) => (
                            <Fragment key={slot}>
                              {i > 0 && ', '}
                              <span>{slot}</span>
                            </Fragment>
                          ))}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <p>
                    <b>{t.openSlots.title}</b>
                    {t.openSlots.body}
                  </p>
                </div>
              </div>
            </>
          ) : (
            <div className="hp-chat">
              <p>
                <b>{t.chat.title}</b> <span>{t.chat.unanswered}</span> {t.chat.note}
              </p>
              <ul tabIndex={0} aria-label={t.chat.title}>
                {t.chat.messages.map((m) => (
                  <li key={m.time} className="hp-paper">
                    {m.text}
                    <small>
                      {m.who} · {m.time}
                    </small>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
