// Discover page state <-> URL query string.
// Persisted keys: ?q=&type=&genre=&year=&rating=&sort=&lang=
// Default values are omitted from the URL; absence means the default.

export const DISCOVER_LANGUAGES = [
  { value: 'all', label: 'All languages' },
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'French' },
  { value: 'es', label: 'Spanish' },
  { value: 'hi', label: 'Hindi' },
  { value: 'ja', label: 'Japanese' },
  { value: 'ko', label: 'Korean' },
  { value: 'ar', label: 'Arabic' },
  { value: 'pt', label: 'Portuguese' },
  { value: 'de', label: 'German' },
  { value: 'it', label: 'Italian' },
  { value: 'zh', label: 'Chinese' },
]

export const DISCOVER_DEFAULT_FILTERS = {
  genre: 'all',
  year: 'all',
  rating: 'all',
  sort: 'popularity.desc',
  language: 'all',
}

const VALID_TYPES = new Set(['all', 'movie', 'tv'])
const VALID_SORTS = new Set([
  'popularity.desc',
  'vote_average.desc',
  'primary_release_date.desc',
  'primary_release_date.asc',
])
const VALID_RATINGS = new Set(['5', '6', '7', '8', '9'])
const VALID_LANGUAGES = new Set(DISCOVER_LANGUAGES.map(language => language.value))
const DISCOVER_KEYS = ['q', 'type', 'genre', 'year', 'rating', 'sort', 'lang']

export function parseDiscoverUrl(search) {
  const params = new URLSearchParams(typeof search === 'string' ? search : '')
  const type = params.get('type')
  const genre = params.get('genre')
  const year = params.get('year')
  const rating = params.get('rating')
  const sort = params.get('sort')
  const lang = params.get('lang')
  return {
    query: (params.get('q') || '').trim(),
    type: VALID_TYPES.has(type) ? type : 'all',
    filters: {
      genre: genre && /^\d+$/.test(genre) ? genre : 'all',
      year: year && /^\d{4}$/.test(year) ? year : 'all',
      rating: VALID_RATINGS.has(rating) ? rating : 'all',
      sort: VALID_SORTS.has(sort) ? sort : DISCOVER_DEFAULT_FILTERS.sort,
      language: VALID_LANGUAGES.has(lang) ? lang : 'all',
    },
  }
}

export function buildDiscoverSearch(currentSearch, { query = '', type = 'all', filters = {} } = {}) {
  const params = new URLSearchParams(typeof currentSearch === 'string' ? currentSearch : '')
  for (const key of DISCOVER_KEYS) params.delete(key)

  const trimmedQuery = String(query || '').trim()
  if (trimmedQuery) params.set('q', trimmedQuery)
  if (VALID_TYPES.has(type) && type !== 'all') params.set('type', type)
  if (filters.genre && filters.genre !== 'all') params.set('genre', String(filters.genre))
  if (filters.year && filters.year !== 'all') params.set('year', String(filters.year))
  if (filters.rating && filters.rating !== 'all') params.set('rating', String(filters.rating))
  if (filters.sort && filters.sort !== DISCOVER_DEFAULT_FILTERS.sort) params.set('sort', filters.sort)
  if (filters.language && filters.language !== 'all') params.set('lang', filters.language)

  const search = params.toString()
  return search ? `?${search}` : ''
}
