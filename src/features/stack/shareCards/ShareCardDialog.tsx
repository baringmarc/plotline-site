/**
 * The share card preview (T8.7): pick story or post, a built-in background or your own photo (with a darkness
 * slider) and a font, see the card, then share it as a file or download it. Everything is drawn on this device.
 * The player card also has three layouts and parts that can be hidden; Tiles and Strip can be dragged and resized in
 * the preview (T8.7b, T10.7a). The font, the layout and the hidden parts are remembered on this device.
 */
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { scoringOf } from '../engine'
import { shareOrDownload, shareOrDownloadMany } from '../shareImage'
import type { Session } from '../types'
import { BACKGROUNDS, DEFAULT_DARKNESS, loadPhoto, releasePhoto, type CardBackground } from './backgrounds'
import { isInAppBrowser } from './inApp'
import { CARD_SIZES, groupCardPages, playerCardData, type CardSize } from './cardData'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import { CARD_FONT_IDS, CARD_FONTS } from './cardFonts'
import {
  CARD_LOOKS,
  LOOK_PARTS,
  MAX_SCALE,
  MIN_SCALE,
  cardBox,
  isMovable,
  loadCardLayout,
  moveCard,
  resetCard,
  resizeCard,
  saveCardLayout,
  setFont,
  setLook,
  showPart,
  type CardLayout,
} from './layout'

const { share } = paddleStack
const L = share.layout
const PHOTO = 'photo'
/** ms to wait after a change before redrawing. */
const REDRAW_DELAY = 120
/** Card pixels an arrow key moves the picked item (four times that with Shift). */
const KEY_STEP = 10
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/** What a card is drawn from. */
interface Choices {
  session: Session
  playerId?: string
  size: CardSize
  choice: string
  photo: CanvasImageSource | null
  darkness: number
  /** The font, and the player card's layout. */
  layout: CardLayout
}

const sameChoices = (a: Choices, b: Choices) =>
  a.session === b.session &&
  a.playerId === b.playerId &&
  a.size === b.size &&
  a.choice === b.choice &&
  a.photo === b.photo &&
  a.darkness === b.darkness &&
  a.layout === b.layout

/** Draws the player's card (with `playerId`), or the group card's images (T9.1: more than one for long standings), dated now. */
function drawFor({ session, playerId, size, choice, photo, darkness, layout }: Choices): Promise<Blob[]> {
  const background: CardBackground = choice === PHOTO && photo ? { kind: 'photo', image: photo } : { kind: 'builtin', id: choice }
  const date = new Date()
  if (playerId) {
    const data = playerCardData(session, playerId, { date })
    if (!data) return Promise.reject(new Error('No such player'))
    return drawPlayerCard(data, { size, background, darkness, layout }).then((blob) => [blob])
  }
  return Promise.all(groupCardPages(session, { date, size }).map((page) => drawGroupCard(page, { size, background, darkness, font: layout.font })))
}

export function ShareCardDialog({ session, playerId, onClose }: { session: Session; playerId?: string; onClose: () => void }) {
  const titleId = useId()
  const [size, setSize] = useState<CardSize>('story')
  const [choice, setChoice] = useState<string>(BACKGROUNDS[0].id)
  const [photo, setPhoto] = useState<CanvasImageSource | null>(null)
  const [darkness, setDarkness] = useState(DEFAULT_DARKNESS)
  // The preview's PNGs (one, or the group card's images) and the choices they were drawn with.
  const [drawn, setDrawn] = useState<{ blobs: Blob[]; key: Choices } | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [layout, setLayout] = useState<CardLayout>(loadCardLayout)
  const drag = useRef<{ pointerId: number; x: number; y: number; from: CardLayout; k: number } | null>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)

  // Read once: whether this is an in-app browser, and whether it's a touch screen.
  const [inApp] = useState(() => typeof navigator !== 'undefined' && isInAppBrowser(navigator.userAgent ?? ''))
  const [touch] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
  const player = playerId ? session.players.find((p) => p.id === playerId) : undefined
  const arranging = Boolean(player)
  // Winner only (T9.3): no points, so the card has no +/−; the saved layout isn't changed.
  const winnerOnly = scoringOf(session) === 'winner'
  const shownLayout = useMemo<CardLayout>(() => (winnerOnly ? showPart(layout, 'diff', false) : layout), [layout, winnerOnly])
  const choices: Choices = { session, playerId, size, choice, photo, darkness, layout: shownLayout }
  const hasTitle = session.title.trim() !== ''
  const box = arranging ? cardBox(shownLayout, size) : null

  // Redraw the preview whenever the card, size, background, darkness or layout changes; a stale draw is dropped.
  useEffect(() => {
    let live = true
    const key: Choices = { session, playerId, size, choice, photo, darkness, layout: shownLayout }
    // A short wait first: dragging the slider then draws once, not once per step (a PNG this size takes a moment).
    const timer = setTimeout(() => {
      drawFor(key).then(
        (blobs) => {
          if (!live) return
          setDrawn({ blobs, key })
          setFailed(false)
        },
        () => {
          if (!live) return
          setDrawn(null)
          setFailed(true)
        },
      )
    }, REDRAW_DELAY)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [session, playerId, size, choice, photo, darkness, shownLayout])

  const blobs = drawn?.blobs ?? null

  // Free the decoded photo when another one replaces it or the dialog closes.
  useEffect(() => () => {
    if (photo) releasePhoto(photo)
  }, [photo])

  // One object URL per drawn image, revoked when they're replaced or the dialog closes.
  const urls = useMemo(() => (blobs ? blobs.map((b) => URL.createObjectURL(b)) : []), [blobs])
  useEffect(() => () => {
    for (const u of urls) URL.revokeObjectURL(u)
  }, [urls])
  const url = urls.length === 1 ? urls[0] : null

  // Focus moves into the dialog and returns to the button that opened it; Escape closes; Tab stays inside.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    return () => opener?.focus?.()
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key !== 'Tab' || !dialogRef.current) return
      const items = [...dialogRef.current.querySelectorAll<HTMLElement>('button, input, [tabindex]:not([tabindex="-1"])')].filter(
        (el) => !(el as HTMLButtonElement).disabled,
      )
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const onPhoto = async (file: File | undefined) => {
    if (!file) return
    try {
      const image = await loadPhoto(file)
      setPhoto(image)
      setChoice(PHOTO)
    } catch {
      setFailed(true)
    }
  }

  /** A layout change: shown at once and saved (if storage fails it still works for the visit). */
  const commit = (next: CardLayout) => {
    setLayout(next)
    saveCardLayout(next)
  }

  /** A box moved or resized as it's shown (a Winner only card hides one part more), without saving that part as hidden. */
  const placed = (next: CardLayout): CardLayout => ({ ...next, hidden: layout.hidden })

  // Dragging the card (mouse, pen or finger): the move is measured from where the drag started, in card pixels.
  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    const area = overlayRef.current?.getBoundingClientRect()
    const k = area && area.width > 0 ? CARD_SIZES[size].width / area.width : 1
    drag.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, from: shownLayout, k }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const dragTo = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return null
    const dx = (e.clientX - d.x) * d.k
    const dy = (e.clientY - d.y) * d.k
    return dx === 0 && dy === 0 ? null : placed(moveCard(d.from, size, dx, dy))
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const next = dragTo(e)
    if (next) setLayout(next)
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const next = dragTo(e)
    if (next) commit(next)
    drag.current = null
  }
  const onPointerCancel = () => {
    if (drag.current) commit(layout)
    drag.current = null
  }

  const onMoveKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const dir = ARROWS[e.key]
    if (!dir) return
    e.preventDefault()
    const step = KEY_STEP * (e.shiftKey ? 4 : 1)
    commit(placed(moveCard(shownLayout, size, dir[0] * step, dir[1] * step)))
  }

  const pct = (n: number, of: number) => `${(n / of) * 100}%`
  const { width: CW, height: CH } = CARD_SIZES[size]
  // A session without a title has no title to show, and a Winner only one no +/−.
  const parts = LOOK_PARTS[layout.look].filter((p) => (p !== 'title' || hasTitle) && (p !== 'diff' || !winnerOnly))

  const onShare = async () => {
    if (!drawn) return
    setFailed(false)
    setBusy(true)
    try {
      // The preview's PNG when it matches what's picked (the usual case, so the share sheet opens at once); otherwise draw it now.
      const cards = sameChoices(drawn.key, choices) ? drawn.blobs : await drawFor(choices)
      if (player) await shareOrDownload(cards[0], share.playerFileName(player.name))
      else
        await shareOrDownloadMany(
          cards.map((blob, i) => ({ blob, fileName: cards.length > 1 ? share.groupPageFileName(i + 1) : share.groupFileName })),
        )
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack-card-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} className="stack-card-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{share.dialogTitle}</h2>
        <div className={`stack-card-preview ${size}`}>
          {url ? (
            <div className="stack-card-frame">
              <img src={url} alt={share.previewAlt} />
              {box && (
                <div ref={overlayRef} className="stack-card-overlay">
                  <button
                    type="button"
                    className="stack-card-item"
                    aria-label={L.move}
                    style={{ left: pct(box.x, CW), top: pct(box.y, CH), width: pct(box.w, CW), height: pct(box.h, CH) }}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerCancel}
                    onKeyDown={onMoveKey}
                  />
                </div>
              )}
            </div>
          ) : urls.length > 1 ? (
            <div className="stack-card-pages">
              {urls.map((u, i) => (
                <div key={u} className="stack-card-frame stack-card-page">
                  <img src={u} alt={share.pageAlt(i + 1, urls.length)} />
                </div>
              ))}
            </div>
          ) : (
            <p className="hint">{failed ? null : share.drawing}</p>
          )}
        </div>
        {!inApp && touch && urls.length > 0 && <p className="hint stack-card-hint">{share.holdHint}</p>}

        <div className="stack-card-options">
          <div role="radiogroup" aria-label={share.fontLabel} className="stack-card-choices">
            <span className="stack-card-label" aria-hidden="true">
              {share.fontLabel}
            </span>
            {CARD_FONT_IDS.map((f) => (
              <label key={f} className="stack-chip-radio">
                <input type="radio" name={`${titleId}-font`} checked={layout.font === f} onChange={() => commit(setFont(layout, f))} />
                {CARD_FONTS[f].label}
              </label>
            ))}
          </div>

          {arranging && (
            <div className="stack-card-arrange">
              <div role="radiogroup" aria-label={L.lookLabel} className="stack-card-choices">
                <span className="stack-card-label" aria-hidden="true">
                  {L.lookLabel}
                </span>
                {CARD_LOOKS.map((look) => (
                  <label key={look} className="stack-chip-radio">
                    <input type="radio" name={`${titleId}-look`} checked={layout.look === look} onChange={() => commit(setLook(layout, look))} />
                    {L.looks[look]}
                  </label>
                ))}
              </div>
              <div role="group" aria-label={L.showLabel} className="stack-card-choices">
                <span className="stack-card-label" aria-hidden="true">
                  {L.showLabel}
                </span>
                {parts.map((p) => (
                  <label key={p} className="stack-chip-radio">
                    <input type="checkbox" checked={!layout.hidden.includes(p)} onChange={(e) => commit(showPart(layout, p, e.target.checked))} />
                    {L.parts[p]}
                  </label>
                ))}
              </div>
              {isMovable(layout.look) && (
                <>
                  <p className="hint">{L.hint}</p>
                  <label className="stack-card-range">
                    {L.size}
                    <input
                      type="range"
                      min={MIN_SCALE}
                      max={MAX_SCALE[layout.look]}
                      step={0.05}
                      value={layout.spots[size][layout.look].scale}
                      onChange={(e) => commit(placed(resizeCard(shownLayout, size, Number(e.target.value))))}
                    />
                  </label>
                  <div>
                    <button type="button" className="btn ghost" onClick={() => commit(placed(resetCard(shownLayout, size)))}>
                      {L.reset}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <div role="radiogroup" aria-label={share.sizeLabel} className="stack-card-choices">
            <span className="stack-card-label" aria-hidden="true">
              {share.sizeLabel}
            </span>
            {(['story', 'post'] as CardSize[]).map((s) => (
              <label key={s} className="stack-chip-radio">
                <input type="radio" name={`${titleId}-size`} checked={size === s} onChange={() => setSize(s)} />
                {share.sizes[s]}
              </label>
            ))}
          </div>

          <div role="radiogroup" aria-label={share.backgroundLabel} className="stack-card-choices">
            <span className="stack-card-label" aria-hidden="true">
              {share.backgroundLabel}
            </span>
            {BACKGROUNDS.map((b) => (
              <label key={b.id} className="stack-chip-radio">
                <input type="radio" name={`${titleId}-bg`} checked={choice === b.id} onChange={() => setChoice(b.id)} />
                {b.label}
              </label>
            ))}
            {photo && (
              <label className="stack-chip-radio">
                <input type="radio" name={`${titleId}-bg`} checked={choice === PHOTO} onChange={() => setChoice(PHOTO)} />
                {share.photoChoice}
              </label>
            )}
          </div>

          <div className="stack-card-photo">
            <label>
              {share.photoLabel}
              <input type="file" accept="image/*" onChange={(e) => void onPhoto(e.target.files?.[0])} />
            </label>
            <p className="hint">{share.photoNote}</p>
          </div>

          {choice === PHOTO && photo && (
            <label className="stack-card-darkness">
              {share.darknessLabel}
              <input type="range" min={0} max={100} step={5} value={darkness} onChange={(e) => setDarkness(Number(e.target.value))} />
            </label>
          )}
        </div>

        {failed && (
          <p className="err" role="alert">
            {share.failed}
          </p>
        )}

        {inApp && <p className="stack-card-inapp">{share.inAppNote}</p>}

        <div className="stack-card-actions">
          <button type="button" className="btn main" disabled={!blobs || busy} onClick={() => void onShare()}>
            {share.shareButton}
          </button>
          <button ref={closeRef} type="button" className="btn ghost" onClick={onClose}>
            {share.close}
          </button>
        </div>
      </div>
    </div>
  )
}
