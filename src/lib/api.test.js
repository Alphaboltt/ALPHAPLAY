import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { api } from './api.js'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

test('discovery and suggestions use same-origin endpoints and preserve TMDB response shapes', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url: new URL(url, 'http://localhost'), options })
    return jsonResponse({
      page: 2,
      total_pages: 4,
      total_results: 71,
      results: [{ id: 501, title: 'Movie' }],
    })
  }

  const discovery = await api.discoverMovies({
    page: 2,
    genre: '28',
    year: '2024',
    sort: 'vote_average.desc',
    query: 'space',
    rating: '7',
  })
  const suggestions = await api.searchMovies('ordinary people', 1)
  await api.searchTV('solar opposites', 1)

  assert.equal(calls[0].url.pathname, '/api/tmdb/movies/discover')
  assert.equal(calls[0].url.searchParams.get('page'), '2')
  assert.equal(calls[0].url.searchParams.get('genre'), '28')
  assert.equal(calls[0].url.searchParams.get('year'), '2024')
  assert.equal(calls[0].url.searchParams.get('sort'), 'vote_average.desc')
  assert.equal(calls[0].url.searchParams.get('query'), 'space')
  assert.equal(calls[0].url.searchParams.get('rating'), '7')
  assert.equal(calls[0].options.credentials, 'same-origin')
  assert.equal(calls[0].options.cache, 'default')
  assert.deepEqual(discovery, suggestions)
  assert.equal(calls[1].url.pathname, '/api/tmdb/movies/search')
  assert.equal(calls[1].url.searchParams.get('query'), 'ordinary people')
  assert.equal(calls[1].url.searchParams.get('page'), '1')
  assert.equal(calls[2].url.pathname, '/api/tmdb/tv/search')
  assert.equal(calls[2].url.searchParams.get('query'), 'solar opposites')
})

test('movie and TV helpers use the proxy for trending, videos, genres, details, and seasons', async () => {
  const calls = []
  globalThis.fetch = async url => {
    const parsed = new URL(url, 'http://localhost')
    calls.push(parsed)
    if (parsed.pathname.endsWith('/genres')) return jsonResponse({ genres: [] })
    if (parsed.pathname.includes('/season/')) return jsonResponse({ id: 701, season_number: 1, episodes: [] })
    if (/\/movies\/\d+$/.test(parsed.pathname)) return jsonResponse({ id: 501, title: 'Movie' })
    if (/\/tv\/\d+$/.test(parsed.pathname)) return jsonResponse({ id: 701, name: 'Series' })
    return jsonResponse({ page: 1, total_pages: 1, total_results: 0, results: [] })
  }

  await api.trendingMovies()
  await api.topRatedMovies(2)
  await api.upcomingMovies()
  await api.recentlyReleasedMovies()
  await api.movieGenres()
  await api.movieDetails(501)
  await api.moviePresentationDetails(501)
  await api.movieRecommendations(501)
  await api.movieVideos(501)
  await api.trendingTV()
  await api.topRatedTV()
  await api.tvGenres()
  await api.tvDetails(701)
  await api.tvPresentationDetails(701)
  await api.seasonDetails(701, 1)

  assert.deepEqual(calls.map(url => url.pathname), [
    '/api/tmdb/movies/trending',
    '/api/tmdb/movies/top-rated',
    '/api/tmdb/movies/upcoming',
    '/api/tmdb/movies/recently-released',
    '/api/tmdb/movies/genres',
    '/api/tmdb/movies/501',
    '/api/tmdb/movies/501',
    '/api/tmdb/movies/501/recommendations',
    '/api/tmdb/movies/501/videos',
    '/api/tmdb/tv/trending',
    '/api/tmdb/tv/top-rated',
    '/api/tmdb/tv/genres',
    '/api/tmdb/tv/701',
    '/api/tmdb/tv/701',
    '/api/tmdb/tv/701/season/1',
  ])
  assert.equal(calls[1].searchParams.get('page'), '2')
  assert.equal(calls[6].searchParams.get('append'), 'credits,release_dates,images')
  assert.equal(calls[13].searchParams.get('append'), 'credits,content_ratings,videos,images')
})

test('sanitizes discovery request errors and preserves abort behavior', async () => {
  globalThis.fetch = async () => jsonResponse({ error: 'upstream unavailable' }, 502)
  await assert.rejects(api.popularMovies(), error => (
    error.name === 'TmdbApiError' && error.status === 502 && error.message === 'upstream unavailable'
  ))

  const abort = new DOMException('cancelled', 'AbortError')
  globalThis.fetch = async () => { throw abort }
  await assert.rejects(api.popularTV(1, { signal: new AbortController().signal }), error => error === abort)
})

test('maps cross-media release sorting to the TMDB TV date field', async () => {
  let url
  globalThis.fetch = async requestUrl => {
    url = new URL(requestUrl, 'http://localhost')
    return jsonResponse({ page: 1, total_pages: 1, total_results: 0, results: [] })
  }

  await api.discoverTV({ sort: 'primary_release_date.asc' })
  assert.equal(url.pathname, '/api/tmdb/tv/discover')
  assert.equal(url.searchParams.get('sort'), 'first_air_date.asc')
})

test('runtime config uses the same-origin configuration endpoint', async () => {
  let requestUrl
  let requestOptions
  globalThis.fetch = async (url, options) => {
    requestUrl = new URL(url, 'http://localhost')
    requestOptions = options
    return jsonResponse({ vidyEnabled: false })
  }

  assert.deepEqual(await api.runtimeConfig(), { vidyEnabled: false })
  assert.equal(requestUrl.pathname, '/api/config')
  assert.equal(requestOptions.credentials, 'same-origin')
  assert.equal(requestOptions.cache, 'no-store')
})

