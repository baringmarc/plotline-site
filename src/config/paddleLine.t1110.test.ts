// @vitest-environment node
/// <reference types="node" />
// T11.10 Paddle Stack becomes PaddleLine (TASKS.md Milestone 11; SPEC §6, 2026-12-24, the user's calls): every text a
// visitor reads has the new name, with "by Plotline" in the link previews and on the TV. The address, "stack" as an
// ordinary word, and the names a visitor never sees (storage keys, the TV window's name) stay as they were.
// The menu and the footer: Nav.stack, Nav.t111, Footer.stack and siteFooter.t118. The pages themselves:
// src/features/stack/PaddleLine.t1110.test.tsx.
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import indexHtml from '../../index.html?raw'
import { LIVE_KEY_STORAGE_KEY } from '../features/stack/live/liveKey'
import { MY_NAME_STORAGE_KEY } from '../features/stack/live/myName'
import { CARD_LAYOUT_KEY } from '../features/stack/shareCards/layout'
import { STACK_STORAGE_KEY, VOICE_PREF_KEY } from '../features/stack/storage'
import worker from '../worker'
import { privacy } from './legal'
import { liveStackMeta, paddleStackMeta } from './pageMeta'
import { paddleStack, venues } from './site'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')
/** Without its comments, which may still quote the old name. `accept="image/*"` and `https://` don't start one. */
const uncomment = (code: string) => code.replace(/(^|[\s{};])\/\*[\s\S]*?\*\//g, '$1').replace(/(^|\s)\/\/.*$/gm, '$1')

/** "Paddle Stack", "Paddle stack", "paddle stack", "PaddleStack"; not the address `/paddle-stack` nor the code's `paddleStack`. */
const hasOldName = (text: string) => /paddle\s+stack/i.test(text) || /\bPaddleStack\b/.test(text)

/** Every piece of text in a config module, with where it is. For copy made by a function, the function's own words. */
function texts(value: unknown, path: string): [path: string, text: string][] {
  if (typeof value === 'string') return [[path, value]]
  if (typeof value === 'function') return [[path, uncomment(String(value))]]
  if (value === null || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, inside]) => texts(inside, `${path}.${key}`))
}
const config = import.meta.glob<Record<string, unknown>>(['./*.ts', '!./*.test.ts'], { eager: true })
const copy = Object.entries(config).flatMap(([file, content]) => texts({ ...content }, file))

describe('the old name is gone from what a visitor reads (T11.10)', () => {
  it('no text in src/config says "Paddle Stack", in any case', () => {
    expect(Object.keys(config)).toEqual(expect.arrayContaining(['./legal.ts', './pageMeta.ts', './paddleStack.ts', './site.ts']))
    expect(copy.length).toBeGreaterThan(300)
    expect(copy.filter(([, text]) => hasOldName(text)).map(([path]) => path)).toEqual([])
  })

  it('nor does anything else on the site: no component, no stylesheet, not index.html (comments aside)', () => {
    const files = readdirSync(resolve(process.cwd(), 'src'), { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.(tsx?|css)$/.test(file) && !/\.(test|d)\./.test(file) && !file.startsWith('test/'))
      .map((file) => `src/${file}`)
    expect(files).toContain('src/config/paddleStack.ts')
    const left = files.filter((file) => hasOldName(uncomment(read(file))))
    if (hasOldName(indexHtml.replace(/<!--[\s\S]*?-->/g, ''))) left.push('index.html')
    expect(left).toEqual([])
  })

  it('the new name is always written "PaddleLine"', () => {
    // `paddleline-` starts the saved cards' file names.
    const names = copy.flatMap(([path, text]) => [...text.matchAll(/paddle[\s-]?line(?!-)/gi)].map((m) => [path, m[0]]))
    expect(names.length).toBeGreaterThan(5)
    expect(names.filter(([, name]) => name !== 'PaddleLine')).toEqual([])
  })
})

describe('the new name takes its place (T11.10)', () => {
  it('in the page’s heading, the guide, the player view and the line under the venues', () => {
    expect(paddleStack.title).toBe('PaddleLine')
    expect(paddleStack.guide.title).toBe('How to run open play with PaddleLine')
    expect(paddleStack.viewer.ownStack).toBe('Run your own open play with PaddleLine, free.')
    expect(paddleStack.viewer.ownStackLink).toBe('Open PaddleLine')
    expect(venues.stack.link).toBe('PaddleLine rotates your courts and keeps the score.')
  })

  it('in the TV board’s footer line, with "by Plotline" and the same address', () => {
    expect(paddleStack.tv.footer).toBe('PaddleLine by Plotline · free at plotline.fit/paddle-stack')
  })

  it('in the names of the saved cards’ files, which start with "paddleline-"', () => {
    const { share } = paddleStack
    expect(share.groupFileName).toBe('paddleline-standings.png')
    expect([1, 2, 12].map(share.groupPageFileName)).toEqual([
      'paddleline-standings-1.png',
      'paddleline-standings-2.png',
      'paddleline-standings-12.png',
    ])
    expect(share.playerFileName('Maximo Wenceslao Mañalac')).toBe('paddleline-maximo-wenceslao-manalac.png')
    // a name with no letter or digit a file name can hold
    expect(share.playerFileName('🏓')).toBe('paddleline-player.png')
  })
})

// ---------- link previews ----------

const tags = (html: string, key: string) =>
  (html.match(/<meta\b[^>]*>/gi) ?? [])
    .filter((t) => new RegExp(`\\b(?:name|property)="${key}"`).test(t))
    .map((t) => /\bcontent="([^"]*)"/.exec(t)?.[1] ?? '')
const titles = (html: string) => [...html.matchAll(/<title>([^<]*)<\/title>/gi)].map((m) => m[1])
const canonicals = (html: string) =>
  (html.match(/<link\b[^>]*rel="canonical"[^>]*>/gi) ?? []).map((t) => /\bhref="([^"]*)"/.exec(t)?.[1] ?? '')

/** The page as the Worker sends it, which is all a link preview reads. */
async function sent(path: string): Promise<string> {
  const page = new Response(indexHtml, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } })
  const res = await worker.fetch(new Request(`https://plotline.fit${path}`), { ASSETS: { fetch: () => Promise.resolve(page) } })
  expect(res.status, 'the address stays: no redirect').toBe(200)
  return res.text()
}

describe('the link previews say "PaddleLine by Plotline" (T11.10)', () => {
  it.each(['/paddle-stack', '/paddle-stack/', '/paddle-stack?tv=1', '/paddle-stack?live=k7m2q9'])(
    '%s: the title, og:title and the picture’s description, with the same address and canonical, and indexable',
    async (path) => {
      const html = await sent(path)
      const title = 'PaddleLine by Plotline: a free open-play queue for pickleball'
      expect(titles(html)).toEqual([title])
      expect(tags(html, 'og:title')).toEqual([title])
      expect(tags(html, 'og:image:alt')).toEqual([expect.stringContaining('PaddleLine by Plotline')])
      expect(hasOldName(html)).toBe(false)

      expect(tags(html, 'og:url')).toEqual(['https://plotline.fit/paddle-stack'])
      expect(canonicals(html)).toEqual(['https://plotline.fit/paddle-stack'])
      expect(tags(html, 'og:image')).toEqual(['https://plotline.fit/og-paddle-stack.jpg'])
      expect(tags(html, 'robots')).toEqual([])
    },
  )

  it.each(['/paddle-stack/live/k7m2q9', '/paddle-stack/live/k7m2q9/'])(
    'a live link (%s): the same in its own title, with the same address, and still noindex',
    async (path) => {
      const html = await sent(path)
      const title = 'Live open play board | PaddleLine by Plotline'
      expect(titles(html)).toEqual([title])
      expect(tags(html, 'og:title')).toEqual([title])
      expect(tags(html, 'og:image:alt')).toEqual([expect.stringContaining('PaddleLine by Plotline')])
      expect(hasOldName(html)).toBe(false)

      expect(tags(html, 'og:url')).toEqual(['https://plotline.fit/paddle-stack'])
      expect(tags(html, 'og:image')).toEqual(['https://plotline.fit/og-paddle-stack.jpg'])
      expect(tags(html, 'robots')).toEqual(['noindex'])
      expect(canonicals(html)).toEqual([])
    },
  )

  it('the share picture is a new one, under the same file name', () => {
    // What it shows is for the eye; its size (1200×630) and type are in src/publicFiles.test.ts.
    const old = '677d32f8d1e3be34ce331844200d72dae6fbc16c730d009d50de3769cde98534'
    const now = readFileSync(resolve(process.cwd(), 'public/og-paddle-stack.jpg'))
    expect(createHash('sha256').update(now).digest('hex')).not.toBe(old)
  })
})

// ---------- what stays ----------

describe('what the rename leaves alone (T11.10)', () => {
  it('the storage keys, so a running session, the call-outs, a live link, a picked name and a card layout survive', () => {
    expect({ STACK_STORAGE_KEY, VOICE_PREF_KEY, LIVE_KEY_STORAGE_KEY, MY_NAME_STORAGE_KEY, CARD_LAYOUT_KEY }).toEqual({
      STACK_STORAGE_KEY: 'plotline.paddle-stack',
      VOICE_PREF_KEY: 'plotline.paddle-stack.voice',
      LIVE_KEY_STORAGE_KEY: 'plotline.paddle-stack.live',
      MY_NAME_STORAGE_KEY: 'plotline.paddle-stack.me',
      CARD_LAYOUT_KEY: 'plotline.paddle-stack.card-layout',
    })
  })

  it('the TV window’s name, so a second click still finds the window that is open', () => {
    expect(paddleStack.tv.windowName).toBe('paddle-stack-tv')
  })

  it('the address, in the page’s head and in the link printed on the share cards', () => {
    expect(paddleStackMeta.path).toBe('/paddle-stack')
    expect(liveStackMeta.prefix).toBe('/paddle-stack/live/')
    expect(paddleStack.share.footer).toBe('plotline.fit/paddle-stack')
  })

  it('"stack" as an ordinary word', () => {
    expect(paddleStack.start.submit).toBe('Start the stack')
    expect(paddleStack.viewer.heading).toBe('Live stack')
    expect(paddleStack.viewer.notFound).toMatch(/^This stack has ended\./)
  })
})

// ---------- the privacy notice ----------

describe('the privacy notice (T11.10)', () => {
  const page = privacy('support@example.test')
  const words = page.sections.flatMap((s) => [...(s.paragraphs ?? []), ...(s.list ?? [])])
  const onTurnstile = [page.intro, ...words].flatMap((t) => t.split(/(?<=\.)\s+/)).filter((sentence) => /Turnstile/.test(sentence))

  it('calls it PaddleLine: in the intro, and in the section "Live PaddleLine stacks"', () => {
    expect(page.intro).toContain('PaddleLine’s Go live')
    const live = page.sections.filter((s) => /\blive\b/i.test(s.title))
    expect(live.map((s) => s.title)).toEqual(['Live PaddleLine stacks'])
    expect(live[0].paragraphs?.[0]).toMatch(/^PaddleLine keeps a stack on the organizer’s device\./)
  })

  it('says the contact form uses Turnstile, and Go live too', () => {
    expect(onTurnstile.some((s) => /contact form/i.test(s))).toBe(true)
    expect(onTurnstile.some((s) => /Go live/.test(s))).toBe(true)
    expect(words.join(' ')).toMatch(/Cloudflare processes technical details of your browser and connection/)
  })

  it('doesn’t say the review form does, not even as "both forms" or "the forms"', () => {
    expect(onTurnstile.length).toBeGreaterThan(0)
    expect(onTurnstile.filter((s) => /\bforms\b/i.test(s))).toEqual([])
    // "The review form doesn’t use it" would be true, so only a sentence without a "not" is wrong.
    expect(onTurnstile.filter((s) => /review form/i.test(s) && !/\bnot\b|n[’']t\b/i.test(s))).toEqual([])
  })
})

// ---------- leftovers ----------

describe('the homepage’s dead styles are gone (T11.10, T11.9’s follow-up)', () => {
  const sheets = ['global.css', 'home.css', 'stack.css'].map((name) => uncomment(read(`src/styles/${name}`)))

  it('the rule for a card’s first heading, which no card has', () => {
    expect(sheets.filter((css) => /\.card\s*>\s*h3:first-child/.test(css))).toEqual([])
  })

  it('every hp- class a component writes has a rule (hp-pay-choose and hp-reviews had none)', () => {
    const css = sheets.join('\n')
    const components = readdirSync(resolve(process.cwd(), 'src'), { recursive: true, encoding: 'utf8' }).filter(
      (file) => /\.tsx$/.test(file) && !/\.test\./.test(file),
    )
    // `hp-block-${status}` is put together at run time, so its start isn't a class.
    const written = components.flatMap((file) =>
      [...uncomment(read(`src/${file}`)).matchAll(/(?<![\w-])hp-[\w-]+(?![\w-]|\$\{)/g)].map((m) => ({ file, name: m[0] })),
    )
    expect(written.length).toBeGreaterThan(50)
    expect(written.filter(({ name }) => !new RegExp(`\\.${name}(?![\\w-])`).test(css))).toEqual([])
  })
})
