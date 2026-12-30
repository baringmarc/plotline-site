import { useState, type RefObject } from 'react'
import { paddleStack } from '../../config/paddleStack'
import { Icon } from './Icon'
import { GoLivePanel } from './live/GoLivePanel'
import type { LiveController } from './live/useLiveStack'
import { MenuItem } from './MenuItem'
import { Sheet } from './Sheet'
import type { Session } from './types'
import { useWide } from './useWide'
import { announce, callOutText } from './voice'

const { session: copy, board, end, tv, voice } = paddleStack

interface SessionHeaderProps {
  session: Session
  live: LiveController
  headingRef: RefObject<HTMLHeadingElement | null>
  speakable: boolean
  voiceOn: boolean
  onVoice: (on: boolean) => void
  onTv: () => void
  /** Undefined when there is nothing to undo. */
  onUndo: (() => void) | undefined
  onEnd: () => void
  onRestart: () => void
}

/** The running session's own header (T10.3a): its title and size, the live status, and a menu for everything else. */
export function SessionHeader({ session, live, headingRef, speakable, voiceOn, onVoice, onTv, onUndo, onEnd, onRestart }: SessionHeaderProps) {
  const [open, setOpen] = useState<'menu' | 'live' | 'end' | null>(null)
  const close = () => setOpen(null)
  const wide = useWide()
  const format = paddleStack.formats.find((f) => f.id === session.format)?.label
  const players = session.players.filter((p) => p.status !== 'removed').length
  const liveState = !live.key ? 'off' : live.status?.state === 'reconnecting' ? 'reconnecting' : live.status?.state === 'stopped' ? 'stopped' : 'on'
  /** Closes the menu, then runs the item. */
  const item = (run: () => void) => () => {
    close()
    run()
  }
  return (
    <header className="sb-header">
      <img className="sb-logo" src="/logo.svg" alt="" />
      <div className="sb-heading">
        <h1 ref={headingRef} tabIndex={-1}>
          {session.title || paddleStack.title}
        </h1>
        <p>{[format, copy.players(players)].filter(Boolean).join(', ')}</p>
        {live.key?.cohost && <p className="cohost-you">{copy.cohost}</p>}
      </div>
      <button type="button" className={`sb-live-btn ${liveState}`} onClick={() => setOpen('live')}>
        {copy.live[liveState]}
      </button>
      {wide && (
        <>
          <button type="button" className="sb-soft-btn sb-header-btn" onClick={onTv}>
            <Icon name="tv" size={20} />
            {tv.open}
          </button>
          <button type="button" className="sb-soft-btn sb-header-btn dark" onClick={() => setOpen('end')}>
            {end.button}
          </button>
        </>
      )}
      <button type="button" className="sb-icon-btn sb-menu-btn" aria-label={copy.menu} onClick={() => setOpen('menu')}>
        <Icon name="more" />
      </button>

      {open === 'menu' && (
        <Sheet title={copy.menu} onClose={close}>
          <div className="sb-menu">
            <MenuItem icon="undo" label={board.undo} hint={copy.undoHint} disabled={!onUndo} onClick={item(() => onUndo?.())} />
            <MenuItem icon="tv" label={tv.open} hint={copy.tvHint} onClick={item(onTv)} />
            <MenuItem icon="window" label={tv.openWindow} hint={copy.windowHint} onClick={item(() => window.open('/paddle-stack?tv=1', tv.windowName))} />
            <div className="sb-menu-voice">
              <Icon name="sound" />
              <label className="check">
                <input
                  type="checkbox"
                  aria-describedby="stack-voice-hint"
                  checked={speakable && voiceOn}
                  disabled={!speakable}
                  onChange={(e) => onVoice(e.target.checked)}
                />
                <b>{voice.label}</b>
              </label>
              <button
                type="button"
                className="chipbtn"
                disabled={!speakable}
                onClick={() => announce(callOutText(voice.sample.court, voice.sample.a, voice.sample.b))}
              >
                {voice.test}
              </button>
              <small className="hint" id="stack-voice-hint">
                {voice.hint}
              </small>
              {!speakable && <p className="hint">{voice.unsupported}</p>}
            </div>
            <MenuItem icon="link" label={live.key ? copy.live.title : copy.live.off} hint={copy.liveHint} onClick={() => setOpen('live')} />
            <MenuItem icon="end" label={end.button} hint={copy.endHint} onClick={() => setOpen('end')} />
            <MenuItem icon="restart" label={paddleStack.restart} hint={copy.restartHint} warn onClick={item(onRestart)} />
          </div>
        </Sheet>
      )}
      {open === 'live' && (
        <Sheet title={copy.live.title} onClose={close}>
          <GoLivePanel session={session} live={live} />
        </Sheet>
      )}
      {open === 'end' && (
        <Sheet role="alertdialog" title={end.confirm} onClose={close}>
          <div className="sb-confirm">
            <button type="button" className="btn main" onClick={item(onEnd)}>
              {end.yes}
            </button>
            <button type="button" className="btn ghost" onClick={close}>
              {end.no}
            </button>
          </div>
        </Sheet>
      )}
    </header>
  )
}
