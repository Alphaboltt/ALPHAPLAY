import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { test } from 'node:test'
import {
  PAGE_META,
  SITE_ORIGIN,
  applyPageMeta,
  canonicalFor,
  isNoIndexPath,
  normalizePathname,
  resolvePageMeta,
} from './seo.js'

const projectRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)))

// Minimal document stub covering exactly what applyPageMeta uses.
function fakeDocument() {
  const elements = []
  const makeElement = (tagName) => ({
    tagName: tagName.toUpperCase(),
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value
    },
    getAttribute(name) {
      return this.attributes[name] ?? null
    },
  })
  return {
    title: '',
    elements,
    createElement: makeElement,
    head: {
      appendChild(element) {
        elements.push(element)
        return element
      },
      querySelector(selector) {
        const match = selector.match(/^(\w+)\[(\w+)="([^"]+)"\]$/)
        if (!match) return null
        const [, tag, attr, value] = match
        return (
          elements.find(
            (element) => element.tagName === tag.toUpperCase() && element.attributes[attr] === value,
          ) || null
        )
      },
    },
    find(selector) {
      return this.head.querySelector(selector)
    },
  }
}

test('PAGE_META covers every public page with a title and description', () => {
  for (const path of ['/', '/movies', '/tv-shows', '/anime', '/search', '/privacy', '/terms', '/dmca', '/about']) {
    assert.ok(PAGE_META[path], `missing PAGE_META for ${path}`)
    assert.match(PAGE_META[path].title, /ALPHAPLAY/)
    assert.ok(PAGE_META[path].description.length > 10)
  }
})

test('normalizePathname strips query, hash and trailing slashes', () => {
  assert.equal(normalizePathname('/'), '/')
  assert.equal(normalizePathname('/movies/'), '/movies')
  assert.equal(normalizePathname('/search?q=dune'), '/search')
  assert.equal(normalizePathname('/anime#top'), '/anime')
  assert.equal(normalizePathname(''), '/')
  assert.equal(normalizePathname(undefined), '/')
})

test('canonicalFor builds absolute canonical URLs on the site origin', () => {
  assert.equal(canonicalFor('/'), 'https://alphaplay.vercel.app/')
  assert.equal(canonicalFor('/movies'), 'https://alphaplay.vercel.app/movies')
  assert.equal(canonicalFor('/tv-shows/'), 'https://alphaplay.vercel.app/tv-shows')
  assert.equal(SITE_ORIGIN, 'https://alphaplay.vercel.app')
})

test('admin and watch paths are noindex, public pages are indexable', () => {
  assert.equal(isNoIndexPath('/admin'), true)
  assert.equal(isNoIndexPath('/admin/users'), true)
  assert.equal(isNoIndexPath('/watch'), true)
  assert.equal(isNoIndexPath('/watch/movie/123'), true)
  assert.equal(isNoIndexPath('/'), false)
  assert.equal(isNoIndexPath('/movies'), false)
  assert.equal(isNoIndexPath('/watchlist'), false)
  assert.equal(resolvePageMeta('/watch/movie/123').robots, 'noindex, nofollow')
  assert.equal(resolvePageMeta('/movies').robots, 'index, follow')
})

test('resolvePageMeta returns page meta and falls back for unknown paths', () => {
  const movies = resolvePageMeta('/movies')
  assert.equal(movies.title, 'Movies — ALPHAPLAY')
  assert.equal(movies.canonical, 'https://alphaplay.vercel.app/movies')

  const unknown = resolvePageMeta('/some-title')
  assert.equal(unknown.title, PAGE_META['/'].title)
  assert.equal(unknown.canonical, 'https://alphaplay.vercel.app/some-title')
})

test('applyPageMeta creates missing tags and sets title, canonical and og fields', () => {
  const doc = fakeDocument()
  const meta = applyPageMeta('/tv-shows', doc)

  assert.equal(doc.title, 'TV Shows — ALPHAPLAY')
  assert.equal(meta.canonical, 'https://alphaplay.vercel.app/tv-shows')
  assert.equal(doc.find('meta[name="description"]').getAttribute('content'), PAGE_META['/tv-shows'].description)
  assert.equal(doc.find('meta[name="robots"]').getAttribute('content'), 'index, follow')
  assert.equal(doc.find('link[rel="canonical"]').getAttribute('href'), 'https://alphaplay.vercel.app/tv-shows')
  assert.equal(doc.find('meta[property="og:title"]').getAttribute('content'), 'TV Shows — ALPHAPLAY')
  assert.equal(
    doc.find('meta[property="og:description"]').getAttribute('content'),
    PAGE_META['/tv-shows'].description,
  )
  assert.equal(doc.find('meta[property="og:url"]').getAttribute('content'), 'https://alphaplay.vercel.app/tv-shows')
  assert.equal(doc.find('meta[name="twitter:title"]').getAttribute('content'), 'TV Shows — ALPHAPLAY')
})

test('applyPageMeta updates existing tags in place instead of duplicating them', () => {
  const doc = fakeDocument()
  applyPageMeta('/movies', doc)
  const countAfterFirst = doc.elements.length
  applyPageMeta('/watch/movie/123', doc)

  assert.equal(doc.elements.length, countAfterFirst)
  assert.equal(doc.title, 'Watch — ALPHAPLAY')
  assert.equal(doc.find('meta[name="robots"]').getAttribute('content'), 'noindex, nofollow')
  assert.equal(
    doc.find('link[rel="canonical"]').getAttribute('href'),
    'https://alphaplay.vercel.app/watch/movie/123',
  )
})

test('applyPageMeta is safe without a DOM', () => {
  const meta = applyPageMeta('/anime', null)
  assert.equal(meta.title, 'Anime — ALPHAPLAY')
})

test('index.html carries canonical, Open Graph, Twitter card, robots and WebSite JSON-LD', async () => {
  const html = await readFile(resolve(projectRoot, 'index.html'), 'utf8')
  assert.ok(html.includes('<link rel="canonical" href="https://alphaplay.vercel.app/" />'))
  assert.ok(html.includes('property="og:title"'))
  assert.ok(html.includes('property="og:description"'))
  assert.ok(html.includes('property="og:url" content="https://alphaplay.vercel.app/"'))
  assert.ok(html.includes('name="twitter:card"'))
  assert.ok(html.includes('name="robots" content="index, follow"'))
  assert.ok(html.includes('<title>ALPHAPLAY — Every Story. One Destination.</title>'))
  assert.ok(html.includes('rel="manifest" href="/manifest.webmanifest"'))

  const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)
  assert.ok(jsonLd, 'missing JSON-LD block')
  const schema = JSON.parse(jsonLd[1])
  assert.equal(schema['@type'], 'WebSite')
  assert.equal(schema.name, 'ALPHAPLAY')
  assert.equal(schema.url, 'https://alphaplay.vercel.app/')
})

test('robots.txt allows the site, blocks admin/api and points at the sitemap', async () => {
  const robots = await readFile(resolve(projectRoot, 'public', 'robots.txt'), 'utf8')
  assert.ok(robots.includes('Allow: /'))
  assert.ok(robots.includes('Disallow: /admin/'))
  assert.ok(robots.includes('Disallow: /api/'))
  assert.ok(robots.includes('Sitemap: https://alphaplay.vercel.app/sitemap.xml'))
})

test('sitemap.xml lists every public page', async () => {
  const sitemap = await readFile(resolve(projectRoot, 'public', 'sitemap.xml'), 'utf8')
  for (const path of ['/', '/movies', '/tv-shows', '/anime', '/search', '/privacy', '/terms', '/dmca', '/about']) {
    assert.ok(sitemap.includes(`<loc>https://alphaplay.vercel.app${path}</loc>`), `sitemap missing ${path}`)
  }
  assert.ok(!sitemap.includes('/admin'))
  assert.ok(!sitemap.includes('/watch'))
})

test('manifest declares lang, dir, categories and shortcuts, keeping icons and theme', async () => {
  const manifest = JSON.parse(await readFile(resolve(projectRoot, 'public', 'manifest.webmanifest'), 'utf8'))
  assert.equal(manifest.lang, 'en')
  assert.equal(manifest.dir, 'ltr')
  assert.ok(manifest.categories.includes('entertainment'))
  assert.equal(manifest.theme_color, '#7C3AED')
  assert.equal(manifest.background_color, '#090909')
  assert.equal(manifest.icons.length, 4)

  const shortcuts = Object.fromEntries(manifest.shortcuts.map((shortcut) => [shortcut.name, shortcut.url]))
  assert.deepEqual(shortcuts, {
    Movies: '/movies',
    'TV Shows': '/tv-shows',
    Search: '/search',
    'My List': '/',
  })
})
