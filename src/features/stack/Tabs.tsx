import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'

interface Tab<Id extends string> {
  id: Id
  label: string
  panel: ReactNode
}

interface TabsProps<Id extends string> {
  label: string
  tabs: Tab<Id>[]
  open: Id
  onOpen: (id: Id) => void
  /** Room for every section at once: no tab bar, and none is hidden. */
  wide: boolean
  /** The class names' start: the board's (`sb`) or the card studio's (`sc`, T10.7b). */
  look?: 'sb' | 'sc'
}

/**
 * The board's sections (T10.3b). On a phone one at a time, with the tab bar at the bottom, under a thumb; on a wide
 * screen all of them. The sections stay the same elements either way, so turning a tablet keeps an open sheet and a
 * half-typed name.
 */
export function Tabs<Id extends string>({ label, tabs, open, onOpen, wide, look = 'sb' }: TabsProps<Id>) {
  const id = useId()
  const bar = useRef<HTMLDivElement>(null)
  const move = (e: KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.id === open)
    const to = { ArrowRight: (at + 1) % tabs.length, ArrowLeft: (at + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    onOpen(tabs[to].id)
    bar.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to].focus()
  }
  return (
    <div className={`${look}-${wide ? 'wide' : 'tabbed'}`}>
      {!wide && (
        <div ref={bar} className={`${look}-tabs`} role="tablist" aria-label={label} onKeyDown={move}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`${id}-${t.id}`}
              aria-selected={t.id === open}
              aria-controls={`${id}-${t.id}-panel`}
              tabIndex={t.id === open ? 0 : -1}
              onClick={() => onOpen(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      {tabs.map((t) => (
        <div
          key={t.id}
          className={look === 'sb' ? `sb-panel sb-panel-${t.id}` : 'sc-tab'}
          {...(!wide && { role: 'tabpanel', id: `${id}-${t.id}-panel`, 'aria-labelledby': `${id}-${t.id}`, hidden: t.id !== open })}
        >
          {t.panel}
        </div>
      ))}
    </div>
  )
}
