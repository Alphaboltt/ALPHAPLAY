import { Router } from 'express'
import { createClientIpRateLimiter } from './rate-limit.js'

const TMDB_BASE_URL = 'https://api.themoviedb.org/3'
const TMDB_TIMEOUT_MS = 7000
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024
const MAX_PAGE = 500
const MAX_ID = 2_147_483_647
const SORTS = {
  movies: new Set(['popularity.desc', 'vote_average.desc', 'primary_release_date.desc', 'primary_release_date.asc', 'original_title.asc', 'original_title.desc']),
  tv: new Set(['popularity.desc', 'vote_average.desc', 'first_air_date.desc', 'first_air_date.asc', 'name.asc', 'name.desc']),
}
const LANGUAGES = new Set(['en','hi','es','fr','de','ja','ko','zh','it','pt','ru','ar','tr','th','id','vi','pl','nl','sv','da','yo','ha','ig'])

class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function integer(value, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : null
}

function onlyFields(query, allowed) {
  const unsupportedFields = Object.keys(query).filter(key => !allowed.has(key))
  if (unsupportedFields.length) {
    throw new RequestError(400, 'A query parameter is not supported.')
  }
}

function parsePage(query) {
  onlyFields(query, new Set(['page']))
  const page = query.page === undefined ? 1 : integer(query.page, { max: MAX_PAGE })
  if (page === null) throw new RequestError(400, 'Page must be an integer between 1 and 500.')
  return page
}

function parseDiscoverQuery(query, type) {
  onlyFields(query, new Set(['page', 'genre', 'year', 'sort', 'query', 'rating', 'language']))
  const page = query.page === undefined ? 1 : integer(query.page, { max: MAX_PAGE })
  if (page === null) throw new RequestError(400, 'Page must be an integer between 1 and 500.')

  const params = new URLSearchParams({ page: String(page) })
  if (query.genre !== undefined && query.genre !== '') {
    const genres = String(query.genre).split(',')
    if (genres.length > 10 || genres.some(id => integer(id, { max: MAX_ID }) === null)) {
      throw new RequestError(400, 'Genre must contain valid positive TMDB genre IDs.')
    }
    params.set('with_genres', [...new Set(genres)].join(','))
  }
  if (query.year !== undefined && query.year !== '') {
    if (!/^\d{4}$/.test(String(query.year)) || Number(query.year) < 1870 || Number(query.year) > 9999) {
      throw new RequestError(400, 'Year must be a four-digit year.')
    }
    params.set(type === 'movies' ? 'primary_release_year' : 'first_air_date_year', String(query.year))
  }
  if (query.query !== undefined && query.query !== '') {
    if (typeof query.query !== 'string' || query.query.trim().length > 200) {
      throw new RequestError(400, 'Search must not exceed 200 characters.')
    }
    params.set('with_text_query', query.query.trim())
  }
  if (query.rating !== undefined && query.rating !== '') {
    if (typeof query.rating !== 'string' || !/^(?:\d(?:\.\d)?|10(?:\.0)?)$/.test(query.rating)) {
      throw new RequestError(400, 'Minimum rating must be a number between 0 and 10.')
    }
    params.set('vote_average.gte', query.rating)
  }
  if (query.language !== undefined && query.language !== '') {
    if (typeof query.language !== 'string' || !LANGUAGES.has(query.language)) {
      throw new RequestError(400, 'Language is not supported.')
    }
    params.set('with_original_language', query.language)
  }
  if (query.sort !== undefined) {
    if (typeof query.sort !== 'string' || !SORTS[type].has(query.sort)) {
      throw new RequestError(400, 'Sort field is invalid.')
    }
    params.set('sort_by', query.sort)
    if (query.sort === 'vote_average.desc') params.set('vote_count.gte', '100')
  } else {
    params.set('sort_by', 'popularity.desc')
  }
  return params
}

function parseSearchQuery(query) {
  onlyFields(query, new Set(['page', 'query']))
  const page = query.page === undefined ? 1 : integer(query.page, { max: MAX_PAGE })
  if (page === null) throw new RequestError(400, 'Page must be an integer between 1 and 500.')
  if (typeof query.query !== 'string' || !query.query.trim() || query.query.trim().length > 200) {
    throw new RequestError(400, 'A search query between 1 and 200 characters is required.')
  }
  return new URLSearchParams({ query: query.query.trim(), page: String(page) })
}

function parseTrendWindow(query) {
  onlyFields(query, new Set(['page', 'window']))
  const page = query.page === undefined ? 1 : integer(query.page, { max: MAX_PAGE })
  const window = query.window === undefined ? 'week' : query.window
  if (page === null) throw new RequestError(400, 'Page must be an integer between 1 and 500.')
  if (window !== 'day' && window !== 'week') {
    throw new RequestError(400, 'Window must be day or week.')
  }
  return { page, window }
}

function parseTmdbId(value) {
  const id = integer(value, { max: MAX_ID })
  if (id === null) throw new RequestError(400, 'TMDB ID must be a positive integer.')
  return id
}

function parseDetailAppend(query, type) {
  onlyFields(query, new Set(['append']))
  const allowed = type === 'movies' ? 'credits,release_dates,images' : 'credits,content_ratings,videos,images'
  if (query.append !== undefined && query.append !== allowed) {
    throw new RequestError(400, 'Requested detail fields are not supported.')
  }
  const params = new URLSearchParams()
  if (query.append) params.set('append_to_response', allowed)
  return params
}

function parseSeason(value) {
  const season = integer(value, { min: 0, max: MAX_ID })
  if (season === null) throw new RequestError(400, 'Season number must be a non-negative integer.')
  return season
}

async function readLimitedBody(response) {
  if (!response.body) return ''
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let totalBytes = 0
  while (true) {
    let result
    try {
      result = await reader.read()
    } catch {
      throw new RequestError(502, 'Unable to read discovery data from TMDB.')
    }
    if (result.done) break
    totalBytes += result.value.byteLength
    if (totalBytes > MAX_RESPONSE_BYTES) {
      reader.cancel().catch(() => {})
      throw new RequestError(502, 'TMDB returned an oversized response.')
    }
    text += decoder.decode(result.value, { stream: true })
  }
  return text + decoder.decode()
}

async function fetchPayload({ path, params, apiKey, fetchImpl }) {
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new RequestError(503, 'TMDB discovery is not configured.')
  }

  const url = new URL(`${TMDB_BASE_URL}${path}`)
  url.search = params?.toString() || ''
  url.searchParams.set('api_key', apiKey)

  let upstream
  try {
    upstream = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TMDB_TIMEOUT_MS),
    })
  } catch {
    throw new RequestError(502, 'Unable to retrieve discovery data from TMDB.')
  }
  if (!upstream.ok) throw new RequestError(502, 'Unable to retrieve discovery data from TMDB.')

  const contentLength = upstream.headers.get('content-length')
  if (contentLength && Number(contentLength) > MAX_RESPONSE_BYTES) {
    throw new RequestError(502, 'TMDB returned an oversized response.')
  }
  const text = await readLimitedBody(upstream)

  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new RequestError(502, 'TMDB returned invalid discovery data.')
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new RequestError(502, 'TMDB returned invalid discovery data.')
  }
  return payload
}

function createLimiter() {
  return createClientIpRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 180,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many discovery requests. Try again later.' },
  })
}

const CACHE_TTL_MS = 5 * 60 * 1000
const CACHE_MAX = 300
const payloadCache = new Map()
const inflight = new Map()
const fetchIds = new WeakMap(); let fetchSeq = 0
function fetchId(fn){ if(!fetchIds.has(fn)) fetchIds.set(fn, ++fetchSeq); return fetchIds.get(fn) }
async function cachedFetch(args) {
  const key = `${fetchId(args.fetchImpl || globalThis.fetch)}:${args.path}?${args.params?.toString() || ''}`
  const hit = payloadCache.get(key)
  if (hit && hit.expires > Date.now()) return { payload: hit.payload, cached: true }
  if (inflight.has(key)) return { payload: await inflight.get(key), cached: true }
  const promise = fetchPayload(args).then(payload => {
    if (payloadCache.size >= CACHE_MAX) payloadCache.delete(payloadCache.keys().next().value)
    payloadCache.set(key, { payload, expires: Date.now() + CACHE_TTL_MS })
    return payload
  }).finally(() => inflight.delete(key))
  inflight.set(key, promise)
  return { payload: await promise, cached: false }
}
export function createTmdbRouter({ tmdbApiKey, fetchImpl = globalThis.fetch }) {
  const router = Router()
  router.use(createLimiter())
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=600')
    next()
  })

  async function send(request, response, next, makeRequest, validate) {
    try {
      const payload = await makeRequest()
      if (!validate(payload)) throw new RequestError(502, 'TMDB returned invalid discovery data.')
      response.json(payload)
    } catch (error) {
      next(error)
    }
  }

  function listValidator(payload) {
    return Array.isArray(payload.results)
      && Number.isSafeInteger(payload.page)
      && Number.isSafeInteger(payload.total_pages)
      && Number.isSafeInteger(payload.total_results)
  }

  for (const [prefix, type] of [['movies', 'movies'], ['tv', 'tv']]) {
    const category = type === 'movies' ? 'movie' : 'tv'
    router.get(`/${prefix}/trending`, (request, response, next) => {
      send(request, response, next, async () => {
        const { page, window } = parseTrendWindow(request.query)
        return (await cachedFetch({
          path: `/trending/${category}/${window}`,
          params: new URLSearchParams({ page: String(page) }),
          apiKey: tmdbApiKey,
          fetchImpl,
        })).payload
      }, listValidator)
    })

    router.get(`/${prefix}/popular`, (request, response, next) => {
      send(request, response, next, async () => (await cachedFetch({
        path: `/${category}/popular`,
        params: new URLSearchParams({ page: String(parsePage(request.query)) }),
        apiKey: tmdbApiKey,
        fetchImpl,
      })).payload, listValidator)
    })

    function addCategoryRoute(routePath, tmdbPath) {
      router.get(`/${prefix}/${routePath}`, (request, response, next) => {
        send(request, response, next, async () => (await cachedFetch({
          path: `/${category}/${tmdbPath}`,
          params: new URLSearchParams({ page: String(parsePage(request.query)) }),
          apiKey: tmdbApiKey,
          fetchImpl,
        })).payload, listValidator)
      })
    }

    addCategoryRoute('top-rated', 'top_rated')
    if (type === 'tv') {
      addCategoryRoute('airing-today', 'airing_today')
      addCategoryRoute('on-air', 'on_the_air')
    }
    if (type === 'movies') {
      addCategoryRoute('upcoming', 'upcoming')
      addCategoryRoute('recently-released', 'now_playing')
    }

    router.get(`/${prefix}/discover`, (request, response, next) => {
      send(request, response, next, async () => (await cachedFetch({
        path: `/discover/${category}`,
        params: parseDiscoverQuery(request.query, type),
        apiKey: tmdbApiKey,
        fetchImpl,
      })).payload, listValidator)
    })

    router.get(`/${prefix}/search`, (request, response, next) => {
      send(request, response, next, async () => (await cachedFetch({
        path: `/search/${category}`,
        params: parseSearchQuery(request.query),
        apiKey: tmdbApiKey,
        fetchImpl,
      })).payload, listValidator)
    })

    router.get(`/${prefix}/genres`, (request, response, next) => {
      send(request, response, next, async () => {
        onlyFields(request.query, new Set())
        return (await cachedFetch({
          path: `/genre/${category}/list`,
          params: new URLSearchParams(),
          apiKey: tmdbApiKey,
          fetchImpl,
        })).payload
      }, payload => Array.isArray(payload.genres)
        && payload.genres.every(genre => Number.isSafeInteger(genre.id) && typeof genre.name === 'string'))
    })

    if (type === 'movies') {
      router.get('/movies/:tmdbId/recommendations', (request, response, next) => {
        send(request, response, next, async () => {
          onlyFields(request.query, new Set())
          return (await cachedFetch({
            path: `/movie/${parseTmdbId(request.params.tmdbId)}/recommendations`,
            params: new URLSearchParams(),
            apiKey: tmdbApiKey,
            fetchImpl,
          })).payload
        }, listValidator)
      })

      router.get('/movies/:tmdbId/videos', (request, response, next) => {
        send(request, response, next, async () => {
          onlyFields(request.query, new Set())
          return (await cachedFetch({
            path: `/movie/${parseTmdbId(request.params.tmdbId)}/videos`,
            params: new URLSearchParams(),
            apiKey: tmdbApiKey,
            fetchImpl,
          })).payload
        }, payload => Array.isArray(payload.results)
          && payload.results.every(video => (
            typeof video.site === 'string'
            && typeof video.type === 'string'
            && typeof video.key === 'string'
          )))
      })

      router.get('/movies/collection/:collectionId', (request, response, next) => {
        send(request, response, next, async () => {
          onlyFields(request.query, new Set())
          return (await cachedFetch({
            path: `/collection/${parseTmdbId(request.params.collectionId)}`,
            params: new URLSearchParams(),
            apiKey,
            fetchImpl,
          })).payload
        }, payload => Number.isSafeInteger(payload.id) && Array.isArray(payload.parts))
      })

      router.get('/movies/:tmdbId', (request, response, next) => {
        send(request, response, next, async () => {
          return (await cachedFetch({
            path: `/movie/${parseTmdbId(request.params.tmdbId)}`,
            params: parseDetailAppend(request.query, 'movies'),
            apiKey: tmdbApiKey,
            fetchImpl,
          })).payload
        }, payload => Number.isSafeInteger(payload.id) && typeof payload.title === 'string')
      })
    } else {
      router.get('/tv/:tmdbId/recommendations', (request, response, next) => {
        send(request, response, next, async () => {
          onlyFields(request.query, new Set())
          return (await cachedFetch({
            path: `/tv/${parseTmdbId(request.params.tmdbId)}/recommendations`,
            params: new URLSearchParams(),
            apiKey: tmdbApiKey,
            fetchImpl,
          })).payload
        }, listValidator)
      })

      router.get('/tv/:tmdbId/videos', (request, response, next) => {
        send(request, response, next, async () => {
          onlyFields(request.query, new Set())
          return (await cachedFetch({
            path: `/tv/${parseTmdbId(request.params.tmdbId)}/videos`,
            params: new URLSearchParams(),
            apiKey: tmdbApiKey,
            fetchImpl,
          })).payload
        }, payload => Array.isArray(payload.results)
          && payload.results.every(video => (
            typeof video.site === 'string'
            && typeof video.type === 'string'
            && typeof video.key === 'string'
          )))
      })

      router.get('/tv/:tmdbId/season/:seasonNumber', (request, response, next) => {
        send(request, response, next, async () => {
          onlyFields(request.query, new Set())
          return (await cachedFetch({
            path: `/tv/${parseTmdbId(request.params.tmdbId)}/season/${parseSeason(request.params.seasonNumber)}`,
            params: new URLSearchParams(),
            apiKey: tmdbApiKey,
            fetchImpl,
          })).payload
        }, payload => Number.isSafeInteger(payload.id) && Number.isSafeInteger(payload.season_number))
      })
      router.get('/tv/:tmdbId', (request, response, next) => {
        send(request, response, next, async () => {
          return (await cachedFetch({
            path: `/tv/${parseTmdbId(request.params.tmdbId)}`,
            params: parseDetailAppend(request.query, 'tv'),
            apiKey: tmdbApiKey,
            fetchImpl,
          })).payload
        }, payload => Number.isSafeInteger(payload.id) && typeof payload.name === 'string')
      })
    }
  }

  router.use((error, _request, response, _next) => {
    if (error instanceof RequestError) return response.status(error.status).json({ error: error.message })
    console.error('Unhandled TMDB discovery request error.')
    return response.status(500).json({ error: 'An unexpected discovery error occurred.' })
  })
  return router
}
