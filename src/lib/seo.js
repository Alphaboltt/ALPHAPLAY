// Per-page SEO meta for ALPHAPLAY.
//
// The app is a client-rendered SPA, so index.html carries the home-page
// defaults and applyPageMeta() updates the document head on route changes.
// Call it from the router whenever the pathname changes:
//
//   import { applyPageMeta } from './lib/seo.js'
//   applyPageMeta(window.location.pathname)

export const SITE_ORIGIN = 'https://alphaplay.vercel.app'
export const SITE_NAME = 'ALPHAPLAY'

const DEFAULT_META = {
  title: 'ALPHAPLAY — Every Story. One Destination.',
  description: 'Discover movies, TV shows and anime on ALPHAPLAY. Every Story. One Destination.',
}

export const PAGE_META = {
  '/': { ...DEFAULT_META },
  '/movies': {
    title: 'Movies — ALPHAPLAY',
    description: 'Browse and discover movies on ALPHAPLAY. Every Story. One Destination.',
  },
  '/tv-shows': {
    title: 'TV Shows — ALPHAPLAY',
    description: 'Browse and discover TV shows on ALPHAPLAY. Every Story. One Destination.',
  },
  '/anime': {
    title: 'Anime — ALPHAPLAY',
    description: 'Browse and discover anime on ALPHAPLAY. Every Story. One Destination.',
  },
  '/search': {
    title: 'Search — ALPHAPLAY',
    description: 'Search for movies, TV shows and anime on ALPHAPLAY.',
  },
  '/privacy': {
    title: 'Privacy Policy — ALPHAPLAY',
    description: 'How ALPHAPLAY handles your account data, watchlist and cookies.',
  },
  '/terms': {
    title: 'Terms of Use — ALPHAPLAY',
    description: 'The terms that apply when you use ALPHAPLAY.',
  },
  '/dmca': {
    title: 'DMCA — ALPHAPLAY',
    description: 'How to send a copyright (DMCA) notice to ALPHAPLAY.',
  },
  '/about': {
    title: 'About — ALPHAPLAY',
    description: 'What ALPHAPLAY is, where its catalogue data comes from, and how playback works.',
  },
  '/watch': {
    title: 'Watch — ALPHAPLAY',
    description: DEFAULT_META.description,
  },
  '/admin': {
    title: 'Admin — ALPHAPLAY',
    description: DEFAULT_META.description,
  },
}

// Paths that must never be indexed, including anything nested under them.
const NOINDEX_PREFIXES = ['/admin', '/watch']

export function normalizePathname(pathname) {
  if (!pathname || typeof pathname !== 'string') return '/'
  let path = pathname.split(/[?#]/, 1)[0].trim().toLowerCase()
  if (!path.startsWith('/')) path = `/${path}`
  if (path.length > 1) path = path.replace(/\/+$/, '')
  return path || '/'
}

export function isNoIndexPath(pathname) {
  const path = normalizePathname(pathname)
  return NOINDEX_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
}

export function canonicalFor(pathname) {
  const path = normalizePathname(pathname)
  return path === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${path}`
}

// Resolve the full meta set for a pathname. Nested admin/watch paths inherit
// their section entry; other unknown paths fall back to the default
// title/description but keep their own canonical URL.
export function resolvePageMeta(pathname) {
  const path = normalizePathname(pathname)
  const section = NOINDEX_PREFIXES.find((prefix) => path.startsWith(`${prefix}/`))
  const page = PAGE_META[path] || (section ? PAGE_META[section] : DEFAULT_META)
  return {
    path,
    title: page.title,
    description: page.description,
    canonical: canonicalFor(path),
    robots: isNoIndexPath(path) ? 'noindex, nofollow' : 'index, follow',
  }
}

function upsertTag(doc, selector, tagName, attributes) {
  let element = doc.head.querySelector(selector)
  if (!element) {
    element = doc.createElement(tagName)
    doc.head.appendChild(element)
  }
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value)
  }
  return element
}

// Apply the meta for `pathname` to the document head, creating any missing
// tags. Safe to call without a DOM (returns the resolved meta untouched).
export function applyPageMeta(pathname, doc = typeof document !== 'undefined' ? document : null) {
  const meta = resolvePageMeta(pathname)
  if (!doc || !doc.head || typeof doc.createElement !== 'function') return meta

  doc.title = meta.title
  upsertTag(doc, 'meta[name="description"]', 'meta', { name: 'description', content: meta.description })
  upsertTag(doc, 'meta[name="robots"]', 'meta', { name: 'robots', content: meta.robots })
  upsertTag(doc, 'link[rel="canonical"]', 'link', { rel: 'canonical', href: meta.canonical })
  upsertTag(doc, 'meta[property="og:title"]', 'meta', { property: 'og:title', content: meta.title })
  upsertTag(doc, 'meta[property="og:description"]', 'meta', {
    property: 'og:description',
    content: meta.description,
  })
  upsertTag(doc, 'meta[property="og:url"]', 'meta', { property: 'og:url', content: meta.canonical })
  upsertTag(doc, 'meta[name="twitter:title"]', 'meta', { name: 'twitter:title', content: meta.title })
  upsertTag(doc, 'meta[name="twitter:description"]', 'meta', {
    name: 'twitter:description',
    content: meta.description,
  })
  return meta
}
