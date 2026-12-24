import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import { paddleStackMeta, reviewMeta, siteImageAlt, siteTitle } from './pageMeta'
import { hero } from './site'

/** The `content` of one meta tag in index.html, the landing page's own head. */
const landing = (key: string) => new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`).exec(html)?.[1]

// T11.7: what a page with its own title leaves behind when the visitor goes on to the rest of the site.
describe('siteTitle (T11.7)', () => {
  it('is exactly the title in index.html', () => {
    expect([...html.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => m[1])).toEqual([siteTitle])
  })
})

// T11.9: the words for public/og.jpg, the share picture of `/` and `/review`. It shows the new hero's headline over the
// court photo. The file itself: src/publicFiles.test.ts.
describe('siteImageAlt (T11.9)', () => {
  it('is what index.html and /review say of the picture', () => {
    expect(siteImageAlt.trim()).not.toBe('')
    expect(landing('og:image:alt')).toBe(siteImageAlt)
    expect(reviewMeta.imageAlt).toBe(siteImageAlt)
  })

  it('says the headline the picture shows, not the old picture’s', () => {
    expect(hero.title).toBe('Fill your hours.')
    expect(siteImageAlt).toContain(hero.title.replace(/\.$/, ''))
    expect(siteImageAlt).not.toMatch(/online booking for your courts/i)
  })

  it('names no venue: the court is AI-made and stands for none (user, 2026-12-24)', () => {
    expect(siteImageAlt).not.toMatch(/Leonard|Three S\b|PRJ|Claudex/i)
  })

  it('has no amounts, which only the pricing config may set, and offers no trial, sign-up or plan', () => {
    expect(siteImageAlt).not.toMatch(/₱|\bPHP\b|\bpesos?\b|\d/i)
    expect(siteImageAlt).not.toMatch(/trial|sign[ -]?ups?|\/month|per month|\bplans?\b/i)
  })
})

// T11.7: the review form has its own page, with the site's own share picture.
describe('reviewMeta (T11.7)', () => {
  it('names the page, its address and its title', () => {
    expect(reviewMeta).toMatchObject({
      path: '/review',
      title: 'Write a review | Plotline',
      url: 'https://plotline.fit/review',
    })
  })

  it('has a description of its own, about reviews', () => {
    expect(reviewMeta.description).toMatch(/review/i)
    expect(landing('description')).toBeTruthy()
    expect(reviewMeta.description).not.toBe(landing('description'))
  })

  it('shares the site’s own picture, with the words index.html has for it', () => {
    expect(reviewMeta.image).toBe('https://plotline.fit/og.jpg')
    expect(reviewMeta.image).toBe(landing('og:image'))
    expect(reviewMeta.imageAlt).toBe(landing('og:image:alt'))
  })

  it('is for search engines to find', () => {
    expect(reviewMeta.noindex ?? false).toBe(false)
  })

  it('has no amounts, and no trial or sign-up wording', () => {
    const text = `${reviewMeta.title} ${reviewMeta.description}`
    expect(text).not.toMatch(/₱\s?\d/)
    expect(text).not.toMatch(/trial|sign[ -]?up|\/month|per month/i)
  })
})

// T8.8: the share text follows Milestone 8's start screen (singles, six formats). T8.9: pairs can be locked instead
// of a Teams mode, so the text says pairs can be locked rather than naming "fixed pairs".
describe('paddleStackMeta description (T8.8, T8.9)', () => {
  it('names singles or doubles, locked pairs and the new formats', () => {
    const d = paddleStackMeta.description
    expect(d).toMatch(/singles or doubles/i)
    expect(d).toMatch(/\block(ed|s|ing)?\b/i)
    expect(d).toMatch(/pairs?/i)
    expect(d).toMatch(/six formats/i)
    expect(d).toContain('Americano')
    expect(d).toContain('Mexicano')
  })

  it('names no Teams mode (T8.9): no "fixed pairs", no "open queue"', () => {
    expect(paddleStackMeta.description).not.toMatch(/fixed pairs/i)
    expect(paddleStackMeta.description).not.toMatch(/open queue/i)
  })

  it('drops the Milestone 5 format list', () => {
    expect(paddleStackMeta.description).not.toMatch(/Winners stay split up/)
  })

  it('stays short enough for a search snippet', () => {
    expect(paddleStackMeta.description.length).toBeLessThanOrEqual(175)
  })
})
