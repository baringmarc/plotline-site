// Share or download (T5.5, kept for T8.7). T8.7 (SPEC §6 "T8.7 plan gate", 2026-11-18) replaces the T5.5 standings
// image with the group card (src/features/stack/shareCards/), so its layout and drawing tests moved to
// shareCards/cardData.test.ts and shareCards/drawCard.test.ts. Acceptance (T8.7): "tests cover … the share-or-download
// fallback; no network request when making or sharing a card".
//
// Contract: `shareOrDownload(blob, fileName)` → 'shared' | 'downloaded' | 'cancelled' (Web Share with files when
// `navigator.canShare` allows it; AbortError is a cancel; anything else, or no file sharing, downloads through an
// `<a download>` and `URL.createObjectURL`, then revokes the URL after `DOWNLOAD_URL_LIFETIME_MS`, at least 60 s, so
// iOS Safari's "Download?" prompt can still read it: test dispute 2026-11-18). The standings image's own functions
// are gone.
//
// T10.7b (the card studio): Share goes through `shareOrDownloadMany` for one image too, and Save through the new
// `saveImages(images: { blob, fileName }[]): void`, which only downloads. Nothing needs `shareOrDownload` any more, so
// its tests run on `shareOrDownloadMany` with one image, and it may go.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paddleStack } from '../../config/site'
import * as shareImage from './shareImage'

const { share } = paddleStack
/** One image, as the studio shares it. */
const shareOrDownload = (blob: Blob, fileName: string) => shareImage.shareOrDownloadMany([{ blob, fileName }])

/** Catches any network use: fetch, XHR and beacons. */
function watchNetwork() {
  const fetchSpy = vi.fn(() => Promise.reject(new Error('no network in tests')))
  vi.stubGlobal('fetch', fetchSpy)
  const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, 'open')
  const beacon = vi.fn(() => true)
  Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true, writable: true })
  return () => {
    expect(fetchSpy, 'fetch').not.toHaveBeenCalled()
    expect(xhrOpen, 'XMLHttpRequest').not.toHaveBeenCalled()
    expect(beacon, 'sendBeacon').not.toHaveBeenCalled()
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the T5.5 standings image is replaced by the group card (T8.7)', () => {
  it('no longer exports the standings image functions', () => {
    expect(shareImage).not.toHaveProperty('drawStandingsImage')
    expect(shareImage).not.toHaveProperty('standingsImageData')
    expect(shareImage).not.toHaveProperty('imageHeight')
  })

  it('drops the old single file name for the per-player and group names', () => {
    expect(share).not.toHaveProperty('fileName')
    expect(typeof share.groupFileName).toBe('string')
  })
})

// ---------- share or download ----------

const nav = navigator as Navigator & { canShare?: unknown; share?: unknown }

function setNav(key: 'canShare' | 'share', value: unknown) {
  Object.defineProperty(navigator, key, { value, configurable: true, writable: true })
}

function stubDownload() {
  const url = 'blob:http://localhost/standings-1'
  const createObjectURL = vi.fn(() => url)
  const revokeObjectURL = vi.fn()
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true })
  const clicked: { href: string; download: string }[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({ href: this.getAttribute('href') ?? this.href, download: this.download })
  })
  return { url, createObjectURL, revokeObjectURL, clicked }
}

const FILE_NAME = share.groupFileName
const png = () => new Blob(['png'], { type: 'image/png' })

describe('sharing one image (T5.5, T8.7)', () => {
  let saved: { canShare: unknown; share: unknown; create: unknown; revoke: unknown }
  beforeEach(() => {
    saved = { canShare: nav.canShare, share: nav.share, create: URL.createObjectURL, revoke: URL.revokeObjectURL }
  })
  afterEach(() => {
    setNav('canShare', saved.canShare)
    setNav('share', saved.share)
    Object.defineProperty(URL, 'createObjectURL', { value: saved.create, configurable: true, writable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: saved.revoke, configurable: true, writable: true })
  })

  it('shares the PNG as a file with the Web Share API when the browser can share files', async () => {
    const dl = stubDownload()
    const canShare = vi.fn(() => true)
    const shareFn = vi.fn(() => Promise.resolve())
    setNav('canShare', canShare)
    setNav('share', shareFn)

    await expect(shareOrDownload(png(), FILE_NAME)).resolves.toBe('shared')

    expect(canShare).toHaveBeenCalledTimes(1)
    const asked = (canShare.mock.calls[0] as unknown[])[0] as { files: File[] }
    expect(asked.files).toHaveLength(1)
    expect(shareFn).toHaveBeenCalledTimes(1)
    const shared = (shareFn.mock.calls[0] as unknown[])[0] as { files: File[] }
    expect(shared.files).toHaveLength(1)
    const file = shared.files[0]
    expect(file).toBeInstanceOf(File)
    expect(file.name).toBe(FILE_NAME)
    expect(file.type).toBe('image/png')
    expect(dl.clicked).toHaveLength(0)
    expect(dl.createObjectURL).not.toHaveBeenCalled()
  })

  it('returns "cancelled" and does not download when the user cancels the share sheet', async () => {
    const dl = stubDownload()
    setNav('canShare', vi.fn(() => true))
    setNav('share', vi.fn(() => Promise.reject(new DOMException('Share canceled', 'AbortError'))))

    await expect(shareOrDownload(png(), FILE_NAME)).resolves.toBe('cancelled')
    expect(dl.clicked).toHaveLength(0)
    expect(dl.createObjectURL).not.toHaveBeenCalled()
  })

  it('falls back to a download when sharing fails for another reason', async () => {
    const dl = stubDownload()
    setNav('canShare', vi.fn(() => true))
    setNav('share', vi.fn(() => Promise.reject(new DOMException('Not allowed', 'NotAllowedError'))))

    await expect(shareOrDownload(png(), FILE_NAME)).resolves.toBe('downloaded')
    expect(dl.clicked).toEqual([{ href: dl.url, download: FILE_NAME }])
  })

  it('downloads when the browser can’t share files (canShare false)', async () => {
    const dl = stubDownload()
    const shareFn = vi.fn(() => Promise.resolve())
    setNav('canShare', vi.fn(() => false))
    setNav('share', shareFn)

    await expect(shareOrDownload(png(), FILE_NAME)).resolves.toBe('downloaded')
    expect(shareFn).not.toHaveBeenCalled()
    expect(dl.clicked).toEqual([{ href: dl.url, download: FILE_NAME }])
  })

  it('downloads through <a download> and an object URL, then revokes it, when there is no Web Share', async () => {
    vi.useFakeTimers()
    try {
      const dl = stubDownload()
      setNav('canShare', undefined)
      setNav('share', undefined)
      const blob = png()

      await expect(shareOrDownload(blob, FILE_NAME)).resolves.toBe('downloaded')
      expect(dl.createObjectURL).toHaveBeenCalledWith(blob)
      expect(dl.clicked).toEqual([{ href: dl.url, download: FILE_NAME }])
      // Revoked eventually, not right away (how long it stays alive is the next test).
      expect(dl.revokeObjectURL).not.toHaveBeenCalled()
      vi.runAllTimers()
      expect(dl.revokeObjectURL).toHaveBeenCalledWith(dl.url)
    } finally {
      vi.useRealTimers()
    }
  })

  // Test dispute (T8.7, 2026-11-18): iOS Safari asks "Download?" and reads the blob URL only after the tap, so a
  // revoke right after the click killed the download on the user's iPhone. The URL stays alive for
  // DOWNLOAD_URL_LIFETIME_MS (about a minute), then is revoked so it doesn't leak.
  it('keeps the download’s object URL alive for DOWNLOAD_URL_LIFETIME_MS (at least 60 s), then revokes it', async () => {
    const lifetime = (shareImage as { DOWNLOAD_URL_LIFETIME_MS?: unknown }).DOWNLOAD_URL_LIFETIME_MS
    expect(typeof lifetime).toBe('number')
    const ms = lifetime as number
    expect(ms).toBeGreaterThanOrEqual(60_000)

    vi.useFakeTimers()
    try {
      const dl = stubDownload()
      setNav('canShare', undefined)
      setNav('share', undefined)

      await expect(shareOrDownload(png(), FILE_NAME)).resolves.toBe('downloaded')
      expect(dl.clicked).toEqual([{ href: dl.url, download: FILE_NAME }])

      vi.advanceTimersByTime(1_000)
      expect(dl.revokeObjectURL, 'still alive 1 s after the click').not.toHaveBeenCalled()
      vi.advanceTimersByTime(ms - 1_000 - 1)
      expect(dl.revokeObjectURL, 'still alive just before the lifetime ends').not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(dl.revokeObjectURL).toHaveBeenCalledTimes(1)
      expect(dl.revokeObjectURL).toHaveBeenCalledWith(dl.url)
    } finally {
      vi.useRealTimers()
    }
  })

  it('downloads when share exists but canShare does not (no file sharing check)', async () => {
    const dl = stubDownload()
    const shareFn = vi.fn(() => Promise.resolve())
    setNav('canShare', undefined)
    setNav('share', shareFn)

    await expect(shareOrDownload(png(), FILE_NAME)).resolves.toBe('downloaded')
    expect(shareFn).not.toHaveBeenCalled()
    expect(dl.clicked).toHaveLength(1)
  })

  it('makes no network request when sharing or downloading', async () => {
    const check = watchNetwork()
    stubDownload()
    setNav('canShare', vi.fn(() => true))
    setNav('share', vi.fn(() => Promise.resolve()))
    await shareOrDownload(png(), FILE_NAME)
    setNav('canShare', undefined)
    setNav('share', undefined)
    await shareOrDownload(png(), FILE_NAME)
    check()
  })

  it('shares a player card under its own file name', async () => {
    const dl = stubDownload()
    const shareFn = vi.fn(() => Promise.resolve())
    setNav('canShare', vi.fn(() => true))
    setNav('share', shareFn)
    await expect(shareOrDownload(png(), share.playerFileName('Maria'))).resolves.toBe('shared')
    const file = ((shareFn.mock.calls[0] as unknown[])[0] as { files: File[] }).files[0]
    expect(file.name).toBe(share.playerFileName('Maria'))
    expect(file.type).toBe('image/png')
    expect(dl.clicked).toHaveLength(0)
  })

  it('downloads a player card under its own file name when the browser can’t share files', async () => {
    const dl = stubDownload()
    setNav('canShare', undefined)
    setNav('share', undefined)
    await expect(shareOrDownload(png(), share.playerFileName('Maria'))).resolves.toBe('downloaded')
    expect(dl.clicked).toEqual([{ href: dl.url, download: share.playerFileName('Maria') }])
  })
})

// ---------- several images at once (T9.1) ----------
//
// T9.1 (TASKS.md Milestone 9; SPEC §6 2026-12-07): when the standings take more than one image they are "all shared
// together (the share sheet with several files where the browser can, otherwise one download each)". Acceptance:
// "sharing several images (files passed together; download fallback, one per image)".
// Contract (the plan's names): `shareOrDownloadMany(files: { blob, fileName }[])` → 'shared' | 'downloaded' |
// 'cancelled': every file in one `navigator.share({ files })` when `navigator.canShare({ files })` allows it;
// otherwise (or when sharing fails other than by a cancel) one `<a download>` per file, in order, each URL revoked
// after DOWNLOAD_URL_LIFETIME_MS like `shareOrDownload`.

/** Downloads with one object URL per blob, in order. */
function stubDownloads() {
  const urls: string[] = []
  const createObjectURL = vi.fn(() => {
    const url = `blob:http://localhost/card-${urls.length + 1}`
    urls.push(url)
    return url
  })
  const revokeObjectURL = vi.fn()
  Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true, writable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true, writable: true })
  const clicked: { href: string; download: string }[] = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({ href: this.getAttribute('href') ?? this.href, download: this.download })
  })
  return { urls, createObjectURL, revokeObjectURL, clicked }
}

const pageNames = ['paddle-stack-standings-1.png', 'paddle-stack-standings-2.png', 'paddle-stack-standings-3.png']
const threeFiles = () => pageNames.map((fileName, i) => ({ blob: new Blob([`png-${i + 1}`], { type: 'image/png' }), fileName }))

describe('shareOrDownloadMany: several images shared together (T9.1)', () => {
  const many = () => (shareImage as { shareOrDownloadMany?: typeof shareImage.shareOrDownloadMany }).shareOrDownloadMany!
  let saved: { canShare: unknown; share: unknown; create: unknown; revoke: unknown }
  beforeEach(() => {
    saved = { canShare: nav.canShare, share: nav.share, create: URL.createObjectURL, revoke: URL.revokeObjectURL }
  })
  afterEach(() => {
    setNav('canShare', saved.canShare)
    setNav('share', saved.share)
    Object.defineProperty(URL, 'createObjectURL', { value: saved.create, configurable: true, writable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: saved.revoke, configurable: true, writable: true })
  })

  it('is exported next to saveImages (T10.7b)', () => {
    expect(typeof (shareImage as Record<string, unknown>).shareOrDownloadMany).toBe('function')
    expect(typeof (shareImage as Record<string, unknown>).saveImages).toBe('function')
  })

  it('passes every file together in one share sheet when the browser can share them', async () => {
    const dl = stubDownloads()
    const canShare = vi.fn(() => true)
    const shareFn = vi.fn(() => Promise.resolve())
    setNav('canShare', canShare)
    setNav('share', shareFn)
    const files = threeFiles()

    await expect(many()(files)).resolves.toBe('shared')

    // The check is made for all the files at once, not one by one.
    expect(canShare).toHaveBeenCalled()
    const asked = (canShare.mock.calls.at(-1) as unknown[])[0] as { files: File[] }
    expect(asked.files.map((f) => f.name)).toEqual(pageNames)
    expect(shareFn).toHaveBeenCalledTimes(1)
    const shared = (shareFn.mock.calls[0] as unknown[])[0] as { files: File[] }
    expect(shared.files).toHaveLength(3)
    expect(shared.files.map((f) => f.name)).toEqual(pageNames)
    for (const [i, f] of shared.files.entries()) {
      expect(f, pageNames[i]).toBeInstanceOf(File)
      expect(f.type, pageNames[i]).toBe('image/png')
      expect(await f.text(), pageNames[i]).toBe(`png-${i + 1}`)
    }
    expect(dl.clicked).toHaveLength(0)
    expect(dl.createObjectURL).not.toHaveBeenCalled()
  })

  it('downloads each image under its own name, in order, when the browser can’t share several files (canShare false)', async () => {
    const dl = stubDownloads()
    const shareFn = vi.fn(() => Promise.resolve())
    setNav('canShare', vi.fn(() => false))
    setNav('share', shareFn)
    const files = threeFiles()

    await expect(many()(files)).resolves.toBe('downloaded')
    expect(shareFn).not.toHaveBeenCalled()
    expect(dl.createObjectURL).toHaveBeenCalledTimes(3)
    files.forEach((f, i) => expect(dl.createObjectURL).toHaveBeenNthCalledWith(i + 1, f.blob))
    expect(dl.clicked).toEqual(pageNames.map((download, i) => ({ href: dl.urls[i], download })))
  })

  it('downloads one per image when there is no Web Share at all', async () => {
    const dl = stubDownloads()
    setNav('canShare', undefined)
    setNav('share', undefined)
    await expect(many()(threeFiles())).resolves.toBe('downloaded')
    expect(dl.clicked.map((c) => c.download)).toEqual(pageNames)
  })

  it('downloads one per image when share exists but canShare does not', async () => {
    const dl = stubDownloads()
    const shareFn = vi.fn(() => Promise.resolve())
    setNav('canShare', undefined)
    setNav('share', shareFn)
    await expect(many()(threeFiles())).resolves.toBe('downloaded')
    expect(shareFn).not.toHaveBeenCalled()
    expect(dl.clicked).toHaveLength(3)
  })

  it('returns "cancelled" and downloads nothing when the user cancels the share sheet', async () => {
    const dl = stubDownloads()
    setNav('canShare', vi.fn(() => true))
    const shareFn = vi.fn(() => Promise.reject(new DOMException('Share canceled', 'AbortError')))
    setNav('share', shareFn)
    await expect(many()(threeFiles())).resolves.toBe('cancelled')
    expect(shareFn).toHaveBeenCalledTimes(1)
    expect(dl.clicked).toHaveLength(0)
    expect(dl.createObjectURL).not.toHaveBeenCalled()
  })

  it('falls back to one download per image when sharing fails for another reason', async () => {
    const dl = stubDownloads()
    setNav('canShare', vi.fn(() => true))
    setNav('share', vi.fn(() => Promise.reject(new DOMException('Not allowed', 'NotAllowedError'))))
    await expect(many()(threeFiles())).resolves.toBe('downloaded')
    expect(dl.clicked.map((c) => c.download)).toEqual(pageNames)
  })

  it('keeps each download’s object URL alive for DOWNLOAD_URL_LIFETIME_MS, then revokes every one', async () => {
    vi.useFakeTimers()
    try {
      const dl = stubDownloads()
      setNav('canShare', undefined)
      setNav('share', undefined)
      await expect(many()(threeFiles())).resolves.toBe('downloaded')
      expect(dl.clicked).toHaveLength(3)
      vi.advanceTimersByTime(shareImage.DOWNLOAD_URL_LIFETIME_MS - 1)
      expect(dl.revokeObjectURL, 'still alive just before the lifetime ends').not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      vi.runOnlyPendingTimers()
      expect(dl.revokeObjectURL).toHaveBeenCalledTimes(3)
      for (const url of dl.urls) expect(dl.revokeObjectURL).toHaveBeenCalledWith(url)
    } finally {
      vi.useRealTimers()
    }
  })

  it('shares a single image the same way (one file in the sheet, or one download)', async () => {
    const dl = stubDownloads()
    const shareFn = vi.fn(() => Promise.resolve())
    setNav('canShare', vi.fn(() => true))
    setNav('share', shareFn)
    const one = [{ blob: png(), fileName: share.groupFileName }]
    await expect(many()(one)).resolves.toBe('shared')
    const shared = (shareFn.mock.calls[0] as unknown[])[0] as { files: File[] }
    expect(shared.files.map((f) => f.name)).toEqual([share.groupFileName])

    setNav('canShare', undefined)
    setNav('share', undefined)
    await expect(many()(one)).resolves.toBe('downloaded')
    expect(dl.clicked).toEqual([{ href: dl.urls[0], download: share.groupFileName }])
  })

  it('makes no network request when sharing or downloading several images', async () => {
    const check = watchNetwork()
    stubDownloads()
    setNav('canShare', vi.fn(() => true))
    setNav('share', vi.fn(() => Promise.resolve()))
    await many()(threeFiles())
    setNav('canShare', undefined)
    setNav('share', undefined)
    await many()(threeFiles())
    check()
  })
})

// ---------- Save (T10.7b) ----------

describe('saveImages: Save always downloads (T10.7b)', () => {
  let saved: { canShare: unknown; share: unknown; create: unknown; revoke: unknown }
  beforeEach(() => {
    saved = { canShare: nav.canShare, share: nav.share, create: URL.createObjectURL, revoke: URL.revokeObjectURL }
  })
  afterEach(() => {
    setNav('canShare', saved.canShare)
    setNav('share', saved.share)
    Object.defineProperty(URL, 'createObjectURL', { value: saved.create, configurable: true, writable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: saved.revoke, configurable: true, writable: true })
  })

  it('downloads one image under its name, though the browser could share it', () => {
    const dl = stubDownloads()
    const shareFn = vi.fn(() => Promise.resolve())
    setNav('canShare', vi.fn(() => true))
    setNav('share', shareFn)
    const image = { blob: png(), fileName: share.playerFileName('Maximo Wenceslao Mañalac') }
    shareImage.saveImages([image])
    expect(dl.createObjectURL).toHaveBeenCalledExactlyOnceWith(image.blob)
    expect(dl.clicked).toEqual([{ href: dl.urls[0], download: 'paddle-stack-maximo-wenceslao-manalac.png' }])
    expect(shareFn).not.toHaveBeenCalled()
    expect(document.querySelector('a[download]'), 'no link left on the page').toBeNull()
  })

  it('downloads several images in order, each under its own name', () => {
    const dl = stubDownloads()
    const files = threeFiles()
    shareImage.saveImages(files)
    files.forEach((f, i) => expect(dl.createObjectURL).toHaveBeenNthCalledWith(i + 1, f.blob))
    expect(dl.clicked).toEqual(pageNames.map((download, i) => ({ href: dl.urls[i], download })))
  })

  it('keeps each URL alive for DOWNLOAD_URL_LIFETIME_MS, as iOS reads it after its question, then revokes it', () => {
    vi.useFakeTimers()
    try {
      const dl = stubDownloads()
      shareImage.saveImages(threeFiles())
      vi.advanceTimersByTime(shareImage.DOWNLOAD_URL_LIFETIME_MS - 1)
      expect(dl.revokeObjectURL).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(dl.revokeObjectURL.mock.calls).toEqual(dl.urls.map((url) => [url]))
    } finally {
      vi.useRealTimers()
    }
  })

  it('makes no network request', () => {
    const check = watchNetwork()
    stubDownloads()
    shareImage.saveImages(threeFiles())
    check()
  })
})
