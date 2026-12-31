import { useState, type ReactNode, type Ref } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { copyText } from './copyText'

const { live: copy } = paddleStack

interface ShareLinkProps {
  label: string
  link: string
  /** What the share sheet calls it. */
  title: string
  fieldRef?: Ref<HTMLInputElement>
  /** Between the field and the buttons. */
  children?: ReactNode
}

/** One of a live session's links (T6.2, T12.6): the field, Copy link and, where the browser has a share sheet, Send link. */
export function ShareLink({ label, link, title, fieldRef, children }: ShareLinkProps) {
  const [said, setSaid] = useState<string | null>(null)

  const send = async () => {
    setSaid(null)
    try {
      await navigator.share({ title, url: link })
    } catch (err) {
      // Closed without sending: nothing to say.
      if ((err as { name?: string } | null)?.name !== 'AbortError') setSaid(copy.sendFailed)
    }
  }

  return (
    <>
      <LinkField label={label} link={link} fieldRef={fieldRef} />
      {children}
      <div className="cohost-actions">
        <button type="button" className="chipbtn" onClick={() => void copyText(link).then((ok) => setSaid(ok ? copy.copied : copy.copyFailed))}>
          {copy.copyLink}
        </button>
        {typeof navigator.share === 'function' && (
          <button type="button" className="chipbtn" onClick={() => void send()}>
            {copy.sendLink}
          </button>
        )}
      </div>
      {said && (
        <p className="hint" role="status">
          {said}
        </p>
      )}
    </>
  )
}

/** A link to copy by hand: focus selects all of it. */
export function LinkField({ label, link, fieldRef }: Pick<ShareLinkProps, 'label' | 'link' | 'fieldRef'>) {
  return (
    <label className="stack-live-link">
      <span>{label}</span>
      <input ref={fieldRef} type="text" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
    </label>
  )
}
