/**
 * "Go live" on the board (T6.2): asks for a fresh human check, then shows the status line, the players' link with its QR
 * and the co-hosts' link (T12.6). Copy comes from `paddleStack.live`.
 */
import QrCreator from 'qr-creator'
import { useEffect, useId, useRef, useState } from 'react'
import { Turnstile } from '../../../components/Turnstile'
import { paddleStack } from '../../../config/site'
import { turnstileSiteKey } from '../../../lib/turnstile'
import type { Session } from '../types'
import { cohostUrl, joinUrl } from './joinLink'
import { ShareLink } from './ShareLink'
import type { LiveController } from './useLiveStack'

const { live: copy } = paddleStack

export function GoLivePanel({ session, live }: { session: Session; live: LiveController }) {
  if (!live.key) return <StartLive session={session} live={live} />
  const { code, secret } = live.key
  const stopped = live.status?.state === 'stopped'
  // A stack that stopped for a reason other than ending can't be updated any more: Go live again starts a new one.
  const dead = live.status?.state === 'stopped' && live.status.reason !== 'ended'
  const title = session.title || paddleStack.title
  return (
    <>
      <StatusLine status={live.status} />
      <PlayersPart link={joinUrl(code)} title={title} />
      {!stopped && <CohostPart link={cohostUrl(code, secret)} title={title} />}
      {dead && <StartLive session={session} live={live} />}
    </>
  )
}

function StartLive({ session, live }: { session: Session; live: LiveController }) {
  const [checking, setChecking] = useState(false)
  const [checkFailed, setCheckFailed] = useState(false)
  const [sending, setSending] = useState(false)
  const errorText = live.error ? (copy.errors[live.error as keyof typeof copy.errors] ?? copy.errors.unknown) : null

  return (
    <section className="stack-live" aria-label={copy.goLive}>
      <p className="hint">{copy.goLiveIntro}</p>
      {!checking && (
        <button
          type="button"
          className="btn dark"
          disabled={sending}
          onClick={() => {
            setCheckFailed(false)
            setChecking(true)
          }}
        >
          {copy.goLive}
        </button>
      )}
      {sending && <p className="hint" role="status">{copy.sending}</p>}
      {checking && (
        <>
          <p className="hint">{copy.checking}</p>
          <Turnstile
            siteKey={turnstileSiteKey}
            resetSignal={0}
            onToken={(token) => {
              setChecking(false)
              if (!token) {
                setCheckFailed(true)
                return
              }
              // One go-live at a time: the button is off until the stack exists or the attempt has failed.
              setSending(true)
              void live.goLive(token, session).finally(() => setSending(false))
            }}
            onLoadError={() => {
              setChecking(false)
              setCheckFailed(true)
            }}
          />
        </>
      )}
      {checkFailed && <p className="hint" role="alert">{copy.checkFailed}</p>}
      {errorText && <p className="hint" role="alert">{errorText}</p>}
    </section>
  )
}

/** The players' link and its QR, view-only. */
function PlayersPart({ link, title }: { link: string; title: string }) {
  const titleId = useId()
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (canvas.current) QrCreator.render({ text: link, size: 180, ecLevel: 'M', fill: '#000', background: '#fff' }, canvas.current)
  }, [link])

  return (
    <section className="stack-live" aria-labelledby={titleId}>
      <h3 id={titleId}>{copy.playersTitle}</h3>
      <ShareLink label={copy.linkLabel} link={link} title={title}>
        <canvas ref={canvas} className="stack-live-qr" width={180} height={180} aria-label={copy.qrLabel} />
      </ShareLink>
    </section>
  )
}

/** The co-hosts' link (T12.6), behind its button and with no QR, so no player opens it by mistake. */
function CohostPart({ link, title }: { link: string; title: string }) {
  const titleId = useId()
  const [open, setOpen] = useState(false)
  const field = useRef<HTMLInputElement>(null)

  // The button that had the focus is gone.
  useEffect(() => {
    if (open) field.current?.focus()
  }, [open])

  return (
    <section className="stack-live cohost-part" aria-labelledby={titleId}>
      <h3 id={titleId}>{copy.cohost.title}</h3>
      {open ? (
        <>
          <p className="hint">{copy.cohost.note}</p>
          <ShareLink label={copy.cohost.linkLabel} link={link} title={title} fieldRef={field} />
        </>
      ) : (
        <button type="button" className="chipbtn" onClick={() => setOpen(true)}>
          {copy.cohost.add}
        </button>
      )}
    </section>
  )
}

function StatusLine({ status }: { status: LiveController['status'] }) {
  if (!status) return null
  const reason = status.state === 'stopped' ? (copy.stopped as Partial<Record<string, string>>)[status.reason] : undefined
  return (
    <div className="stack-status" role="status" aria-label={copy.status.label}>
      <p>{copy.status[status.state]}</p>
      {reason && <p className="hint">{reason}</p>}
    </div>
  )
}
