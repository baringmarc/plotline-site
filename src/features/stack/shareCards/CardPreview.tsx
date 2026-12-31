/** The studio's preview (T10.7b): the drawn card or cards, and for Tiles and Strip a box over it to drag or nudge. */
import { useEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { CARD_SIZES, STICKER_SIZE, type CardSize } from './cardData'
import { cardBox, moveCard, type CardLayout, type CardLook } from './layout'

const { share } = paddleStack
/** Card pixels an arrow key moves the box (four times that with Shift). */
const KEY_STEP = 10
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

interface CardPreviewProps {
  blobs: Blob[] | null
  /** The size, the layout and the kind of court the pictures were drawn with, which trail the picked ones by a moment. */
  drawnAs: { size: CardSize; look: CardLook | null; dark: boolean }
  failed: boolean
  size: CardSize
  /** The player card's layout; null for the standings card, which has none. */
  layout: CardLayout | null
  /** While dragging. */
  onLayout: (l: CardLayout) => void
  /** When a move is finished. */
  onLayoutDone: (l: CardLayout) => void
  /** Whether to say the card can be pressed and held. */
  hint: boolean
}

export function CardPreview({ blobs, drawnAs, failed, size, layout, onLayout, onLayoutDone, hint }: CardPreviewProps) {
  // One object URL per image, revoked when they're replaced or the studio closes.
  const urls = useMemo(() => (blobs ?? []).map((b) => URL.createObjectURL(b)), [blobs])
  useEffect(() => () => {
    for (const u of urls) URL.revokeObjectURL(u)
  }, [urls])

  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointerId: number; x: number; y: number; from: CardLayout; k: number } | null>(null)
  // The frame has the shape of the picture in it; the box waits until that is the layout picked.
  const sticker = drawnAs.look === 'sticker'
  const { width, height } = sticker ? STICKER_SIZE : CARD_SIZES[drawnAs.size]
  const box = layout && drawnAs.size === size && drawnAs.look === layout.look ? cardBox(layout, size) : null

  // The move is measured from where the drag started, in card pixels.
  const onDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !layout) return
    const shown = area.current?.getBoundingClientRect().width ?? 0
    drag.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, from: layout, k: shown > 0 ? width / shown : 1 }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const dragged = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return null
    const [dx, dy] = [(e.clientX - d.x) * d.k, (e.clientY - d.y) * d.k]
    // Where it started, a press without a move included, is the saved place itself, not the one fitted to the card.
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
    if (drag.current && layout) onLayoutDone(layout)
    drag.current = null
  }
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const dir = ARROWS[e.key]
    if (!dir || !layout) return
    e.preventDefault()
    const step = KEY_STEP * (e.shiftKey ? 4 : 1)
    onLayoutDone(moveCard(layout, size, dir[0] * step, dir[1] * step))
  }

  const pct = (n: number, of: number) => `${(n / of) * 100}%`
  const shape = { '--sc-w': width, '--sc-h': height } as CSSProperties
  if (urls.length === 0) return <div className="sc-preview">{!failed && <p className="hint">{share.drawing}</p>}</div>
  return (
    <div className="sc-preview" style={shape}>
      {urls.length > 1 ? (
        <div className="sc-pages" role="group" tabIndex={0} aria-label={share.pagesLabel(urls.length)}>
          {urls.map((u, i) => (
            <img key={u} src={u} alt={share.pageAlt(i + 1, urls.length)} />
          ))}
        </div>
      ) : (
        <div ref={area} className={sticker ? `sc-frame sc-clear ${drawnAs.dark ? 'sc-checks-dark' : 'sc-checks-light'}` : 'sc-frame'}>
          <img src={urls[0]} alt={share.previewAlt} />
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
            />
          )}
        </div>
      )}
      {hint && <p className="hint sc-hold">{share.holdHint}</p>}
    </div>
  )
}
