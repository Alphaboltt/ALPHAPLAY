import { api } from './api.js'

const CATALOG_API_PATH = '/api/catalog'
const MAX_AVAILABILITY_IDS = 100
const MOVIE_SORT_FIELDS = new Set(['displayOrder', 'title', 'tmdbId', 'releaseDate'])
const TV_SORT_FIELDS = new Set(['displayOrder', 'name', 'tmdbId', 'firstAirDate'])

export class CustomerCatalogError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'CustomerCatalogError'
    this.status = status
  }
}

function validateTmdbId(value) {
  const id = Number(value)
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) {
    throw new CustomerCatalogError('A valid positive TMDB ID is required.')
  }
  return id
}

async function request(path) {
  let response
  try {
    response = await fetch(`${CATALOG_API_PATH}${path}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
  } catch {
    throw new CustomerCatalogError('Unable to reach the ALPHAPLAY catalogue service.')
  }

  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    throw new CustomerCatalogError('The catalogue service returned an unexpected response.', response.status)
  }

  let payload
  try {
    payload = await response.json()
  } catch {
    throw new CustomerCatalogError('The catalogue service returned invalid data.', response.status)
  }
  if (!response.ok) {
    throw new CustomerCatalogError(
      typeof payload?.error === 'string' ? payload.error : 'The catalogue request failed.',
      response.status,
    )
  }
  return payload
}

function listQuery(params, sortFields) {
  const query = new URLSearchParams()
  for (const key of ['page', 'pageSize', 'search', 'genre', 'year', 'sortBy', 'sortOrder']) {
    if (params[key] === undefined || params[key] === '') continue
    if (key === 'sortBy' && !sortFields.has(params[key])) {
      throw new CustomerCatalogError('The selected catalogue sort is not supported.')
    }
    if (key === 'year' && (!/^\d{4}$/.test(String(params[key])) || Number(params[key]) < 1000 || Number(params[key]) > 9999)) {
      throw new CustomerCatalogError('Year must be a four-digit year between 1000 and 9999.')
    }
    query.set(key, String(params[key]))
  }
  return query.size ? `?${query}` : ''
}

function validateListResponse(payload) {
  if (
    !Array.isArray(payload?.items)
    || !payload.pagination
    || !Number.isSafeInteger(payload.pagination.total)
  ) {
    throw new CustomerCatalogError('The catalogue list response was invalid.')
  }
  return payload
}

async function getDetail(path, tmdbId) {
  const id = validateTmdbId(tmdbId)
  const payload = await request(`${path}/${id}`)
  if (!payload?.item || payload.item.id !== id || payload.item.tmdbId !== id) {
    throw new CustomerCatalogError('The catalogue detail response was invalid.')
  }
  return payload.item
}

function chunks(items, size) {
  const result = []
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }
  return result
}

async function checkAvailability(movieIds, tvIds) {
  const ids = [
    ...[...new Set(movieIds)].map(id => ({ mediaType: 'MOVIE', id })),
    ...[...new Set(tvIds)].map(id => ({ mediaType: 'TV', id })),
  ]
  const requests = chunks(ids, MAX_AVAILABILITY_IDS).map(batch => {
    const query = new URLSearchParams()
    const movies = batch.filter(item => item.mediaType === 'MOVIE').map(item => item.id)
    const tvSeries = batch.filter(item => item.mediaType === 'TV').map(item => item.id)
    if (movies.length) query.set('movieIds', movies.join(','))
    if (tvSeries.length) query.set('tvIds', tvSeries.join(','))
    return request(`/availability?${query}`)
  })

  const responses = await Promise.all(requests)
  if (responses.some(item => (
    !Array.isArray(item?.movies)
    || !Array.isArray(item?.tvSeries)
    || [...item.movies, ...item.tvSeries].some(id => !Number.isSafeInteger(id) || id < 1)
  ))) {
    throw new CustomerCatalogError('The catalogue availability response was invalid.')
  }
  return {
    movies: new Set(responses.flatMap(item => item.movies)),
    tvSeries: new Set(responses.flatMap(item => item.tvSeries)),
  }
}

export const customerCatalogSortOptions = {
  movies: [
    { value: 'displayOrder', label: 'Featured order' },
    { value: 'title', label: 'Title' },
    { value: 'releaseDate', label: 'Release date' },
    { value: 'tmdbId', label: 'Catalogue ID' },
  ],
  tvSeries: [
    { value: 'displayOrder', label: 'Featured order' },
    { value: 'name', label: 'Series name' },
    { value: 'firstAirDate', label: 'First air date' },
    { value: 'tmdbId', label: 'Catalogue ID' },
  ],
}

export const customerCatalogApi = {
  async listRecentlyAdded(limit = 20) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      throw new CustomerCatalogError('Recently added limit must be between 1 and 50.')
    }
    const payload = await request(`/recently-added?limit=${limit}`)
    if (
      !Array.isArray(payload?.items)
      || payload.items.some(item => (
        !Number.isSafeInteger(item?.id)
        || item.id < 1
        || item.tmdbId !== item.id
        || (item.media_type === 'tv' ? typeof item.name !== 'string' : typeof item.title !== 'string')
      ))
    ) {
      throw new CustomerCatalogError('The recently added response was invalid.')
    }
    return payload.items
  },

  async listPublishedMovies(params = {}) {
    return validateListResponse(await request(`/movies${listQuery(params, MOVIE_SORT_FIELDS)}`))
  },

  async getFeaturedMovies(limit = 10) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      throw new CustomerCatalogError('Featured movie limit must be between 1 and 50.')
    }
    const payload = await request(`/movies/featured?limit=${limit}`)
    if (!Array.isArray(payload?.items)) throw new CustomerCatalogError('The featured movie response was invalid.')
    return payload.items
  },

  getPublishedMovie(tmdbId) {
    return getDetail('/movies', tmdbId)
  },

  async getPublishedMovieDetails(tmdbId) {
    const catalogueItem = await customerCatalogApi.getPublishedMovie(tmdbId)
    const metadata = await api.movieDetails(catalogueItem.tmdbId)
    return { ...metadata, ...catalogueItem, id: catalogueItem.tmdbId, tmdbId: catalogueItem.tmdbId }
  },

  async listPublishedTVSeries(params = {}) {
    return validateListResponse(await request(`/tv-series${listQuery(params, TV_SORT_FIELDS)}`))
  },

  async getFeaturedTVSeries(limit = 10) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) {
      throw new CustomerCatalogError('Featured TV series limit must be between 1 and 50.')
    }
    const payload = await request(`/tv-series/featured?limit=${limit}`)
    if (!Array.isArray(payload?.items)) throw new CustomerCatalogError('The featured TV series response was invalid.')
    return payload.items
  },

  getPublishedTVSeries(tmdbId) {
    return getDetail('/tv-series', tmdbId)
  },

  async getPublishedTVSeriesDetails(tmdbId) {
    const catalogueItem = await customerCatalogApi.getPublishedTVSeries(tmdbId)
    const metadata = await api.tvDetails(catalogueItem.tmdbId)
    return { ...metadata, ...catalogueItem, id: catalogueItem.tmdbId, tmdbId: catalogueItem.tmdbId }
  },

  async getPublishedTVSeasonDetails(tmdbId, seasonNumber) {
    const catalogueItem = await customerCatalogApi.getPublishedTVSeries(tmdbId)
    const season = Number(seasonNumber)
    if (!Number.isSafeInteger(season) || season < 0 || season > 2_147_483_647) {
      throw new CustomerCatalogError('A valid TV season number is required.')
    }
    return api.seasonDetails(catalogueItem.tmdbId, season)
  },

  async getPublishedAvailability(items) {
    if (!Array.isArray(items)) throw new CustomerCatalogError('A list of catalogue items is required.')
    if (items.length === 0) return []

    const movieIds = []
    const tvIds = []
    for (const item of items) {
      if (!item || (item.mediaType !== 'MOVIE' && item.mediaType !== 'TV')) {
        throw new CustomerCatalogError('A library item has an unsupported media type.')
      }
      const id = validateTmdbId(item.tmdbId)
      const target = item.mediaType === 'MOVIE' ? movieIds : tvIds
      target.push(id)
    }

    const available = await checkAvailability(movieIds, tvIds)
    return items.filter(item => (
      item.mediaType === 'MOVIE'
        ? available.movies.has(Number(item.tmdbId))
        : available.tvSeries.has(Number(item.tmdbId))
    ))
  },
}
