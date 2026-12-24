import { dedupeMedia } from './catalogQuality.js'
export const DISCOVERY_CATEGORIES = [
  { id: 'trending', label: 'Trending', type: 'all' },
  { id: 'popular-movies', label: 'Popular Movies', type: 'movie' },
  { id: 'popular-tv', label: 'Popular TV Series', type: 'tv' },
  { id: 'top-rated-movies', label: 'Top Rated Movies', type: 'movie' },
  { id: 'top-rated-tv', label: 'Top Rated TV Series', type: 'tv' },
  { id: 'upcoming-movies', label: 'Upcoming Movies', type: 'movie' },
  { id: 'recently-released', label: 'Recently Released', type: 'movie' },
]

export function combineMediaPages(pages, sort = 'popularity.desc') {
  const results = dedupeMedia(pages.flatMap(({ type, data }) => (
    (data?.results || []).map(item => ({ ...item, media_type: type }))
  )))
  const dateFor = item => item.media_type === 'tv' ? item.first_air_date || '' : item.release_date || ''

  if (sort === 'vote_average.desc') {
    results.sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0))
  } else if (sort.endsWith('_date.asc') || sort === 'first_air_date.asc') {
    results.sort((a, b) => dateFor(a).localeCompare(dateFor(b)))
  } else if (sort.endsWith('_date.desc') || sort === 'first_air_date.desc') {
    results.sort((a, b) => dateFor(b).localeCompare(dateFor(a)))
  } else {
    results.sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
  }

  return {
    results,
    totalResults: pages.reduce((total, page) => total + (page.data?.total_results || 0), 0),
    totalPages: Math.min(500, Math.max(1, ...pages.map(page => page.data?.total_pages || 1))),
  }
}

export function normalizeSearchQuery(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : ''
}
