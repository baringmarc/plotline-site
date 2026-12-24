import { useEffect, useRef, useState, type FormEvent } from 'react'
import { reviews } from '../../config/site'
import { validateReview, type ReviewPayload } from '../../lib/siteForms'
import { useSendReview } from './hooks'

type Fields = Omit<ReviewPayload, 'started'>

const EMPTY: Fields = { name: '', venue: '', quote: '', role: 'player', rating: 0, consent: false, website: '' }

export function ReviewForm() {
  const [f, setF] = useState<Fields>(EMPTY)
  const [clientError, setClientError] = useState<string | null>(null)
  const started = useRef(0)
  const thanks = useRef<HTMLHeadingElement>(null)
  const send = useSendReview()
  const t = reviews.form

  // The form, and the focus in it, are gone once it's sent.
  useEffect(() => {
    if (send.isSuccess) thanks.current?.focus()
  }, [send.isSuccess])

  const set = <K extends keyof Fields>(key: K, value: Fields[K]) => setF((prev) => ({ ...prev, [key]: value }))

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const payload: ReviewPayload = { ...f, started: started.current }
    const check = validateReview(payload)
    if (!check.ok) {
      setClientError(check.error)
      return
    }
    setClientError(null)
    send.mutate(payload)
  }

  if (send.isSuccess) {
    return (
      <div className="card rvform okmsg" role="status">
        <div className="tick" aria-hidden="true">
          ⭐
        </div>
        <h2 ref={thanks} tabIndex={-1}>
          {send.data.message}
        </h2>
      </div>
    )
  }

  const error = clientError ?? (send.error ? send.error.message : null)

  return (
    <form
      className="card rvform stack"
      onSubmit={onSubmit}
      onFocus={() => {
        if (started.current === 0) started.current = Date.now()
      }}
      noValidate
    >
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="sr-only">{t.rating}</legend>
        <div className="starpick">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={n <= f.rating ? 'on' : ''}
              aria-label={t.star(n)}
              aria-pressed={n === f.rating}
              onClick={() => set('rating', n)}
            >
              ★
            </button>
          ))}
        </div>
      </fieldset>
      <label className="f">
        {t.name}
        <input maxLength={60} placeholder={t.namePlaceholder} value={f.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" />
      </label>
      <div className="radios" role="radiogroup" aria-label={t.role}>
        <label>
          <input type="radio" name="rvrole" checked={f.role === 'player'} onChange={() => set('role', 'player')} /> {reviews.roles.player}
        </label>
        <label>
          <input type="radio" name="rvrole" checked={f.role === 'owner'} onChange={() => set('role', 'owner')} /> {reviews.roles.owner}
        </label>
      </div>
      <label className="f">
        <span>
          {t.venue} <small>{t.optional}</small>
        </span>
        <input
          maxLength={80}
          placeholder={t.venuePlaceholder}
          value={f.venue}
          onChange={(e) => set('venue', e.target.value)}
        />
      </label>
      <label className="f">
        {t.quote}
        <textarea rows={3} maxLength={400} value={f.quote} onChange={(e) => set('quote', e.target.value)} />
      </label>
      <div className="hp" aria-hidden="true">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={f.website} onChange={(e) => set('website', e.target.value)} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={f.consent} onChange={(e) => set('consent', e.target.checked)} />
        <span>{t.consent}</span>
      </label>
      {error && (
        <div className="err" role="alert">
          {error}
        </div>
      )}
      <button className="btn main full" type="submit" disabled={send.isPending}>
        {send.isPending ? t.sending : t.send}
      </button>
    </form>
  )
}
