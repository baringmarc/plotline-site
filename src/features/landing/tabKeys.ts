/** A tablist's keys (WAI-ARIA tabs): arrows wrap, Home and End jump. Null for any other key. */
export function nextTab(key: string, i: number, last: number): number | null {
  if (key === 'ArrowRight' || key === 'ArrowDown') return i === last ? 0 : i + 1
  if (key === 'ArrowLeft' || key === 'ArrowUp') return i === 0 ? last : i - 1
  if (key === 'Home') return 0
  if (key === 'End') return last
  return null
}
