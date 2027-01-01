/** The board's line icons (T10.3a), drawn in the current text colour and always beside or behind a text label. */
const PATHS = {
  close: 'M6 6l12 12M18 6L6 18',
  undo: 'M4 9h10a6 6 0 010 12h-3M4 9l4-4M4 9l4 4',
  tv: 'M4 5h16v11H4zM9 20h6M12 16v4',
  window: 'M4 7h12v12H4zM9 4h11v11',
  sound: 'M4 10v4h4l5 4V6l-5 4zM17 9a4 4 0 010 6',
  link: 'M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1',
  end: 'M6 4v16M6 5h12l-3 4 3 4H6',
  restart: 'M5 12a7 7 0 107-7H7M7 5l3-3M7 5l3 3',
  swap: 'M4 8h14l-3-3M20 16H6l3 3',
  court: 'M4 6h16v12H4zM12 6v12',
  share: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8',
  save: 'M12 4v11M8 11l4 4 4-4M5 20h14',
  photo: 'M3 6h18v13H3zM3 16l5-5 4 4 3-3 6 5M15 10h.01',
  pair: 'M5 9a3 3 0 106 0 3 3 0 10-6 0M13 9a3 3 0 106 0 3 3 0 10-6 0M3 19c0-3 2-5 5-5s4 1 4 2c0-1 1-2 4-2s5 2 5 5',
  pause: 'M9 6v12M15 6v12',
  next: 'M9 5l7 7-7 7',
  expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  search: 'M4 11a7 7 0 1014 0 7 7 0 10-14 0M16.5 16.5L21 21',
} as const

export type IconName = keyof typeof PATHS | 'more'

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg className="sb-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      {name === 'more' ? (
        <>
          <circle cx="5" cy="12" r="1.2" />
          <circle cx="12" cy="12" r="1.2" />
          <circle cx="19" cy="12" r="1.2" />
        </>
      ) : (
        <path d={PATHS[name]} />
      )}
    </svg>
  )
}
