import { Router } from 'express'

const MAX_PAGE = 100000
const MAX_PAGE_SIZE = 100
const MAX_FEATURED_LIMIT = 50
const MAX_RECENT_LIMIT = 50
const DEFAULT_RECENT_LIMIT = 20
const MAX_TMDB_ID = 2_147_483_647
const MAX_AVAILABILITY_IDS = 100
const SORT_FIELDS = {
  movies: new Set(['displayOrder', 'title', 'tmdbId', 'releaseDate']),
  tv: new Set(['displayOrder', 'name', 'tmdbId', 'firstAirDate']),
}

class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function parseInteger(value, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : null
}

function dateForYear(year, month = 0, day = 1) {
  const date = new Date(0)
  date.setUTCHours(0, 0, 0, 0)
  date.setUTCFullYear(year, month, day)
  return date
}

function parseYear(value) {
  if (typeof value !== 'string' || !/^\d{4}$/.test(value)) return null
  const year = Number(value)
  if (year < 1000 || year > 9999) return null
  return year
}

function parseAvailabilityIds(value, field) {
  if (value === undefined) return []
  if (typeof value !== 'string') {
    throw new RequestError(400, `${field} must be a comma-separated list of TMDB IDs.`)
  }
  const parts = value.split(',')
  if (!parts.length || parts.length > MAX_AVAILABILITY_IDS || parts.some(part => !part)) {
    throw new RequestError(400, `${field} must contain positive integer TMDB IDs.`)
  }
  const ids = parts.map(part => parseInteger(part, { max: MAX_TMDB_ID }))
  if (ids.some(id => id === null)) {
    throw new RequestError(400, `${field} must contain positive integer TMDB IDs.`)
  }
  return [...new Set(ids)]
}

function parseAvailabilityQuery(query) {
  validateQueryFields(query, new Set(['movieIds', 'tvIds']))
  const movieIds = parseAvailabilityIds(query.movieIds, 'movieIds')
  const tvIds = parseAvailabilityIds(query.tvIds, 'tvIds')
  if (movieIds.length + tvIds.length === 0) {
    throw new RequestError(400, 'At least one movieIds or tvIds value is required.')
  }
  if (movieIds.length + tvIds.length > MAX_AVAILABILITY_IDS) {
    throw new RequestError(400, `No more than ${MAX_AVAILABILITY_IDS} unique IDs may be checked at once.`)
  }
  return { movieIds, tvIds }
}

function validateQueryFields(query, allowedFields) {
  if (Object.keys(query).some(key => !allowedFields.has(key))) {
    throw new RequestError(400, 'A query parameter is not supported.')
  }
}

function parseListQuery(query, type) {
  validateQueryFields(query, new Set(['page', 'pageSize', 'search', 'genre', 'year', 'sortBy', 'sortOrder']))

  const page = query.page === undefined ? 1 : parseInteger(query.page, { max: MAX_PAGE })
  const pageSize = query.pageSize === undefined
    ? 25
    : parseInteger(query.pageSize, { max: MAX_PAGE_SIZE })
  if (page === null || pageSize === null) {
    throw new RequestError(400, 'Page and pageSize must be positive integers within the supported limits.')
  }

  if (query.search !== undefined && typeof query.search !== 'string') {
    throw new RequestError(400, 'Search must be a string.')
  }
  const search = (query.search || '').trim()
  if (search.length > 200) throw new RequestError(400, 'Search must not exceed 200 characters.')

  const where = { status: 'PUBLISHED' }
  if (search) {
    const nameField = type === 'movies' ? 'title' : 'name'
    const conditions = [{ [nameField]: { contains: search, mode: 'insensitive' } }]
    const tmdbId = parseInteger(search, { max: MAX_TMDB_ID })
    if (tmdbId !== null) conditions.push({ tmdbId })
    where.OR = conditions
  }

  if (query.genre !== undefined) {
    const genre = parseInteger(query.genre, { max: MAX_TMDB_ID })
    if (genre === null) throw new RequestError(400, 'Genre must be a positive integer.')
    where.genreIds = { has: genre }
  }

  if (query.year !== undefined) {
    const year = parseYear(query.year)
    if (year === null) throw new RequestError(400, 'Year must be a four-digit year between 1000 and 9999.')
    const dateField = type === 'movies' ? 'releaseDate' : 'firstAirDate'
    where[dateField] = {
      gte: dateForYear(year),
      lt: dateForYear(year + 1),
    }
  }

  const sortBy = query.sortBy === undefined ? 'displayOrder' : query.sortBy
  const sortOrder = query.sortOrder === undefined ? 'asc' : query.sortOrder
  if (typeof sortBy !== 'string' || !SORT_FIELDS[type].has(sortBy)) {
    throw new RequestError(400, 'Sort field is invalid.')
  }
  if (sortOrder !== 'asc' && sortOrder !== 'desc') {
    throw new RequestError(400, 'Sort order must be asc or desc.')
  }

  const tieBreaker = type === 'movies' ? 'title' : 'name'
  return {
    page,
    pageSize,
    where,
    orderBy: [{ [sortBy]: sortOrder }, { [tieBreaker]: 'asc' }, { tmdbId: 'asc' }],
  }
}

function parseFeaturedLimit(query) {
  validateQueryFields(query, new Set(['limit']))
  const limit = query.limit === undefined ? 10 : parseInteger(query.limit, { max: MAX_FEATURED_LIMIT })
  if (limit === null) {
    throw new RequestError(400, `Limit must be a positive integer no greater than ${MAX_FEATURED_LIMIT}.`)
  }
  return limit
}

function parseRecentLimit(query) {
  validateQueryFields(query, new Set(['limit']))
  const limit = query.limit === undefined
    ? DEFAULT_RECENT_LIMIT
    : parseInteger(query.limit, { max: MAX_RECENT_LIMIT })
  if (limit === null) {
    throw new RequestError(400, `Limit must be a positive integer no greater than ${MAX_RECENT_LIMIT}.`)
  }
  return limit
}

function parseTmdbId(value) {
  const tmdbId = parseInteger(value, { max: MAX_TMDB_ID })
  if (tmdbId === null) throw new RequestError(400, 'TMDB ID must be a positive integer.')
  return tmdbId
}

function toMovie(item) {
  return {
    id: item.tmdbId,
    tmdbId: item.tmdbId,
    title: item.title,
    overview: item.overview,
    poster_path: item.posterPath,
    backdrop_path: item.backdropPath,
    release_date: item.releaseDate ? item.releaseDate.toISOString().slice(0, 10) : '',
    genre_ids: item.genreIds,
  }
}

function toTV(item) {
  return {
    id: item.tmdbId,
    tmdbId: item.tmdbId,
    name: item.name,
    overview: item.overview,
    poster_path: item.posterPath,
    backdrop_path: item.backdropPath,
    first_air_date: item.firstAirDate ? item.firstAirDate.toISOString().slice(0, 10) : '',
    genre_ids: item.genreIds,
    media_type: 'tv',
  }
}

const PUBLIC_SELECT = {
  tmdbId: true,
  overview: true,
  posterPath: true,
  backdropPath: true,
  genreIds: true,
}

function createTypeRouter({ prisma, type }) {
  const router = Router()
  const isMovies = type === 'movies'
  const model = isMovies ? prisma.movieCatalogEntry : prisma.tVCatalogEntry
  const select = {
    ...PUBLIC_SELECT,
    [isMovies ? 'title' : 'name']: true,
    [isMovies ? 'releaseDate' : 'firstAirDate']: true,
  }
  const mapItem = isMovies ? toMovie : toTV

  router.get('/', async (request, response, next) => {
    try {
      const { page, pageSize, where, orderBy } = parseListQuery(request.query, type)
      const [items, total] = await prisma.$transaction([
        model.findMany({
          where,
          select,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        model.count({ where }),
      ])
      response.json({
        items: items.map(mapItem),
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      })
    } catch (error) {
      next(error)
    }
  })

  router.get('/featured', async (request, response, next) => {
    try {
      const limit = parseFeaturedLimit(request.query)
      const items = await model.findMany({
        where: { status: 'PUBLISHED', isFeatured: true },
        select,
        orderBy: [{ displayOrder: 'asc' }, { [isMovies ? 'title' : 'name']: 'asc' }, { tmdbId: 'asc' }],
        take: limit,
      })
      response.json({ items: items.map(mapItem) })
    } catch (error) {
      next(error)
    }
  })

  router.get('/:tmdbId', async (request, response, next) => {
    try {
      const tmdbId = parseTmdbId(request.params.tmdbId)
      const item = await model.findFirst({
        where: { tmdbId, status: 'PUBLISHED' },
        select,
      })
      if (!item) throw new RequestError(404, 'Catalogue item was not found.')
      response.json({ item: mapItem(item) })
    } catch (error) {
      next(error)
    }
  })

  return router
}

export function createCatalogRouter({ prisma }) {
  const router = Router()
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store')
    next()
  })
  router.get('/recently-added', async (request, response, next) => {
    try {
      const limit = parseRecentLimit(request.query)
      const [movies, tvSeries] = await prisma.$transaction([
        prisma.movieCatalogEntry.findMany({
          where: { status: 'PUBLISHED' },
          select: {
            ...PUBLIC_SELECT,
            title: true,
            releaseDate: true,
            createdAt: true,
          },
          orderBy: [{ createdAt: 'desc' }, { tmdbId: 'asc' }],
          take: limit,
        }),
        prisma.tVCatalogEntry.findMany({
          where: { status: 'PUBLISHED' },
          select: {
            ...PUBLIC_SELECT,
            name: true,
            firstAirDate: true,
            createdAt: true,
          },
          orderBy: [{ createdAt: 'desc' }, { tmdbId: 'asc' }],
          take: limit,
        }),
      ])
      const items = [
        ...movies.map(item => ({ item, mediaType: 'movie', addedAt: item.createdAt })),
        ...tvSeries.map(item => ({ item, mediaType: 'tv', addedAt: item.createdAt })),
      ]
        .sort((first, second) => (
          second.addedAt.getTime() - first.addedAt.getTime()
          || first.mediaType.localeCompare(second.mediaType)
          || first.item.tmdbId - second.item.tmdbId
        ))
        .slice(0, limit)
        .map(({ item, mediaType }) => mediaType === 'tv' ? toTV(item) : toMovie(item))

      response.json({ items })
    } catch (error) {
      next(error)
    }
  })
  router.get('/availability', async (request, response, next) => {
    try {
      const { movieIds, tvIds } = parseAvailabilityQuery(request.query)
      const [movies, tvSeries] = await Promise.all([
        movieIds.length
          ? prisma.movieCatalogEntry.findMany({
            where: { status: 'PUBLISHED', tmdbId: { in: movieIds } },
            select: { tmdbId: true },
          })
          : [],
        tvIds.length
          ? prisma.tVCatalogEntry.findMany({
            where: { status: 'PUBLISHED', tmdbId: { in: tvIds } },
            select: { tmdbId: true },
          })
          : [],
      ])
      response.json({
        movies: movies.map(item => item.tmdbId),
        tvSeries: tvSeries.map(item => item.tmdbId),
      })
    } catch (error) {
      next(error)
    }
  })
  router.use('/movies', createTypeRouter({ prisma, type: 'movies' }))
  router.use('/tv-series', createTypeRouter({ prisma, type: 'tv' }))
  router.use((error, _request, response, next) => {
    if (error instanceof RequestError) {
      return response.status(error.status).json({ error: error.message })
    }
    return next(error)
  })
  return router
}
