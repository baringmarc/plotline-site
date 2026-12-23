/**
 * Shares a card (T5.5, kept for T8.7's share cards in ./shareCards): as a file through the phone's share sheet where
 * the browser can, otherwise as a download. Nothing is uploaded.
 */

/**
 * How long a download's object URL stays alive. iOS Safari asks "Download?" and reads the URL only after the tap,
 * so revoking it at once makes Share do nothing there (T8.7 by-eye check, 2026-11-18).
 */
export const DOWNLOAD_URL_LIFETIME_MS = 60_000

/**
 * Shares images in one share sheet where the browser can (more than one, T9.1: standings that take more than one image),
 * otherwise downloads each of them.
 */
export async function shareOrDownloadMany(
  images: { blob: Blob; fileName: string }[],
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const files = images.map(({ blob, fileName }) => new File([blob], fileName, { type: 'image/png' }))
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (typeof nav.canShare === 'function' && typeof nav.share === 'function' && nav.canShare({ files })) {
    try {
      await nav.share({ files })
      return 'shared'
    } catch (err) {
      if ((err as { name?: string } | null)?.name === 'AbortError') return 'cancelled'
      // Any other failure: fall back to downloads.
    }
  }
  for (const { blob, fileName } of images) download(blob, fileName)
  return 'downloaded'
}

/** Downloads the images, without asking the share sheet (the card studio's Save, T10.7b). */
export function saveImages(images: { blob: Blob; fileName: string }[]): Promise<'downloaded'> {
  for (const { blob, fileName } of images) download(blob, fileName)
  return Promise.resolve('downloaded')
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS)
}
