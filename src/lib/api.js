export const IMG_BASE = 'https://image.tmdb.org/t/p/w185'
export const IMG_BASE_LG = 'https://image.tmdb.org/t/p/w780'

const TMDB_API_PATH = '/api/tmdb'

async function requestJson(path, { signal } = {}) {
  let response
  try {
    response = await fetch(path, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new Error('Unable to reach the ALPHAPLAY configuration service.')
  }
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    throw new Error('ALPHAPLAY returned an unexpected configuration response.')
  }
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error('ALPHAPLAY returned invalid configuration.')
  }
  if (!response.ok) {
    throw new Error(typeof payload?.error === 'string'
      ? payload.error
      : 'Unable to load ALPHAPLAY configuration.')
  }
  return payload
}

export class TmdbApiError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'TmdbApiError'
    this.status = status
  }
}

async function tmdbFetch(path, params = {}, { signal } = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  )
  const queryString = query.toString()
  let response
  try {
    response = await fetch(`${TMDB_API_PATH}${path}${queryString ? `?${queryString}` : ''}`, {
      credentials: 'same-origin',
      cache: 'default',
      headers: { Accept: 'application/json' },
      signal,
    })
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new TmdbApiError('Unable to reach the ALPHAPLAY discovery service.')
  }

  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    throw new TmdbApiError('The discovery service returned an unexpected response.', response.status)
  }
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new TmdbApiError('The discovery service returned invalid data.', response.status)
  }
  if (!response.ok) {
    throw new TmdbApiError(
      typeof payload?.error === 'string' ? payload.error : 'The discovery request failed.',
      response.status,
    )
  }
  return payload
}

export const api = {
  runtimeConfig: (options) => requestJson('/api/config', options),
  trendingMovies: (page = 1, options) => tmdbFetch('/movies/trending', { page, window: 'week' }, options),
  popularMovies: (page = 1, options) => tmdbFetch('/movies/popular', { page }, options),
  discoverMovies: (params = {}, options) => tmdbFetch('/movies/discover', {
    page: params.page,
    genre: params.genre,
    year: params.year,
    sort: params.sort,
    query: params.query,
    rating: params.rating,
    language: params.language,
  }, options),
  movieGenres: options => tmdbFetch('/movies/genres', {}, options),
  searchMovies: (q, page = 1, options) => tmdbFetch('/movies/search', { query: q, page }, options),
  topRatedMovies: (page = 1, options) => tmdbFetch('/movies/top-rated', { page }, options),
  upcomingMovies: (page = 1, options) => tmdbFetch('/movies/upcoming', { page }, options),
  recentlyReleasedMovies: (page = 1, options) => tmdbFetch('/movies/recently-released', { page }, options),
  movieDetails: (id, options) => tmdbFetch(`/movies/${encodeURIComponent(id)}`, {}, options),
  moviePresentationDetails: (id, options) => tmdbFetch(
    `/movies/${encodeURIComponent(id)}`,
    { append: 'credits,release_dates,images' },
    options,
  ),
  movieRecommendations: (id, options) => tmdbFetch(
    `/movies/${encodeURIComponent(id)}/recommendations`,
    {},
    options,
  ),
  movieCollection: (id, options) => tmdbFetch(`/movies/collection/${encodeURIComponent(id)}`, {}, options),
  movieVideos: (id, options) => tmdbFetch(`/movies/${encodeURIComponent(id)}/videos`, {}, options),
  trendingTV: (page = 1, options) => tmdbFetch('/tv/trending', { page, window: 'week' }, options),
  popularTV: (page = 1, options) => tmdbFetch('/tv/popular', { page }, options),
  topRatedTV: (page = 1, options) => tmdbFetch('/tv/top-rated', { page }, options),
  airingTodayTV: (page = 1, options) => tmdbFetch('/tv/airing-today', { page }, options),
  onAirTV: (page = 1, options) => tmdbFetch('/tv/on-air', { page }, options),
  discoverTV: (params = {}, options) => tmdbFetch('/tv/discover', {
    page: params.page,
    genre: params.genre,
    year: params.year,
    sort: params.sort?.replace('primary_release_date', 'first_air_date'),
    query: params.query,
    rating: params.rating,
    language: params.language,
  }, options),
  tvGenres: options => tmdbFetch('/tv/genres', {}, options),
  searchTV: (q, page = 1, options) => tmdbFetch('/tv/search', { query: q, page }, options),
  tvDetails: (id, options) => tmdbFetch(`/tv/${encodeURIComponent(id)}`, {}, options),
  tvRecommendations: (id, options) => tmdbFetch(`/tv/${encodeURIComponent(id)}/recommendations`, {}, options),
  tvVideos: (id, options) => tmdbFetch(`/tv/${encodeURIComponent(id)}/videos`, {}, options),
  tvPresentationDetails: (id, options) => tmdbFetch(
    `/tv/${encodeURIComponent(id)}`,
    { append: 'credits,content_ratings,videos,images' },
    options,
  ),
  seasonDetails: (id, season, options) => tmdbFetch(
    `/tv/${encodeURIComponent(id)}/season/${encodeURIComponent(season)}`,
    {},
    options,
  ),
}

export function posterUrl(path, large = false) {
  if (!path) return null
  return (large ? IMG_BASE_LG : IMG_BASE) + path
}

export function formatRating(rating) {
  if (!rating) return null
  return parseFloat(rating).toFixed(1)
}

export function getYear(dateStr) {
  return (dateStr || '').slice(0, 4)
}
