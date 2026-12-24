// @vitest-environment node
/// <reference types="node" />
// T11.9 "No landing-page class, copy key or file is left unused" (TASKS.md Milestone 11). Read from the source itself, so
// it holds for the next change too. A name counts as used when a component writes it out; the few built at run time
// (`hp-block-${status}`) are listed from their data. Paddle Stack's own styles and copy aren't looked at here.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as content from './config/site'
import type { Cell } from './features/landing/previewData'

const at = (path: string) => resolve(process.cwd(), path)
const read = (path: string) => readFileSync(at(path), 'utf8')
/** Without its comments. `accept="image/*"` and `https://` don't start one. */
const uncomment = (code: string) => code.replace(/(^|[\s{};])\/\*[\s\S]*?\*\//g, '$1').replace(/(^|\s)\/\/.*$/gm, '$1')

/** The site's own modules and stylesheets, without the tests and their set-up. */
const files = readdirSync(at('src'), { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.(tsx?|css)$/.test(file) && !/\.(test|d)\./.test(file) && !file.startsWith('test/'))
  .map((file) => `src/${file}`)
const code = (which: RegExp) => files.filter((file) => which.test(file)).map((file) => uncomment(read(file)))

// ---------- files ----------

/** Everything the entries bring in, lazy pages included. */
function reached(entries: string[]): Set<string> {
  const seen = new Set<string>()
  const todo = entries.map(at)
  for (let file = todo.pop(); file; file = todo.pop()) {
    if (seen.has(file)) continue
    seen.add(file)
    if (!/\.tsx?$/.test(file)) continue
    const source = readFileSync(file, 'utf8')
    const paths = [
      ...source.matchAll(/^\s*(?:import|export)\b(?:[^'";]*?\bfrom)?\s*['"](\.[^'"]+)['"]/gm),
      ...source.matchAll(/\bimport\(\s*['"](\.[^'"]+)['"]\s*\)/g),
    ].map((m) => m[1])
    for (const path of paths) {
      const found = ['', '.ts', '.tsx'].map((end) => resolve(dirname(file), path + end)).find((p) => /\.\w+$/.test(p) && existsSync(p))
      if (!found) throw new Error(`${relative(at('.'), file)} imports ${path}, which isn't there`)
      todo.push(found)
    }
  }
  return new Set([...seen].map((file) => relative(at('.'), file)))
}

describe('no file is left unused (T11.9)', () => {
  it('every module and stylesheet is loaded by the site (main.tsx) or by the Worker (worker.ts)', () => {
    const used = reached(['src/main.tsx', 'src/worker.ts'])
    expect(files.filter((file) => !used.has(file))).toEqual([])
  })

  it('the old sections’ pieces are gone: SectionHead.tsx and Reveal.tsx', () => {
    for (const file of ['SectionHead.tsx', 'Reveal.tsx']) expect(existsSync(at(`src/components/${file}`)), file).toBe(false)
  })

  it('every file in public/ is named by the site, but for the three with a reason', () => {
    const named = [read('index.html'), ...code(/./)].join('\n')
    const left = readdirSync(at('public'), { recursive: true, encoding: 'utf8' })
      .filter((file) => /[^/]\.\w+$/.test(file))
      .filter((file) => !new RegExp(`['"/]${file.split('/').at(-1)!.replace(/\./g, '\\.')}(?![\\w-])`).test(named))
    expect(left.sort()).toEqual([
      'admin-tour/earnings-desktop.png', // court-booking-system's PLATFORM.md §6 keeps the two repos' pictures identical
      'robots.txt', // search engines ask for it
      'sitemap.xml', // named by robots.txt
    ])
  })
})

// ---------- styles ----------

const css = (name: string) => (existsSync(at(`src/styles/${name}`)) ? uncomment(read(`src/styles/${name}`)) : '')

/** The classes a stylesheet has rules for. */
const classesIn = (sheet: string) => {
  const selectors = [...sheet.matchAll(/([^{};]+)\{/g)].map((m) => m[1]).filter((s) => !s.trim().startsWith('@'))
  return [...new Set(selectors.flatMap((s) => [...s.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1])))]
}

describe('no style is left unused (T11.9)', () => {
  /** The classes DayBoard.tsx and BookingPreview.tsx put together, one per status and per kind of hour. */
  const cells: Record<Cell, true> = { free: true, booked: true, picked: true }
  const built = [
    ...Object.values(content.dayBoard.days).flatMap((day) => day.flatMap((c) => c.blocks.map((b) => `hp-block-${b.status}`))),
    ...Object.keys(cells).map((cell) => `hp-cell-${cell}`),
  ]

  it.each(['global.css', 'home.css'])('every class in %s is on something', (name) => {
    // the words of every string in the components: "hp-btn hp-btn-sage", [over && 'hp-over'], `hp-cell …`
    const words = code(/\.tsx$/).flatMap((c) => [...c.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g)].flatMap((m) => (m[1] ?? m[2] ?? m[3]).split(/[^\w-]+/)))
    const used = new Set([...words, ...built])
    const classes = classesIn(css(name))
    expect(classes.length).toBeGreaterThan(20)
    expect(classes.filter((c) => !used.has(c))).toEqual([])
  })

  it.each([
    ['the old section heads', /\.(shead|eyebrow|title|sub)(?![\w-])/],
    ['the fade on scroll', /\.reveal(?![\w-])/],
    ['the centred line', /\.center(?![\w-])/],
    ['the tinted and dark sections', /\bsection\.(white|dark)(?![\w-])/],
    ['the old column of every section but the old hero', /\bsection:not\(\s*\.hero\s*\)/],
  ])('%s are out of the stylesheets', (_, old) => {
    for (const name of ['global.css', 'home.css', 'stack.css']) {
      expect([...css(name).matchAll(new RegExp(old, 'g'))].map((m) => m[0]), name).toEqual([])
    }
  })

  it('every colour and size the homepage’s stylesheets name is used', () => {
    const all = [css('global.css'), css('home.css'), css('stack.css'), ...code(/\.tsx?$/)].join('\n')
    const named = new Set([...`${css('global.css')}\n${css('home.css')}`.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]))
    expect(named.size).toBeGreaterThan(20)
    expect([...named].filter((name) => !new RegExp(`var\\(\\s*${name}(?![\\w-])`).test(all))).toEqual([])
  })
})

// ---------- copy ----------

describe('no copy key is left unused (T11.9)', () => {
  it('every key in src/config/site.ts is read somewhere', () => {
    const components = code(/^src\/(?!config\/).*\.tsx?$/).join('\n')
    const config = code(/^src\/config\/.*\.ts$/).join('\n')
    const isRead = (key: string) =>
      // `site.demoUrl`, in the components or in the config itself; `const { titleNamed } = closing`
      new RegExp(`\\.${key}(?![\\w$])`).test(`${components}\n${config}`) || new RegExp(`[{,]\\s*${key}\\s*(?=[,}:=])`).test(components)
    /** The names the components import from src/config, and those the config itself puts to use. */
    const imported = new Set(
      [...components.matchAll(/import \{([^}]*)\} from ['"][^'"]*\/config\/\w+['"]/g)].flatMap((m) => m[1].split(',').map((n) => n.trim())),
    )
    const inConfig = config.replace(/export \{[^}]*\}/g, '')
    const isUsed = (name: string) => imported.has(name) || new RegExp(`\\b${name}\\b`).test(inConfig.replace(`export const ${name}`, ''))
    /** A group read by a changing key (`dayBoard.notes[view]`): its keys are never written out. */
    const isLookedUp = (key: string) => new RegExp(`\\.${key}\\[`).test(components)

    const left: string[] = []
    const walk = (value: unknown, path: string) => {
      if (Array.isArray(value)) return value.forEach((item) => walk(item, path))
      if (typeof value !== 'object' || value === null) return
      for (const [key, inside] of Object.entries(value)) {
        const parent = path.split('.').at(-1)!
        if (!isLookedUp(parent) && !isRead(key)) left.push(`${path}.${key}`)
        walk(inside, `${path}.${key}`)
      }
    }
    for (const [name, value] of Object.entries(content)) {
      if (name === 'paddleStack') continue // Paddle Stack's own copy
      if (!isUsed(name)) left.push(name)
      walk(value, name)
    }
    expect([...new Set(left)]).toEqual([])
  })
})
