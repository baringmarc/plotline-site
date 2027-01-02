/**
 * The card studio (T8.7, T10.7b): a large preview, Story or Post, and tabs for the font, the court (or your own photo),
 * the layout and what's shown, with Save and Share always in view; the preview opens full screen (T13.1). Everything is drawn on this device; the font, the
 * layout and the hidden parts are remembered on it. The standings card has a font, a court and a size.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { paddleStack } from '../../../config/paddleStack'
import { scoringOf } from '../engine'
import { Sheet } from '../Sheet'
import { Tabs } from '../Tabs'
import type { Session } from '../types'
import { BACKGROUNDS, cardTheme, DEFAULT_DARKNESS, loadPhoto, releasePhoto, type CardBackground } from './backgrounds'
import { CardActions, type Send } from './CardActions'
import { groupCardPages, playerCardData, type CardSize } from './cardData'
import { CardFullScreen } from './CardFullScreen'
import { CardPreview } from './CardPreview'
import { drawGroupCard, drawPlayerCard } from './drawCard'
import { isInAppBrowser } from './inApp'
import { loadCardLayout, saveCardLayout, showPart, type CardLayout } from './layout'
import type { DrawnAs } from './picture'
import { CourtTab, FontTab, LayoutTab, PHOTO, ShowTab } from './StudioTabs'

const { share } = paddleStack
/** ms to wait after a change before redrawing. */
const REDRAW_DELAY = 120

type TabId = 'font' | 'court' | 'layout' | 'show'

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

/** The PNGs (one, or the standings card's images) and the choices they were drawn with. */
interface Drawn {
  blobs: Blob[]
  key: Choices
}

const sameChoices = (a: Choices, b: Choices) => (Object.keys(a) as (keyof Choices)[]).every((k) => a[k] === b[k])
/** The same picks, on a board that may have moved on. */
const samePicks = (a: Choices, b: Choices) => sameChoices({ ...a, session: b.session }, b)

const backgroundOf = (choice: string, photo: CanvasImageSource | null): CardBackground =>
  choice === PHOTO && photo ? { kind: 'photo', image: photo } : { kind: 'builtin', id: choice }

const playerOf = ({ session, playerId }: Choices) => session.players.find((p) => p.id === playerId)

const drawnAs = (c: Choices): DrawnAs => ({ size: c.size, look: playerOf(c) ? c.layout.look : null, dark: cardTheme(backgroundOf(c.choice, c.photo)).dark })

/** The pictures with the names they're saved and shared under. */
function named({ blobs, key }: Drawn) {
  const player = playerOf(key)
  return blobs.map((blob, i) => ({
    blob,
    fileName: player ? share.playerFileName(player.name) : blobs.length > 1 ? share.groupPageFileName(i + 1) : share.groupFileName,
  }))
}

/** Draws the player's card (with `playerId`), or the standings card's images (T9.1: more than one for a long list), dated now. */
function drawFor({ session, playerId, size, choice, photo, darkness, layout }: Choices): Promise<Blob[]> {
  const background = backgroundOf(choice, photo)
  const date = new Date()
  if (playerId) {
    const data = playerCardData(session, playerId, { date })
    if (!data) return Promise.reject(new Error('No such player'))
    return drawPlayerCard(data, { size, background, darkness, layout }).then((blob) => [blob])
  }
  return Promise.all(groupCardPages(session, { date, size }).map((page) => drawGroupCard(page, { size, background, darkness, font: layout.font })))
}

export function ShareCardDialog({ session, playerId, onClose }: { session: Session; playerId?: string; onClose: () => void }) {
  const id = useId()
  const [tab, setTab] = useState<TabId>('font')
  const [size, setSize] = useState<CardSize>('story')
  const [choice, setChoice] = useState<string>(BACKGROUNDS[0].id)
  const [photo, setPhoto] = useState<CanvasImageSource | null>(null)
  const [darkness, setDarkness] = useState(DEFAULT_DARKNESS)
  const [layout, setLayout] = useState<CardLayout>(loadCardLayout)
  const [drawn, setDrawn] = useState<Drawn | null>(null)
  // The card asked for full screen: the image tapped, and the pictures it opened with, which a later redraw doesn't
  // change. There are none yet while the preview still shows what was picked before; picking something else drops it.
  const [full, setFull] = useState<{ page: number; asked: Choices; drawn: Drawn | null } | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const panel = useRef<HTMLDivElement>(null)

  // Read once: whether this is an in-app browser, and whether it's a touch screen.
  const [inApp] = useState(() => typeof navigator !== 'undefined' && isInAppBrowser(navigator.userAgent ?? ''))
  const [touch] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
  const player = playerId ? session.players.find((p) => p.id === playerId) : undefined
  // Winner only (T9.3): no points, so the card has no +/−; the saved layout isn't changed.
  const winnerOnly = scoringOf(session) === 'winner'
  const shown = useMemo(() => (winnerOnly ? showPart(layout, 'diff', false) : layout), [layout, winnerOnly])
  // A sticker has its own shape, so there's no size to pick, and no background, so a photo waits for another layout.
  const sticker = Boolean(player) && layout.look === 'sticker'
  const picked = sticker && choice === PHOTO ? BACKGROUNDS[0].id : choice
  const choices = useMemo<Choices>(
    () => ({ session, playerId, size, choice: picked, photo, darkness, layout: shown }),
    [session, playerId, size, picked, photo, darkness, shown],
  )

  // Redraw the preview whenever a choice changes; a stale draw is dropped.
  useEffect(() => {
    let live = true
    // A short wait first: dragging a slider then draws once, not once per step (a PNG this size takes a moment).
    const timer = setTimeout(() => {
      drawFor(choices).then(
        (blobs) => {
          if (!live) return
          const next = { blobs, key: choices }
          setDrawn(next)
          setFull((f) => (!f || f.drawn ? f : samePicks(f.asked, choices) ? { ...f, drawn: next } : null))
          setFailed(false)
        },
        () => {
          if (!live) return
          setDrawn(null)
          setFull((f) => (f?.drawn ? f : null))
          setFailed(true)
        },
      )
    }, REDRAW_DELAY)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [choices])

  // Free the decoded photo when another one replaces it or the studio closes.
  useEffect(() => () => {
    if (photo) releasePhoto(photo)
  }, [photo])

  const onPhoto = async (file: File) => {
    try {
      setPhoto(await loadPhoto(file))
      setChoice(PHOTO)
    } catch {
      setFailed(true)
    }
  }

  /** A layout changed as it's shown (a Winner only card hides one part more), without saving that part as hidden. */
  const placed = (next: CardLayout): CardLayout => ({ ...next, hidden: layout.hidden })

  /** A layout change: shown at once and saved (if storage fails it still works for the visit). */
  const commit = (next: CardLayout) => {
    setLayout(next)
    saveCardLayout(next)
  }

  const send = async (how: Send) => {
    if (!drawn) return
    setFailed(false)
    setBusy(true)
    try {
      // The preview's PNG when it matches what's picked (the usual case, so the share sheet opens at once); otherwise draw it now.
      await how(named(sameChoices(drawn.key, choices) ? drawn : { blobs: await drawFor(choices), key: choices }))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const font = { id: 'font' as const, label: share.tabs.font, panel: <FontTab layout={layout} onChange={commit} /> }
  const court = {
    id: 'court' as const,
    label: share.tabs.court,
    panel: (
      <CourtTab choice={picked} onChoice={setChoice} photos={!sticker} hasPhoto={photo !== null} onPhoto={(f) => void onPhoto(f)} darkness={darkness} onDarkness={setDarkness} />
    ),
  }
  const playerTabs = [
    { id: 'layout' as const, label: share.tabs.layout, panel: <LayoutTab layout={shown} size={size} onChange={(next) => commit(placed(next))} /> },
    {
      id: 'show' as const,
      label: share.tabs.show,
      panel: <ShowTab layout={layout} onChange={commit} hasTitle={session.title.trim() !== ''} hasPoints={!winnerOnly} />,
    },
  ]

  const opened = full?.drawn
  return (
    <Sheet
      title={share.dialogTitle}
      onClose={onClose}
      className="sc-studio"
      actions={
        !sticker && (
          <div role="radiogroup" aria-label={share.sizeLabel} className="sc-sizes">
            {(['story', 'post'] as const).map((s) => (
              <label key={s}>
                <input type="radio" name={`${id}-size`} checked={size === s} onChange={() => setSize(s)} />
                {share.sizes[s]}
              </label>
            ))}
          </div>
        )
      }
    >
      <CardPreview
        blobs={drawn?.blobs ?? null}
        drawnAs={drawnAs(drawn?.key ?? choices)}
        failed={failed}
        size={size}
        layout={player ? shown : null}
        onLayout={(next) => setLayout(placed(next))}
        onLayoutDone={(next) => commit(placed(next))}
        onOpen={(page) => setFull({ page, asked: choices, drawn: drawn && sameChoices(drawn.key, choices) ? drawn : null })}
      />
      <div ref={panel} className="sc-panel">
        <Tabs label={share.dialogTitle} look="sc" wide={false} open={tab} onOpen={setTab} tabs={player ? [font, court, ...playerTabs] : [font, court]} />
        {failed && (
          <p className="err" role="alert">
            {share.failed}
          </p>
        )}
        {inApp && <p className="sc-inapp">{share.inAppNote}</p>}
        <CardActions disabled={!drawn || busy} onSend={(how) => void send(how)} />
      </div>
      {opened && (
        <CardFullScreen
          blobs={opened.blobs}
          drawnAs={drawnAs(opened.key)}
          startAt={Math.min(full.page, opened.blobs.length - 1)}
          note={inApp ? share.full.inAppNote : touch ? share.full.holdNote : undefined}
          send={(how) => how(named(opened))}
          onClose={() => setFull(null)}
          // The button that opened it goes while a card can't be drawn.
          fallbackFocus={() => panel.current?.closest<HTMLElement>('.sb-sheet') ?? null}
        />
      )}
    </Sheet>
  )
}
