// @vitest-environment node
/// <reference types="node" />
// T11.9 Paddle Stack's styles in a file of their own (TASKS.md Milestone 11): `src/styles/stack.css` holds what was in
// global.css from "Paddle Stack (/paddle-stack)" to its end, with `.faq` and `.chev` (only its guide uses them now) and
// the court colours. The page (StackPage.tsx) and the player's live view (live/PlayerView.tsx) load it, and nothing the
// homepage loads does. How the rules themselves look is tested where it was: paddleStack.t85, StackPage.t86,
// StackPage.courtcard, fonts and fonts.t107a. That the pages look the same needs a browser.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const at = (path: string) => resolve(process.cwd(), path)
const read = (path: string) => readFileSync(at(path), 'utf8')
/** One of the site's stylesheets, without its comments. */
const sheet = (name: string) => read(`src/styles/${name}`).replace(/\/\*[\s\S]*?\*\//g, '')

/** Every file `entry` brings in at once: what it imports, and what that imports. A lazy `import()` isn't followed. */
function loads(entry: string): string[] {
  const seen = new Set<string>()
  const todo = [at(entry)]
  for (let file = todo.pop(); file; file = todo.pop()) {
    if (seen.has(file)) continue
    seen.add(file)
    if (!/\.tsx?$/.test(file)) continue
    const statements = readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\b(?:[^'";]*?\bfrom)?\s*['"](\.[^'"]+)['"]/gm)
    for (const [, path] of statements) {
      const found = ['', '.ts', '.tsx'].map((end) => resolve(dirname(file), path + end)).find((p) => /\.\w+$/.test(p) && existsSync(p))
      if (!found) throw new Error(`${relative(at('.'), file)} imports ${path}, which isn't there`)
      todo.push(found)
    }
  }
  return [...seen].map((file) => relative(at('.'), file)).sort()
}
const sheetsOf = (entry: string) => loads(entry).filter((file) => file.endsWith('.css'))

/** The classes a stylesheet has rules for. */
const classesIn = (css: string) => {
  const selectors = [...css.matchAll(/([^{};]+)\{/g)].map((m) => m[1]).filter((s) => !s.trim().startsWith('@'))
  return new Set(selectors.flatMap((s) => [...s.matchAll(/\.([a-z][\w-]*)/gi)].map((m) => m[1])))
}

describe('what loads which stylesheet (T11.9)', () => {
  it.each(['src/features/stack/StackPage.tsx', 'src/features/stack/live/PlayerView.tsx'])('%s brings stack.css', (page) => {
    expect(sheetsOf(page)).toEqual(['src/styles/stack.css'])
  })

  it('the homepage doesn’t: it loads global.css and home.css', () => {
    expect(existsSync(at('src/styles/stack.css')), 'src/styles/stack.css').toBe(true)
    const first = loads('src/main.tsx')
    // the walk did get to the homepage, and stopped at the lazy pages
    expect(first).toContain('src/features/landing/Hero.tsx')
    expect(first).not.toContain('src/features/stack/StackPage.tsx')
    expect(first.filter((file) => file.endsWith('.css'))).toEqual(['src/styles/global.css', 'src/styles/home.css'])
  })

  it('no stylesheet brings another one in', () => {
    for (const name of ['global.css', 'home.css', 'stack.css']) expect(sheet(name), name).not.toMatch(/@import/i)
  })
})

describe('stack.css has Paddle Stack’s rules (T11.9)', () => {
  it.each([
    ['the page, its guide and its pitch', ['paddle-stack', 'stack-guide', 'stack-guide-grid', 'stack-venue', 'faq', 'chev', 'chipbtn']],
    ['the start screen', ['stack-start', 'stack-formats', 'stack-formats-col', 'stack-format', 'stack-badge', 'st-card', 'st-chip', 'st-switch', 'st-courts', 'st-levels', 'st-bar']],
    ['the board', ['sb-page', 'sb-header', 'sb-court', 'sb-pitch', 'sb-lines', 'sb-side', 'sb-next', 'sb-line', 'sb-row', 'sb-table', 'sb-tabs', 'sb-wide', 'sb-message']],
    ['its sheets and dialogs', ['stack-sheet', 'sb-backdrop', 'sb-sheet', 'sb-score-side', 'sb-key', 'sb-menu-item', 'stack-match-dialog', 'stack-replace-dialog', 'stack-add']],
    ['the court colours', ['tone-1', 'tone-2', 'tone-3', 'tone-4', 'tone-5', 'tone-6']],
    ['the TV board', ['stack-tv', 'stack-tv-head', 'stack-tv-court', 'stack-tv-pitch', 'stack-tv-name', 'stack-tv-streak', 'stack-tv-bottom', 'stack-tv-next', 'stack-tv-qr', 'stack-tv-foot']],
    ['the live link and the player’s view', ['stack-live', 'stack-live-qr', 'stack-handoff-venue', 'stack-viewer', 'stack-viewer-dot', 'stack-teams', 'stack-vs', 'lv-header', 'lv-me', 'lv-court', 'lv-games', 'lv-line', 'lv-actions']],
    ['the recap', ['rc', 'rc-hero', 'rc-podium', 'rc-paddle', 'place-1', 'place-2', 'rc-panel', 'rc-find', 'rc-games', 'rc-actions']],
    ['the card studio', ['sc-studio', 'sc-sizes', 'sc-preview', 'sc-frame', 'sc-box', 'sc-panel', 'sc-tabs', 'sc-choice', 'sc-range', 'sc-actions']],
  ])('%s', (_, names) => {
    const has = classesIn(sheet('stack.css'))
    expect(names.filter((name) => !has.has(name))).toEqual([])
  })

  it.each(['global.css', 'home.css'])('%s has none of them', (name) => {
    const css = sheet(name)
    // `.stack` alone is the forms' column (ReviewForm.tsx), and stays
    const theirs = /^(paddle-stack|stack-.+|(sb|st|lv|rc|sc|tone|place)(-.+)?|chipbtn|faq|chev)$/
    expect([...classesIn(css)].filter((c) => theirs.test(c))).toEqual([])
    expect([...css.matchAll(/--(?:court-\d+|stack-display)\b/g)].map((m) => m[0]), 'its colours and its face').toEqual([])
  })

  it('has no class’s only rules when another page uses that class: those pages don’t load it', () => {
    const elsewhere = readdirSync(at('src'), { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx$/.test(file) && !/\.test\./.test(file) && !file.startsWith('features/stack/'))
      .map((file) => read(`src/${file}`))
    /** The words in every string of a `className="…"` or `className={…}`, the `${…}` in them left out. */
    const classNames = (code: string) =>
      [...code.replace(/\$\{[^}]*\}/g, ' ').matchAll(/\bclassName=("[^"]*"|\{[^}]*\})/g)]
        .flatMap((m) => [...m[1].matchAll(/'([^']*)'|"([^"]*)"|`([^`]*)`/g)])
        .flatMap((m) => (m[1] ?? m[2] ?? m[3]).split(/\s+/))
    const used = new Set(elsewhere.flatMap(classNames))
    for (const known of ['btn', 'page', 'hint', 'hp-foot']) expect(used).toContain(known)
    const everywhere = new Set([...classesIn(sheet('global.css')), ...classesIn(sheet('home.css'))])
    expect([...classesIn(sheet('stack.css'))].filter((c) => used.has(c) && !everywhere.has(c))).toEqual([])
  })
})
