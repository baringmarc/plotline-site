/** Copies text; false where the page has no clipboard (plain http, an old browser) or isn't allowed to use it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
