import { useState } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { copyText } from './copyText'
import { LinkField } from './ShareLink'

const { cohost, live } = paddleStack

/**
 * A co-host link opened inside Messenger, Facebook or Instagram (T12.6; the user's call, 2026-12-31): the session stays in
 * that app's browser, and its "Open in Safari" would leave the key behind, so the link itself has to be taken along.
 */
export function InAppNote({ link, onClose }: { link: string; onClose: () => void }) {
  const [copied, setCopied] = useState<boolean | null>(null)
  return (
    <section className="cohost-inapp" aria-label={cohost.inApp.label}>
      <p>{cohost.inApp.note}</p>
      {copied === false && <LinkField label={live.cohost.linkLabel} link={link} />}
      <div className="cohost-actions">
        <button type="button" className="chipbtn" onClick={() => void copyText(link).then(setCopied)}>
          {live.copyLink}
        </button>
        <button type="button" className="chipbtn" onClick={onClose}>
          {cohost.inApp.close}
        </button>
      </div>
      {copied !== null && (
        <p className="hint" role="status">
          {copied ? live.copied : live.copyFailed}
        </p>
      )}
    </section>
  )
}
