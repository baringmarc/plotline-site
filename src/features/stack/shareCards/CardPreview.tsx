/**
 * The studio's preview (T10.7b): the drawn card or cards, and for Tiles and Strip a box over it to drag or nudge. A tap
 * on a card or on the box, or the button in the corner, opens it full screen (T13.1).
 */
import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { Icon } from '../Icon'
import type { CardSize } from './cardData'
import { cardBox, moveCard, type CardLayout } from './layout'
import { pictureOf, type DrawnAs } from './picture'
import { useObjectUrls } from './useObjectUrls'

const { share } = paddleStack
/** Card pixels an arrow key moves the box (four times that with Shift). */
const KEY_STEP = 10
/** Screen pixels a finger can slip and still be tapping: the box moves only once it has gone further. */
const TAP_SLIP = 8
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

interface CardPreviewProps {
  blobs: Blob[] | null
  /** What the pictures were drawn with, which trails what's picked by a moment. */
  drawnAs: DrawnAs
  failed: boolean
  size: CardSize
  /** The player card's layout; null for the standings card, which has none. */
  layout: CardLayout | null
  /** While dragging. */
  onLayout: (l: CardLayout) => void
  /** When a move is finished. */
  onLayoutDone: (l: CardLayout) => void
  /** See the card full screen, from this image (0 is the first). */
  onOpen: (page: number) => void
}

export function CardPreview({ blobs, drawnAs, failed, size, layout, onLayout, onLayoutDone, onOpen }: CardPreviewProps) {
  const urls = useObjectUrls(blobs)
  const area = useRef<HTMLDivElement>(null)
  const pages = useRef<HTMLDivElement>(null)
  const corner = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ pointerId: number; x: number; y: number; from: CardLayout; k: number } | null>(null)
  // Whether the last press on the box moved it: a mouse sends a click after a drag too, and that one opens nothing.
  const moved = useRef(false)
  // The frame has the shape of the picture in it; the box waits until that is the layout picked.
  const { width, height, checks } = pictureOf(drawnAs)
  const box = layout && drawnAs.size === size && drawnAs.look === layout.look ? cardBox(layout, size) : null

  // The move is measured from where the drag started, in card pixels.
  const onDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !layout) return
    moved.current = false
    const shown = area.current?.getBoundingClientRect().width ?? 0
    drag.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, from: layout, k: shown > 0 ? width / shown : 1 }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const dragged = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return null
    moved.current ||= Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLIP
    if (!moved.current) return null
    const [dx, dy] = [(e.clientX - d.x) * d.k, (e.clientY - d.y) * d.k]
    // Back where it started is the saved place itself, not the one fitted to the card.
    return dx === 0 && dy === 0 ? d.from : moveCard(d.from, size, dx, dy)
  }
  const onMove = (e: PointerEvent<HTMLButtonElement>) => {
    const next = dragged(e)
    if (next) onLayout(next)
  }
  const onUp = (e: PointerEvent<HTMLButtonElement>) => {
    const next = dragged(e)
    drag.current = null
    if (next) onLayoutDone(next)
  }
  const onCancel = () => {
    if (drag.current && moved.current && layout) onLayoutDone(layout)
    drag.current = null
  }
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    moved.current = false
    const dir = ARROWS[e.key]
    if (!dir || !layout) return
    e.preventDefault()
    const step = KEY_STEP * (e.shiftKey ? 4 : 1)
    onLayoutDone(moveCard(layout, size, dir[0] * step, dir[1] * step))
  }

  // Closing the full screen gives the focus back to what had it, and Safari gives a tapped button none.
  const openFrom = (el: HTMLElement | null, page: number) => {
    el?.focus({ preventScroll: true })
    onOpen(page)
  }
  /** The first image at least half in view, for the corner button. */
  const pageInView = () => {
    if (!pages.current) return 0
    const { left } = pages.current.getBoundingClientRect()
    const centres = [...pages.current.children].map((el) => el.getBoundingClientRect()).map((r) => r.left + r.width / 2)
    return Math.max(0, centres.findIndex((x) => x >= left))
  }

  const pct = (n: number, of: number) => `${(n / of) * 100}%`
  const shape = { '--sc-w': width, '--sc-h': height } as CSSProperties
  if (urls.length === 0) return <div className="sc-preview">{!failed && <p className="hint">{share.drawing}</p>}</div>
  return (
    <div className="sc-preview" style={shape}>
      {urls.length > 1 ? (
        <div ref={pages} className="sc-pages" role="group" tabIndex={0} aria-label={share.pagesLabel(urls.length)}>
          {urls.map((u, i) => (
            <img key={u} src={u} alt={share.pageAlt(i + 1, urls.length)} onClick={() => openFrom(corner.current, i)} />
          ))}
        </div>
      ) : (
        <div ref={area} className={checks ? `sc-frame sc-clear sc-checks-${checks}` : 'sc-frame'}>
          <img src={urls[0]} alt={share.previewAlt} onClick={() => openFrom(corner.current, 0)} />
          {box && (
            <button
              type="button"
              className="sc-box"
              aria-label={share.layout.move}
              style={{ left: pct(box.x, width), top: pct(box.y, height), width: pct(box.w, width), height: pct(box.h, height) }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onCancel}
              onKeyDown={onKey}
              onClick={(e) => {
                if (!moved.current) openFrom(e.currentTarget, 0)
              }}
            />
          )}
        </div>
      )}
      <button ref={corner} type="button" className="sc-corner" aria-label={share.full.open} onClick={() => openFrom(corner.current, pageInView())}>
        <Icon name="expand" />
      </button>
    </div>
  )
}
