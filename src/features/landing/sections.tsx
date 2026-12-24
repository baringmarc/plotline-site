// The static sections of the landing page, top to bottom. Their words come from config/site.ts.
import { useRef, useState, type KeyboardEvent } from 'react'
import { Reveal } from '../../components/Reveal'
import { SectionHead } from '../../components/SectionHead'
import {
  atAGlance,
  contactAnchor,
  costs,
  faqGroups,
  faqHead,
  messageLink,
  moneyFlow,
  peso,
  pricing,
  shortVersion,
} from '../../config/site'
import { feeComparison, workedExample } from './pricing'
import { nextTab } from './tabKeys'

export function ShortVersion() {
  const { get } = shortVersion
  return (
    <section className="white tight" id="short-version">
      <div className="in">
        <Reveal className="short">
          <div>
            <span className="eyebrow">{shortVersion.label}</span>
            <h2 className="title">{withHighlight(shortVersion.title, shortVersion.titleHighlight)}</h2>
            <p>
              {shortVersion.lead} <a href="#pricing">{shortVersion.link}</a>
            </p>
          </div>
          <div>
            <h3 className="get">{withHighlight(get.title, get.titleHighlight)}</h3>
            <div className="chips">
              {get.points.map((p) => (
                <span key={p}>{p}</span>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

/** Shows `words` inside `text` in the brand's highlight colour. */
function withHighlight(text: string, words: string) {
  const at = words ? text.indexOf(words) : -1
  if (at < 0) return text
  return (
    <>
      {text.slice(0, at)}
      <em>{words}</em>
      {text.slice(at + words.length)}
    </>
  )
}

export function Costs() {
  const { example, compare } = costs
  const worked = workedExample(example.ratePerHour, example.hours, pricing.bookingFee)
  const rows = feeComparison(compare.courtPrices, pricing.bookingFee, compare.percent)
  return (
    <section className="white" id="pricing">
      <div className="in">
        <SectionHead label={costs.label} title={costs.title} lead={costs.lead} />
        <div className="tiles">
          {costs.stats.map((s, i) => (
            <div key={s.label} className={i === 1 ? 'tile hot' : 'tile'}>
              <div className="k">{s.label}</div>
              <div className="big">{s.value}</div>
              <div className="s">{s.note}</div>
            </div>
          ))}
        </div>
        <ul className="nots" aria-label={moneyFlow.neverBilled}>
          {pricing.notBilled.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <Reveal className="card">
          <h3>{example.title}</h3>
          <p className="card-sub">{example.caption(example.hours, peso(example.ratePerHour))}</p>
          <div className="ex">
            <div className="bar-wrap">
              <div className="paysline">
                {example.playerPaysLine} {peso(worked.playerPays)}
              </div>
              <div
                className="stack"
                role="img"
                aria-label={`${example.courtLabel} ${peso(worked.courtPrice)} plus ${example.feeLabel.toLowerCase()} ${peso(worked.fee)}`}
              >
                <div className="court">
                  {example.courtLabel} {peso(worked.courtPrice)}
                </div>{' '}
                <div className="fee">
                  {example.feeLabel} {peso(worked.fee)}
                </div>
              </div>
              <div className="brace" aria-hidden="true">
                <span className="a">
                  {example.venueKeeps} {peso(worked.venueKeeps)}
                </span>
                <span className="b">{example.ourFee}</span>
              </div>
              <p className="hint">{example.notToScale}</p>
            </div>
            <dl className="sum">
              <div>
                <dt>{example.courtPrice}</dt>
                <dd>{peso(worked.courtPrice)}</dd>
              </div>
              <div>
                <dt>{example.fee}</dt>
                <dd>{peso(worked.fee)}</dd>
              </div>
              <div>
                <dt>{example.playerPays}</dt>
                <dd>{peso(worked.playerPays)}</dd>
              </div>
              <div>
                <dt>{example.venueKeeps}</dt>
                <dd>{peso(worked.venueKeeps)}</dd>
              </div>
            </dl>
          </div>
        </Reveal>
        <Reveal className="card" delay={80}>
          <h3>{moneyFlow.label}</h3>
          <p className="card-sub">{moneyFlow.lead}</p>
          <Timeline steps={moneyFlow.steps} marks={['', 'you', 'you', 'inv']} />
          <p className="quiet">{moneyFlow.quiet}</p>
        </Reveal>
        <Reveal className="card" delay={80}>
          <h3>{compare.title}</h3>
          <div className="tablewrap">
            <table className="ptable">
              <thead>
                <tr>
                  <th scope="col">{compare.columns.courtPrice}</th>
                  <th scope="col">{compare.columns.flat}</th>
                  <th scope="col">{compare.columns.percentage(compare.percent)}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.courtPrice}>
                    <th scope="row">{peso(r.courtPrice)}</th>
                    <td className="ours">{peso(r.flat)}</td>
                    <td>{peso(r.percentage)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">{compare.note(compare.percent)}</p>
        </Reveal>
        <p className="center midcta">
          <a className="btn main" href={contactAnchor}>
            {costs.cta} →
          </a>
        </p>
      </div>
    </section>
  )
}

/** A numbered sequence: stacked with a line down the side on phones, a row from 760px. `marks` colours a step's number. */
function Timeline({ steps, marks = [] }: { steps: { title: string; body: string }[]; marks?: string[] }) {
  return (
    <ol className="timeline">
      {steps.map((s, i) => (
        <li key={s.title} className={marks[i] || undefined}>
          <span className="num" aria-hidden="true">
            {i + 1}
          </span>
          <div>
            <b>{s.title}</b>
            <span>{s.body}</span>
          </div>
        </li>
      ))}
    </ol>
  )
}

export function Faq() {
  const [active, setActive] = useState(0)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])

  const select = (i: number) => {
    setActive(i)
    tabs.current[i]?.focus()
  }
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    // the tabs stand side by side: Up and Down stay the page's own
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return
    const next = nextTab(e.key, i, faqGroups.length - 1)
    if (next === null) return
    e.preventDefault()
    select(next)
  }

  return (
    <section className="white" id="faq">
      <div className="in">
        <SectionHead
          label={faqHead.label}
          title={faqHead.title}
        />
        <div className="faq-tabs" role="tablist" aria-label={faqHead.title}>
          {faqGroups.map((g, i) => (
            <button
              key={g.id}
              ref={(el) => {
                tabs.current[i] = el
              }}
              type="button"
              role="tab"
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
          <div
            key={g.id}
            className="faq"
            role="tabpanel"
            id={`faq-panel-${g.id}`}
            aria-labelledby={`faq-tab-${g.id}`}
            hidden={i !== active}
          >
            {g.items.map((f, j) => (
              <details key={f.q} open={j === 0}>
                <summary>
                  {f.q}
                  <span className="chev" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                      <path d="M5 9l7 7 7-7" />
                    </svg>
                  </span>
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        ))}
        <p className="more">
          {faqHead.lead} <a href={messageLink}>{faqHead.leadLink}</a>
        </p>
      </div>
    </section>
  )
}

export function AtAGlance() {
  return (
    <section id="at-a-glance">
      <div className="in">
        <SectionHead label={atAGlance.label} title={atAGlance.title} lead={atAGlance.lead} />
        <div className="keys">
          {atAGlance.keyFigures.map((k, i) => (
            <div key={k.label} className={i === 2 ? 'hot' : undefined}>
              <b>{k.value}</b>
              <span>{k.label}</span>
            </div>
          ))}
        </div>
        <div className="groups">
          {atAGlance.groups.map((g) => (
            <div key={g.title} className="grp">
              <h3>{g.title}</h3>
              <dl>
                {g.rows.map((r) => (
                  <div key={r.label}>
                    <dt>{r.label}</dt>
                    <dd>{r.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

