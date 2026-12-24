/// <reference types="node" />
// T11.7 The photo and the logo this repo keeps for two venues (SPEC §6, 2026-12-24): `public_venues` has one picture per
// venue at most, its banner or else its first court photo, of any size and quality (PLATFORM.md §4, `logo_url`).
// The feed alone decides which venues show: src/features/venues/VenuesSection.test.tsx.
// Plan name: `venuePhotos` in src/config/venuePhotos.ts, by slug: `{ photo?: { src, width, height, alt }, logo? }`.
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { venuePhotos } from './venuePhotos'

const file = (src: string) => join(resolve(process.cwd(), 'public'), src)

/** Width and height from a WebP's first chunk (lossy, lossless or extended). */
function webpSize(buf: Buffer): [number, number] {
  expect([buf.toString('latin1', 0, 4), buf.toString('latin1', 8, 12)]).toEqual(['RIFF', 'WEBP'])
  const chunk = buf.toString('latin1', 12, 16)
  if (chunk === 'VP8X') return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1]
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21)
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
  }
  if (chunk === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff]
  throw new Error(`unknown WebP chunk ${chunk}`)
}

describe('venuePhotos (T11.7)', () => {
  it('has Leonard’s photo and Three S’s logo, by slug', () => {
    expect(venuePhotos).toMatchObject({
      leonards: { photo: { src: '/home/leonards.webp', width: 1100, height: 827 } },
      'three-s-paddle-court': { logo: '/home/three-s.webp' },
    })
  })

  it('says in words what each photo shows', () => {
    const photos = Object.values(venuePhotos).flatMap((v) => (v.photo ? [v.photo] : []))
    expect(photos.length).toBeGreaterThan(0)
    for (const photo of photos) expect(photo.alt.trim(), photo.src).not.toBe('')
  })

  it('each photo is there, a WebP of the size it says, give or take a pixel of rounding', () => {
    for (const { photo } of Object.values(venuePhotos)) {
      if (!photo) continue
      expect(existsSync(file(photo.src)), photo.src).toBe(true)
      const [width, height] = webpSize(readFileSync(file(photo.src)))
      expect(Math.abs(width - photo.width), `${photo.src}, width`).toBeLessThanOrEqual(1)
      expect(Math.abs(height - photo.height), `${photo.src}, height`).toBeLessThanOrEqual(1)
    }
  })

  it('each logo is there, a WebP', () => {
    for (const { logo } of Object.values(venuePhotos)) {
      if (!logo) continue
      expect(existsSync(file(logo)), logo).toBe(true)
      expect(Math.min(...webpSize(readFileSync(file(logo)))), logo).toBeGreaterThan(0)
    }
  })

  it('leaves out the demo venue, which is never shown as one of the venues', () => {
    expect(Object.keys(venuePhotos)).not.toContain('claudex-courts')
  })
})
