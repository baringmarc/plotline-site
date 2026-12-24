import { useState } from 'react'
import { Link } from 'react-router-dom'
import { costs, peso, pricing } from '../../config/site'
import { rateExample } from './rateExample'

/** What it costs: nothing for the venue, one fee a booking for the player, and the sums at the owner's own rate. */
export function Pricing() {
  const t = costs.tryIt
  const [rate, setRate] = useState(t.start.rate)
  const [hours, setHours] = useState(t.start.hours)
  const sum = rateExample(rate, hours, pricing.bookingFee)

  return (
    <section className="hp-sec hp-money" id="pricing">
      <div className="hp-in">
        <div className="hp-money-top">
          <div>
            <h2>
              <span className="hp-price">
                <b>{costs.venue.amount}</b> <span>{costs.venue.note}</span>
              </span>{' '}
              <span className="hp-price hp-price-fee">
                <b>{costs.booking.amount}</b> <span>{costs.booking.note}</span>
              </span>
            </h2>
            <p>{costs.body}</p>
          </div>

          <div className="hp-try hp-dark">
            <h3>{t.title}</h3>
            <Choice label={t.rate} options={t.rates} value={rate} onPick={setRate} text={peso} />
            <Choice label={t.hours} options={t.lengths} value={hours} onPick={setHours} text={t.lengthLabel} />
            <dl aria-live="polite" aria-atomic="true">
              <div>
                <dt>{t.playerPays}</dt>
                <dd>{peso(sum.playerPays)}</dd>
              </div>
              <div>
                <dt>{t.youKeep}</dt>
                <dd>{peso(sum.venueKeeps)}</dd>
              </div>
            </dl>
            <p>{t.note}</p>
          </div>
        </div>

        <dl className="hp-cost-facts">
          {costs.facts.map((f) => (
            <div key={f.title}>
              <dt>{f.title}</dt>
              <dd>
                {f.body}
                {f.link && (
                  <>
                    {' '}
                    <Link to={f.link.to}>{f.link.label}</Link>
                  </>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

type ChoiceProps = {
  label: string
  options: number[]
  value: number
  onPick: (value: number) => void
  text: (value: number) => string
}

function Choice({ label, options, value, onPick, text }: ChoiceProps) {
  return (
    <div className="hp-choice" role="group" aria-label={label}>
      <span aria-hidden="true">{label}</span>
      <div>
        {options.map((o) => (
          <button key={o} type="button" className="hp-pill" aria-pressed={o === value} onClick={() => onPick(o)}>
            {text(o)}
          </button>
        ))}
      </div>
    </div>
  )
}
