/**
 * Which player this phone is, per live link (T10.6a): the player's id under the stack's code, on this phone only and
 * never sent. Storage can be missing or throw (private mode, blocked site data): nothing here throws.
 */
export const MY_NAME_STORAGE_KEY = 'plotline.paddle-stack.me'
/** Links are gone after a day, so a few are enough; the oldest is dropped. */
const MAX_LINKS = 10

type Entry = [code: string, playerId: string]

/** What storage refused to keep, for this visit. */
let unsaved: Entry[] | null = null

function read(): Entry[] {
  if (unsaved) return unsaved
  try {
    const data: unknown = JSON.parse(localStorage.getItem(MY_NAME_STORAGE_KEY) ?? '[]')
    if (!Array.isArray(data)) return []
    return data.filter((e): e is Entry => Array.isArray(e) && e.length === 2 && e.every((x) => typeof x === 'string'))
  } catch {
    return []
  }
}

function write(entries: Entry[]): void {
  try {
    if (entries.length === 0) localStorage.removeItem(MY_NAME_STORAGE_KEY)
    else localStorage.setItem(MY_NAME_STORAGE_KEY, JSON.stringify(entries))
    unsaved = null
  } catch {
    unsaved = entries
  }
}

export const loadMyName = (code: string): string | null => read().find(([c]) => c === code)?.[1] ?? null

export function saveMyName(code: string, playerId: string): void {
  write([...read().filter(([c]) => c !== code), [code, playerId] as Entry].slice(-MAX_LINKS))
}

export function clearMyName(code: string): void {
  const entries = read()
  if (entries.some(([c]) => c === code)) write(entries.filter(([c]) => c !== code))
}
