import { Fragment, useId, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { paddleStack } from '../../config/paddleStack'
import { locksOffered, MAX_COURTS, MAX_TITLE, MIN_COURTS, StackError, type NewPlayer } from './engine'
import { parseNames } from './parseNames'
import { PlayerSheet } from './PlayerSheet'
import { formatsFor, startSession } from './startOptions'
import type { Format, Level, Play, Scoring, Session } from './types'

const { start, formats } = paddleStack
const key = (name: string) => name.toLocaleLowerCase()

/** The start screen (T10.4): the players first, as a pasted list and then as chips, and a Start bar always in view. */
export function StartForm({ onStart }: { onStart: (s: Session) => void }) {
  const [title, setTitle] = useState('')
  const [play, setPlay] = useState<Play>('doubles')
  const [scoring, setScoring] = useState<Scoring>('points')
  const [courts, setCourts] = useState(2)
  const [format, setFormat] = useState<Format>('fair')
  const [names, setNames] = useState('')
  /** The list is open as text; otherwise its names show as chips. */
  const [typing, setTyping] = useState(true)
  const [levels, setLevels] = useState<Record<string, Level>>({})
  /** Locked pairs, by name key; a pair whose names leave the list is ignored. */
  const [pairs, setPairs] = useState<[string, string][]>([])
  /** The chip whose sheet is open, by its first name's key. */
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const edit = useRef<HTMLButtonElement>(null)
  const chipRow = useRef<HTMLDivElement>(null)
  const ids = { title: useId(), courts: useId(), names: useId(), hint: useId(), details: useId(), chips: useId(), fmt: useId() }

  const list = parseNames(names)
  const chips = !typing && list.length > 0
  const offered = formatsFor(play)
  const shown = formats.filter((f) => offered.includes(f.id))
  const selected = formats.find((f) => f.id === format)
  const locks = locksOffered(play, format)
  const byKey = new Map(list.map((n) => [key(n), n]))
  /** The pairs still in the list (both names listed), shown and used only where locks are offered. */
  const listed = pairs.filter(([a, b]) => byKey.has(a) && byKey.has(b))
  const partnerOf = new Map(listed.flatMap(([a, b]) => [[a, b], [b, a]] as const))
  /** The names as chips, in list order; a pair is one chip, where its first partner is listed. */
  const sides = list.flatMap((name): string[][] => {
    const partner = locks ? byKey.get(partnerOf.get(key(name)) ?? '') : undefined
    if (!partner) return [[name]]
    return list.indexOf(partner) < list.indexOf(name) ? [] : [[name, partner]]
  })
  const openSide = sides.find((s) => key(s[0]) === open)

  const editList = () => {
    flushSync(() => setTyping(true))
    box.current?.focus()
  }
  const showChips = () => {
    flushSync(() => setTyping(false))
    edit.current?.focus()
  }

  /** A play change can hide the chosen format: it resets to Fair rotation, which both plays offer. */
  const choosePlay = (next: Play) => {
    setPlay(next)
    setError(null)
    if (!formatsFor(next).includes(format)) setFormat('fair')
  }

  const withLevel = (name: string): NewPlayer => {
    const level = levels[key(name)]
    return level ? { name, level } : name
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (list.length < (play === 'singles' ? 2 : 4)) {
      setError(play === 'singles' ? start.needTwo : start.needFour)
      return
    }
    try {
      onStart(
        startSession({
          title,
          play,
          format,
          courts,
          players: list.map(withLevel),
          pairs: listed.map(([a, b]) => [byKey.get(a)!, byKey.get(b)!]),
          scoring,
        }),
      )
    } catch (err) {
      if (err instanceof StackError && err.code === 'needs-pair') setError(start.needAllPairs)
      else throw err
    }
  }

  const levelLabel = (name: string) => start.levels.find((l) => l.value === levels[key(name)])?.label
  /** Where focus goes when the sheet's chip is gone: the chip its player is on now, else Edit the list. */
  const chipOf = (name: string) =>
    [...(chipRow.current?.querySelectorAll<HTMLElement>('[data-names]') ?? [])].find((el) => el.dataset.names!.split('\n').includes(key(name))) ?? edit.current

  return (
    <>
      <form className="stack-start" onSubmit={submit} noValidate>
        <section className="st-card" aria-labelledby={chips ? ids.chips : undefined} aria-label={chips ? undefined : start.namesLabel}>
          {chips ? (
            <>
              <div className="st-head">
                <h2 id={ids.chips}>{start.playersCount(list.length)}</h2>
                <button type="button" ref={edit} className="st-text-btn" onClick={editList}>
                  {start.edit}
                </button>
              </div>
              <div className="st-chips" ref={chipRow}>
                {sides.map((side) => (
                  <button
                    key={side.map(key).join('|')}
                    type="button"
                    className={side.length === 2 ? 'st-chip pair' : 'st-chip'}
                    data-names={side.map(key).join('\n')}
                    aria-haspopup="dialog"
                    onClick={() => setOpen(key(side[0]))}
                  >
                    {side.map((name, i) => (
                      <Fragment key={name}>
                        {i > 0 && ' & '}
                        <b>{name}</b>
                        {levelLabel(name) && (
                          <>
                            {' '}
                            <small>{levelLabel(name)}</small>
                          </>
                        )}
                      </Fragment>
                    ))}
                  </button>
                ))}
              </div>
              <p className="hint">{locks ? start.chipsHint : start.chipsHintLevel}</p>
            </>
          ) : (
            <>
              <label className="st-label" htmlFor={ids.names}>
                {start.namesLabel}
              </label>
              <textarea
                id={ids.names}
                ref={box}
                rows={8}
                value={names}
                placeholder={start.namesPlaceholder}
                aria-describedby={ids.hint}
                onPaste={(e) => {
                  // A whole list pasted into the empty box shows as chips at once; into a list being edited it's an edit.
                  const pasted = e.clipboardData.getData('text')
                  if (names.trim() || parseNames(pasted).length < 2) return
                  e.preventDefault()
                  setNames(pasted)
                  setError(null)
                  showChips()
                }}
                onChange={(e) => {
                  setNames(e.target.value)
                  setTyping(true)
                  setError(null)
                }}
              />
              <p className="hint" id={ids.hint}>
                {start.namesHint}
              </p>
              {list.length > 0 && (
                <button type="button" className="sb-outline-btn" onClick={showChips}>
                  {start.namesDone}
                </button>
              )}
            </>
          )}
        </section>

        <fieldset className="st-rotation" aria-describedby={ids.details}>
          <legend className="sr-only">{start.formatLabel}</legend>
          <div className="st-head">
            <h2 aria-hidden="true">{start.formatLabel}</h2>
            <span>{start.formatCount(shown.length)}</span>
          </div>
          {/* Two columns on a wide screen, set by each format's `column` (user, 2026-11-18); one sideways row on a phone. */}
          <div className="stack-formats">
            {(['left', 'right'] as const).map((column) => (
              <div key={column} className="stack-formats-col">
                {shown.filter((f) => f.column === column).map((f) => (
              <label key={f.id} className="stack-format" onFocus={(e) => e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })}>
                <input
                  type="radio"
                  name="stack-format"
                  value={f.id}
                  checked={format === f.id}
                  aria-labelledby={`${ids.fmt}-${f.id}`}
                  aria-describedby={`${ids.fmt}-${f.id}-hint`}
                  onChange={() => {
                    setFormat(f.id)
                    setError(null)
                  }}
                />
                <span className="stack-format-head">
                  <b id={`${ids.fmt}-${f.id}`}>{f.label}</b>
                  <span className="stack-badge">{f.badge}</span>
                </span>
                <small id={`${ids.fmt}-${f.id}-hint`}>{f.hint}</small>
              </label>
                ))}
              </div>
            ))}
          </div>
          {selected && (
            <p className="stack-format-details" id={ids.details} aria-live="polite">
              {selected.details}
            </p>
          )}
        </fieldset>

        <div className="st-switches">
          <Switch legend={start.playLabel} name="stack-play" options={start.plays} value={play} onPick={choosePlay} />
          {/* T9.3: Points or Winner only, for the whole session. */}
          <Switch legend={start.scoringLabel} name="stack-scoring" options={start.scorings} value={scoring} onPick={setScoring} />
        </div>

        <div className="st-courts" role="group" aria-labelledby={ids.courts}>
          <span id={ids.courts}>{start.courtsLabel}</span>
          <button type="button" aria-label={start.fewerCourts} disabled={courts <= MIN_COURTS} onClick={() => setCourts(courts - 1)}>
            <span aria-hidden="true">−</span>
          </button>
          <span role="status">{courts}</span>
          <button type="button" aria-label={start.moreCourts} disabled={courts >= MAX_COURTS} onClick={() => setCourts(courts + 1)}>
            <span aria-hidden="true">+</span>
          </button>
        </div>

        <div className="st-title">
          <label className="st-label" htmlFor={ids.title}>
            {start.titleLabel}
          </label>
          <input id={ids.title} type="text" maxLength={MAX_TITLE} value={title} placeholder={start.titlePlaceholder} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <div className="st-bar">
          {error && (
            <p className="err" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn main">
            {list.length > 0 ? start.submitWith(list.length, courts) : start.submit}
          </button>
        </div>
      </form>
      {chips && openSide && (
        <PlayerSheet
          key={openSide.join('|')}
          names={openSide}
          levelOf={(name) => levels[key(name)]}
          onLevel={(name, level) =>
            setLevels((prev) => {
              const next = { ...prev }
              if (level) next[key(name)] = level
              else delete next[key(name)]
              return next
            })
          }
          partners={locks && openSide.length === 1 ? list.filter((n) => n !== openSide[0] && !partnerOf.has(key(n))) : []}
          onPair={(partner) => {
            setOpen(null)
            setPairs([...listed, [key(openSide[0]), key(partner)]])
            setError(null)
          }}
          onUnlock={
            openSide.length === 2
              ? () => {
                  setOpen(null)
                  setPairs((prev) => prev.filter(([a, b]) => a !== key(openSide[0]) && b !== key(openSide[0])))
                }
              : undefined
          }
          onClose={() => setOpen(null)}
          fallbackFocus={() => chipOf(openSide[0])}
        />
      )}
    </>
  )
}

/** Two options side by side (T10.4): a radio group drawn as a switch. */
function Switch<Id extends string>({ legend, name, options, value, onPick }: { legend: string; name: string; options: { id: Id; label: string }[]; value: Id; onPick: (id: Id) => void }) {
  return (
    <fieldset className="st-switch">
      <legend>{legend}</legend>
      <div>
        {options.map((o) => (
          <label key={o.id}>
            <input type="radio" name={name} value={o.id} checked={value === o.id} onChange={() => onPick(o.id)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
