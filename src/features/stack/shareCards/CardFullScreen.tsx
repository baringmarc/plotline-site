/**
 * A card seen full screen (T13.1), over the studio: the picture as large as fits with nothing over it, so a press and
 * hold reaches the image itself, and Save and Share under it. Standings on several images are swiped, from the one that
 * was tapped. It keeps the pictures it opened with, whatever the studio draws next.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { Sheet } from '../Sheet'
import { CardActions, type Send } from './CardActions'
import { pictureOf, type DrawnAs } from './picture'
import { useObjectUrls } from './useObjectUrls'

const { share } = paddleStack
const copy = share.full

interface CardFullScreenProps {
  blobs: Blob[]
  drawnAs: DrawnAs
  /** The image to open at, from 0. */
  startAt: number
  /** How to keep the card from here: by pressing and holding it, or out of an in-app browser. */
  note?: string
  /** Saves or shares these pictures; rejects when that fails. */
  send: (how: Send) => Promise<unknown>
  onClose: () => void
  fallbackFocus: () => HTMLElement | null
}

export function CardFullScreen({ blobs, drawnAs, startAt, note, send, onClose, fallbackFocus }: CardFullScreenProps) {
  const urls = useObjectUrls(blobs)
  const row = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(startAt)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const { width, height, checks } = pictureOf(drawnAs)
  const several = urls.length > 1

  /** Which image is on screen, for a turn of the device: the browser doesn't keep to it. */
  const shown = useRef(startAt)
  const goTo = (i: number) => {
    const el = row.current?.children[i]
    if (row.current && el instanceof HTMLElement) row.current.scrollLeft = el.offsetLeft
  }
  // Before the first paint, so the images before the tapped one don't slide past.
  useLayoutEffect(() => goTo(startAt), [startAt])
  useEffect(() => {
    const onTurn = () => goTo(shown.current)
    window.addEventListener('resize', onTurn)
    return () => window.removeEventListener('resize', onTurn)
  }, [])

  const onScroll = () => {
    if (!row.current) return
    const { children, scrollLeft } = row.current
    const away = [...children].map((el) => Math.abs((el as HTMLElement).offsetLeft - scrollLeft))
    shown.current = away.indexOf(Math.min(...away))
    setPage(shown.current)
  }

  const onSend = async (how: Send) => {
    setFailed(false)
    setBusy(true)
    try {
      await send(how)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const picture = (url: string, alt: string) => <img src={url} alt={alt} className={checks ? `scf-picture scf-${checks}` : 'scf-picture'} />
  return (
    <Sheet
      title={copy.title}
      note={note}
      onClose={onClose}
      fallbackFocus={fallbackFocus}
      className="scf"
      actions={several && <span className="scf-count">{copy.count(page + 1, urls.length)}</span>}
    >
      <div className="scf-stage" style={{ '--scf-w': width, '--scf-h': height } as CSSProperties}>
        {several ? (
          <div ref={row} className="scf-row" role="group" tabIndex={0} aria-label={share.pagesLabel(urls.length)} onScroll={onScroll}>
            {urls.map((u, i) => (
              <div key={u} className="scf-page">
                {picture(u, copy.pageAlt(i + 1, urls.length))}
              </div>
            ))}
          </div>
        ) : (
          picture(urls[0], copy.alt)
        )}
      </div>
      {failed && (
        <p className="err scf-err" role="alert">
          {share.failed}
        </p>
      )}
      <CardActions disabled={busy} onSend={(how) => void onSend(how)} />
    </Sheet>
  )
}
