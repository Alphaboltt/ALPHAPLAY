import { Router } from 'express'
import { createClientIpRateLimiter } from './rate-limit.js'
import { requireAdminAuthentication } from './auth.js'
import {
  ADMIN_CSRF_COOKIE_NAME,
  requireCsrf,
  requireSameOrigin,
} from './security.js'

const PUBLICATION_STATUSES = new Set(['DRAFT', 'PUBLISHED', 'HIDDEN', 'ARCHIVED'])
const SORT_FIELDS = new Set(['title', 'tmdbId', 'createdAt', 'updatedAt', 'displayOrder'])
const MAX_PAGE_SIZE = 100
const MAX_PAGE = 100000
const MAX_TMDB_RESPONSE_BYTES = 1024 * 1024
const TMDB_TIMEOUT_MS = 5000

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

function parseListQuery(query) {
  const allowedQueryFields = new Set([
    'page',
    'pageSize',
    'search',
    'status',
    'genre',
    'featured',
    'sortBy',
    'sortOrder',
  ])
  if (Object.keys(query).some(key => !allowedQueryFields.has(key))) {
    throw new RequestError(400, 'A query parameter is not supported.')
  }

  const page = query.page === undefined ? 1 : integer(query.page, { max: MAX_PAGE })
  const pageSize = query.pageSize === undefined
    ? 25
    : integer(query.pageSize, { max: MAX_PAGE_SIZE })
  if (page === null || pageSize === null) {
    throw new RequestError(400, 'Page and pageSize must be positive integers within the supported limits.')
  }

  const search = typeof query.search === 'string' ? query.search.trim() : ''
  if (search.length > 200) throw new RequestError(400, 'Search must not exceed 200 characters.')
  if (query.search !== undefined && typeof query.search !== 'string') {
    throw new RequestError(400, 'Search must be a string.')
  }

  const where = {}
  if (search) {
    const searchConditions = [{ title: { contains: search, mode: 'insensitive' } }]
    const tmdbId = integer(search)
    if (tmdbId !== null) searchConditions.push({ tmdbId })
    where.OR = searchConditions
  }

  if (query.status !== undefined) {
    if (typeof query.status !== 'string' || !PUBLICATION_STATUSES.has(query.status)) {
      throw new RequestError(400, 'Publication status is invalid.')
    }
    where.status = query.status
  }

  if (query.genre !== undefined) {
    const genre = integer(query.genre)
    if (genre === null) throw new RequestError(400, 'Genre must be a positive integer.')
    where.genreIds = { has: genre }
  }

  if (query.featured !== undefined) {
    if (query.featured !== 'true' && query.featured !== 'false') {
      throw new RequestError(400, 'Featured must be true or false.')
    }
    where.isFeatured = query.featured === 'true'
  }

  const sortBy = query.sortBy === undefined ? 'updatedAt' : query.sortBy
  const sortOrder = query.sortOrder === undefined ? 'desc' : query.sortOrder
  if (typeof sortBy !== 'string' || !SORT_FIELDS.has(sortBy)) {
    throw new RequestError(400, 'Sort field is invalid.')
  }
  if (sortOrder !== 'asc' && sortOrder !== 'desc') {
    throw new RequestError(400, 'Sort order must be asc or desc.')
  }

  return {
    page,
    pageSize,
    where,
    orderBy: [{ [sortBy]: sortOrder }, { id: 'asc' }],
  }
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function validImagePath(value) {
  return value === null
    || (typeof value === 'string' && /^\/[A-Za-z0-9._/-]{1,499}$/.test(value) && !value.includes('..'))
}

function snapshotSettings(entry) {
  return {
    status: entry.status,
    isFeatured: entry.isFeatured,
    displayOrder: entry.displayOrder,
  }
}

function validateTmdbMovie(data, expectedId) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.id !== expectedId) {
    throw new RequestError(502, 'TMDB returned invalid movie metadata.')
  }
  if (typeof data.title !== 'string' || !data.title.trim() || data.title.length > 500) {
    throw new RequestError(502, 'TMDB returned invalid movie metadata.')
  }
  if (
    (data.overview !== null && typeof data.overview !== 'string')
    || (typeof data.overview === 'string' && data.overview.length > 20000)
    || !validImagePath(data.poster_path)
    || !validImagePath(data.backdrop_path)
    || (data.release_date !== '' && data.release_date !== null && !validDate(data.release_date))
    || !Array.isArray(data.genres)
    || data.genres.length > 100
  ) {
    throw new RequestError(502, 'TMDB returned invalid movie metadata.')
  }

  const genreIds = []
  for (const genre of data.genres) {
    if (
      !genre
      || typeof genre !== 'object'
      || !Number.isSafeInteger(genre.id)
      || genre.id <= 0
      || typeof genre.name !== 'string'
      || genre.name.length > 100
    ) {
      throw new RequestError(502, 'TMDB returned invalid movie metadata.')
    }
    if (!genreIds.includes(genre.id)) genreIds.push(genre.id)
  }

  return {
    tmdbId: data.id,
    title: data.title.trim(),
    overview: data.overview || null,
    posterPath: data.poster_path,
    backdropPath: data.backdrop_path,
    releaseDate: data.release_date ? new Date(`${data.release_date}T00:00:00.000Z`) : null,
    genreIds,
  }
}

async function fetchTmdbMovie({ tmdbId, apiKey, fetchImpl }) {
  if (!apiKey) throw new RequestError(503, 'Movie metadata service is not configured.')
  const url = new URL(`https://api.themoviedb.org/3/movie/${tmdbId}`)
  url.searchParams.set('api_key', apiKey)

  let response
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      signal: AbortSignal.timeout(TMDB_TIMEOUT_MS),
      headers: { Accept: 'application/json' },
    })
  } catch {
    throw new RequestError(502, 'Unable to retrieve movie metadata from TMDB.')
  }
  if (response.status === 404) throw new RequestError(404, 'TMDB movie was not found.')
  if (!response.ok) throw new RequestError(502, 'Unable to retrieve movie metadata from TMDB.')

  const contentLength = response.headers?.get?.('content-length')
  if (contentLength && Number(contentLength) > MAX_TMDB_RESPONSE_BYTES) {
    throw new RequestError(502, 'TMDB returned an oversized response.')
  }

  let text
  try {
    if (!response.body?.getReader) {
      throw new RequestError(502, 'TMDB returned an unreadable response.')
    }
    const reader = response.body.getReader()
    const chunks = []
    let totalBytes = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > MAX_TMDB_RESPONSE_BYTES) {
        await reader.cancel()
        throw new RequestError(502, 'TMDB returned an oversized response.')
      }
      chunks.push(Buffer.from(value))
    }
    text = Buffer.concat(chunks).toString('utf8')
  } catch (error) {
    if (error instanceof RequestError) throw error
    throw new RequestError(502, 'Unable to read movie metadata from TMDB.')
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_TMDB_RESPONSE_BYTES) {
    throw new RequestError(502, 'TMDB returned an oversized response.')
  }

  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new RequestError(502, 'TMDB returned invalid movie metadata.')
  }
  return validateTmdbMovie(payload, tmdbId)
}

function parseMovieId(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(value)) {
    throw new RequestError(400, 'Movie ID is invalid.')
  }
  return value
}

function parsePatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError(400, 'Request body must be an object.')
  }
  const allowed = new Set(['status', 'isFeatured', 'displayOrder'])
  const keys = Object.keys(body)
  if (keys.some(key => !allowed.has(key))) {
    throw new RequestError(400, 'Only status, isFeatured, and displayOrder can be updated.')
  }
  if (keys.length === 0) throw new RequestError(400, 'At least one setting is required.')

  const data = {}
  if ('status' in body) {
    if (typeof body.status !== 'string' || !PUBLICATION_STATUSES.has(body.status)) {
      throw new RequestError(400, 'Publication status is invalid.')
    }
    data.status = body.status
  }
  if ('isFeatured' in body) {
    if (typeof body.isFeatured !== 'boolean') {
      throw new RequestError(400, 'isFeatured must be a boolean.')
    }
    data.isFeatured = body.isFeatured
  }
  if ('displayOrder' in body) {
    if (body.displayOrder !== null && (!Number.isSafeInteger(body.displayOrder) || body.displayOrder < 0)) {
      throw new RequestError(400, 'displayOrder must be a non-negative integer or null.')
    }
    data.displayOrder = body.displayOrder
  }
  return data
}

function validateStatusTransition(current, next) {
  const allowed = {
    DRAFT: new Set(['DRAFT', 'PUBLISHED']),
    PUBLISHED: new Set(['PUBLISHED', 'HIDDEN']),
    HIDDEN: new Set(['HIDDEN', 'PUBLISHED']),
    ARCHIVED: new Set(),
  }
  if (!allowed[current]?.has(next)) {
    throw new RequestError(409, 'This publication status transition is not allowed.')
  }
}

function auditAction(before, after) {
  if (before.status !== after.status) {
    if (after.status === 'PUBLISHED') return 'MOVIE_PUBLISHED'
    if (after.status === 'HIDDEN') return 'MOVIE_HIDDEN'
  }
  if (before.isFeatured !== after.isFeatured) {
    return after.isFeatured ? 'MOVIE_FEATURED' : 'MOVIE_UNFEATURED'
  }
  return 'SETTINGS_UPDATED'
}

function importLimiter() {
  return createClientIpRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many movie imports. Try again later.' },
  })
}

export function createMoviesRouter({
  prisma,
  csrfSecret,
  adminOrigin,
  tmdbApiKey,
  fetchImpl = globalThis.fetch,
  isProduction = false,
}) {
  const router = Router()
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store')
    next()
  })
  const requireAdmin = requireAdminAuthentication(prisma, isProduction)
  const requireMutationProtection = [
    requireSameOrigin(adminOrigin),
    requireCsrf(csrfSecret, ADMIN_CSRF_COOKIE_NAME),
  ]

  router.get('/', requireAdmin, async (request, response, next) => {
    try {
      const { page, pageSize, where, orderBy } = parseListQuery(request.query)
      const [items, total] = await prisma.$transaction([
        prisma.movieCatalogEntry.findMany({
          where,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        prisma.movieCatalogEntry.count({ where }),
      ])
      response.json({
        items,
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

  router.post('/import', requireAdmin, ...requireMutationProtection, importLimiter(), async (request, response, next) => {
    try {
      if (
        !request.body
        || typeof request.body !== 'object'
        || Array.isArray(request.body)
        || Object.keys(request.body).some(key => key !== 'tmdbId')
      ) {
        throw new RequestError(400, 'Only tmdbId may be provided.')
      }
      const tmdbId = request.body.tmdbId
      if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) {
        throw new RequestError(400, 'tmdbId must be a positive integer.')
      }

      const metadata = await fetchTmdbMovie({ tmdbId, apiKey: tmdbApiKey, fetchImpl })
      const syncedAt = new Date()
      const result = await prisma.$transaction(async tx => {
        const existing = await tx.movieCatalogEntry.findUnique({ where: { tmdbId } })
        if (existing && existing.status !== 'ARCHIVED') {
          throw new RequestError(409, 'This movie is already in the ALPHAPLAY catalogue.')
        }

        const beforeSettings = existing ? snapshotSettings(existing) : null
        const entry = existing
          ? await tx.movieCatalogEntry.update({
            where: { id: existing.id },
            data: {
              ...metadata,
              status: 'DRAFT',
              isFeatured: false,
              metadataLastSyncedAt: syncedAt,
              updatedById: request.auth.userId,
            },
          })
          : await tx.movieCatalogEntry.create({
            data: {
              ...metadata,
              status: 'DRAFT',
              isFeatured: false,
              metadataLastSyncedAt: syncedAt,
              createdById: request.auth.userId,
              updatedById: request.auth.userId,
            },
          })

        await tx.adminAuditLog.create({
          data: {
            administratorId: request.auth.userId,
            administratorIdSnapshot: request.auth.userId,
            administratorEmailSnapshot: request.auth.user.email,
            entryId: entry.id,
            action: 'MOVIE_IMPORTED',
            beforeSettings,
            afterSettings: snapshotSettings(entry),
          },
        })
        return { entry, restored: Boolean(existing) }
      })
      response.status(result.restored ? 200 : 201).json(result)
    } catch (error) {
      if (error?.code === 'P2002') {
        return response.status(409).json({ error: 'This movie is already in the ALPHAPLAY catalogue.' })
      }
      next(error)
    }
  })

  router.get('/:id', requireAdmin, async (request, response, next) => {
    try {
      const id = parseMovieId(request.params.id)
      const entry = await prisma.movieCatalogEntry.findUnique({ where: { id } })
      if (!entry) throw new RequestError(404, 'Movie catalogue entry was not found.')
      response.json({ item: entry })
    } catch (error) {
      next(error)
    }
  })

  router.patch('/:id', requireAdmin, ...requireMutationProtection, async (request, response, next) => {
    try {
      const id = parseMovieId(request.params.id)
      const changes = parsePatch(request.body)
      const updated = await prisma.$transaction(async tx => {
        const existing = await tx.movieCatalogEntry.findUnique({ where: { id } })
        if (!existing) throw new RequestError(404, 'Movie catalogue entry was not found.')
        if (existing.status === 'ARCHIVED') {
          throw new RequestError(409, 'Archived movies cannot be edited.')
        }

        const targetStatus = changes.status ?? existing.status
        validateStatusTransition(existing.status, targetStatus)
        if (changes.isFeatured === true && targetStatus !== 'PUBLISHED') {
          throw new RequestError(400, 'Only published movies can be featured.')
        }

        const beforeSettings = snapshotSettings(existing)
        const data = { ...changes, updatedById: request.auth.userId }
        if (targetStatus !== 'PUBLISHED') data.isFeatured = false
        const entry = await tx.movieCatalogEntry.update({ where: { id }, data })
        const afterSettings = snapshotSettings(entry)
        await tx.adminAuditLog.create({
          data: {
            administratorId: request.auth.userId,
            administratorIdSnapshot: request.auth.userId,
            administratorEmailSnapshot: request.auth.user.email,
            entryId: entry.id,
            action: auditAction(beforeSettings, afterSettings),
            beforeSettings,
            afterSettings,
          },
        })
        return entry
      })
      response.json({ item: updated })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/:id', requireAdmin, ...requireMutationProtection, async (request, response, next) => {
    try {
      if (request.body !== undefined && Object.keys(request.body).length > 0) {
        throw new RequestError(400, 'DELETE requests do not accept a request body.')
      }
      const id = parseMovieId(request.params.id)
      const entry = await prisma.$transaction(async tx => {
        const existing = await tx.movieCatalogEntry.findUnique({ where: { id } })
        if (!existing) throw new RequestError(404, 'Movie catalogue entry was not found.')
        if (existing.status === 'ARCHIVED') {
          throw new RequestError(409, 'Movie is already archived.')
        }

        const beforeSettings = snapshotSettings(existing)
        const archived = await tx.movieCatalogEntry.update({
          where: { id },
          data: { status: 'ARCHIVED', isFeatured: false, updatedById: request.auth.userId },
        })
        await tx.adminAuditLog.create({
          data: {
            administratorId: request.auth.userId,
            administratorIdSnapshot: request.auth.userId,
            administratorEmailSnapshot: request.auth.user.email,
            entryId: archived.id,
            action: 'MOVIE_ARCHIVED',
            beforeSettings,
            afterSettings: snapshotSettings(archived),
          },
        })
        return archived
      })
      response.json({ item: entry })
    } catch (error) {
      next(error)
    }
  })

  router.use((error, _request, response, next) => {
    if (error instanceof RequestError) {
      return response.status(error.status).json({ error: error.message })
    }
    return next(error)
  })

  return router
}
