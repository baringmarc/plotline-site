import { useRef, useState, type ReactNode } from 'react'
import { contact } from '../../config/site'
import { validateContact, type ContactPayload } from '../../lib/siteForms'
import { VenueDraftContext, type FormPlace, type VenueDraft, type VenueFields } from './draft'

const EMPTY: VenueFields = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  venueName: '',
  location: '',
  courts: '',
  facebook: '',
  message: '',
  consent: false,
  website: '',
}

/** Answers that pass step 2's checks, so `validateContact` reports only what's wrong in step 1. */
const STEP_TWO_FILLED = { firstName: 'A', lastName: 'B', email: 'a@b.co', phone: '09170000000', facebook: '', message: '', consent: true }

const payload = (fields: VenueFields, started: number): ContactPayload => ({ ...fields, courts: Number(fields.courts), started })

/** Holds the one form behind the homepage's two copies of it: what's typed, the step, the check and the send. */
export function VenueDraftProvider({ children }: { children: ReactNode }) {
  const [fields, setFields] = useState<VenueFields>(EMPTY)
  const [step, setStep] = useState<1 | 2>(1)
  const [place, setPlace] = useState<FormPlace>('hero')
  const [token, setToken] = useState('')
  const [checkFailed, setCheckFailed] = useState(false)
  const [resetSignal, setResetSignal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  // When the visitor first touches either form; the server drops forms filled faster than a person can.
  const started = useRef(0)

  /** Each token works once, and goes with the check that gave it. */
  const dropCheck = () => {
    setToken('')
    setCheckFailed(false)
  }

  const draft: VenueDraft = {
    fields,
    set: (key, value) => setFields((prev) => ({ ...prev, [key]: value })),
    step,
    place,
    touch: (here) => {
      if (started.current === 0) started.current = Date.now()
      if (here === place) return
      // The other form runs its own check, so this one's token goes with it.
      setPlace(here)
      dropCheck()
    },
    next: () => {
      const check = validateContact({ ...payload(fields, started.current), ...STEP_TWO_FILLED })
      setError(check.ok ? null : check.error)
      if (check.ok) setStep(2)
    },
    back: () => {
      setError(null)
      setStep(1)
      dropCheck()
    },
    token,
    setToken,
    checkFailed,
    setCheckFailed,
    resetSignal,
    send: (siteKey, post) => {
      const body: ContactPayload = { ...payload(fields, started.current), ...(siteKey ? { turnstileToken: token } : {}) }
      const check = validateContact(body)
      if (!check.ok) return setError(check.error)
      // A check that couldn't load has its own notice with a way to reach us.
      if (siteKey && !token) return setError(checkFailed ? null : contact.turnstileNeeded)
      setError(null)
      setSending(true)
      post(body)
        .then(
          () => setSent(true),
          (failure: Error) => {
            setError(failure.message)
            setToken('')
            setResetSignal((n) => n + 1)
          },
        )
        .finally(() => setSending(false))
    },
    error,
    sending,
    sent,
  }

  return <VenueDraftContext value={draft}>{children}</VenueDraftContext>
}
