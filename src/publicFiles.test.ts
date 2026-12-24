// @vitest-environment node
/// <reference types="node" />
// T5.6 Make the stack findable: public/sitemap.xml lists the site's pages, robots.txt points at it, and Paddle
// Stack's share image exists at the size index.html's og:image:width/height declare (1200×630).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const file = (name: string) => resolve(process.cwd(), 'public', name)

/** Width and height from a JPEG's first SOF marker (baseline or progressive). */
function jpegSize(buf: Buffer): [number, number] {
  let i = 2
  while (i < buf.length) {
    if (buf[i] !== 0xff) throw new Error(`bad marker at ${i}`)
    const marker = buf[i + 1]
    const len = buf.readUInt16BE(i + 2)
    if (marker >= 0xc0 && marker <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]
    i += 2 + len
  }
  throw new Error('no SOF marker')
}

describe('public/sitemap.xml (T5.6)', () => {
  it('exists', () => {
    expect(existsSync(file('sitemap.xml'))).toBe(true)
  })

  it('is a sitemaps.org urlset listing exactly /, /paddle-stack, /review (T11.7), /terms and /privacy on plotline.fit', () => {
    const xml = readFileSync(file('sitemap.xml'), 'utf8')
    expect(xml.trimStart().startsWith('<?xml')).toBe(true)
    expect(xml).toMatch(/<urlset\b[^>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/)
    const locs = [...xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)].map((m) => m[1])
    expect([...locs].sort()).toEqual(['', 'paddle-stack', 'privacy', 'review', 'terms'].map((path) => `https://plotline.fit/${path}`))
  })
})

describe('public/robots.txt (T5.6)', () => {
  it('lists the sitemap and still allows everything', () => {
    const txt = readFileSync(file('robots.txt'), 'utf8')
    const lines = txt.split(/\r?\n/).map((l) => l.trim())
    expect(lines).toContain('Sitemap: https://plotline.fit/sitemap.xml')
    expect(lines).toContain('User-agent: *')
    expect(lines).toContain('Allow: /')
    expect(lines.some((l) => /^Disallow:\s*\/\S*/i.test(l))).toBe(false)
  })
})

describe('public/home: the hero photo (T11.1)', () => {
  // AI-made, and it goes live as it is (user, 2026-12-24). A real venue's would take the same names: these hold for it too.
  const MAX_BYTES = 200_000

  it.each(['home/hero.webp', 'home/hero-phone.webp'])('%s exists, is a WebP and is at most 200 kB', (name) => {
    expect(existsSync(file(name))).toBe(true)
    const buf = readFileSync(file(name))
    expect(buf.toString('latin1', 0, 4)).toBe('RIFF')
    expect(buf.toString('latin1', 8, 12)).toBe('WEBP')
    expect(buf.byteLength).toBeLessThanOrEqual(MAX_BYTES)
  })

  it('the phone’s photo is the smaller file', () => {
    expect(readFileSync(file('home/hero-phone.webp')).byteLength).toBeLessThan(readFileSync(file('home/hero.webp')).byteLength)
  })
})

describe.each(['og.jpg', 'og-paddle-stack.jpg'])('public/%s, a share image (T5.6, T11.9)', (name) => {
  it('exists and is a JPEG', () => {
    expect(existsSync(file(name))).toBe(true)
    const buf = readFileSync(file(name))
    expect([buf[0], buf[1], buf[2]]).toEqual([0xff, 0xd8, 0xff])
  })

  it('is 1200×630, the size the page head declares', () => {
    const buf = readFileSync(file(name))
    expect(jpegSize(buf)).toEqual([1200, 630])
  })

  it('stays under Facebook’s 8 MB limit for share images', () => {
    expect(readFileSync(file(name)).byteLength).toBeLessThan(8 * 1024 * 1024)
  })
})

describe('public/og.jpg matches the new homepage (T11.9)', () => {
  it('is no longer the picture from before the redesign ("Online booking for your courts, free for your venue")', () => {
    // What the new one shows is for the eye; its words are `siteImageAlt` (src/config/pageMeta.test.ts).
    const old = '408fd0f5d5d5523fd63e9702a871fb74b22c43a74b99b1efc41a4c3b606c063b'
    expect(createHash('sha256').update(readFileSync(file('og.jpg'))).digest('hex')).not.toBe(old)
  })
})
