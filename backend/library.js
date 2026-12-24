import { Router } from 'express'
import { requireAuthentication } from './auth.js'
import {
  createCsrfToken,
  csrfCookieOptions,
  requireCsrf,
  requireSameOrigin,
} from './security.js'

const MEDIA_TYPES = new Set(['MOVIE', 'TV'])
const MAX_RECENT_ACTIVITY = 100
const MAX_TMDB_ID = 2_147_483_647
const LIBRARY_CSRF_COOKIE_NAME = 'alphaplay_library_csrf'
const ALLOWED_WATCHLIST_FIELDS = new Set(['mediaType', 'tmdbId', 'title', 'posterPath'])
const ALLOWED_ACTIVITY_FIELDS = new Set([
  ...ALLOWED_WATCHLIST_FIELDS,
  'seasonNumber',
  'episodeNumber',
])

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasOnlyFields(value, allowedFields) {
  return Object.keys(value).every(field => allowedFields.has(field))
}

function validateMediaInput(body, allowedFields) {
  if (!isRecord(body) || !hasOnlyFields(body, allowedFields)) {
    return { error: 'Request must contain only supported fields.' }
  }

  const { mediaType, tmdbId } = body
  if (!MEDIA_TYPES.has(mediaType)) {
    return { error: 'Media type must be MOVIE or TV.' }
  }
  if (!Number.isSafeInteger(tmdbId) || tmdbId < 1 || tmdbId > MAX_TMDB_ID) {
    return { error: 'TMDB ID must be a positive integer.' }
  }

  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (!title || title.length > 200 || /[\u0000-\u001f\u007f]/.test(title)) {
    return { error: 'Title must be between 1 and 200 valid characters.' }
  }

  let posterPath = null
  if (body.posterPath !== undefined && body.posterPath !== null) {
    if (
      typeof body.posterPath !== 'string'
      || body.posterPath.length > 500
      || !body.posterPath.startsWith('/')
      || body.posterPath.startsWith('//')
      || /[\u0000-\u001f\u007f]/.test(body.posterPath)
    ) {
      return { error: 'Poster path must be a valid TMDB image path or null.' }
    }
    posterPath = body.posterPath
  }

  return { mediaType, tmdbId, title, posterPath }
}

function validateActivity(body) {
  const input = validateMediaInput(body, ALLOWED_ACTIVITY_FIELDS)
  if (input.error) return input

  const hasSeason = Object.hasOwn(body, 'seasonNumber')
  const hasEpisode = Object.hasOwn(body, 'episodeNumber')

  if (input.mediaType === 'MOVIE') {
    if (hasSeason || hasEpisode) {
      return { error: 'Season and episode numbers are only valid for TV.' }
    }
    return { ...input, seasonNumber: null, episodeNumber: null }
  }

  if (hasSeason !== hasEpisode) {
    return { error: 'TV episode activity must include both season and episode numbers.' }
  }
  if (!hasSeason) return { ...input, seasonNumber: null, episodeNumber: null }
  if (
    !Number.isSafeInteger(body.seasonNumber)
    || body.seasonNumber < 1
    || body.seasonNumber > MAX_TMDB_ID
    || !Number.isSafeInteger(body.episodeNumber)
    || body.episodeNumber < 1
    || body.episodeNumber > MAX_TMDB_ID
  ) {
    return { error: 'Season and episode numbers must be positive integers.' }
  }

  return { ...input, seasonNumber: body.seasonNumber, episodeNumber: body.episodeNumber }
}

function validateListQuery(query) {
  if (Object.keys(query).length) {
    return { error: 'Query parameters are not supported.' }
  }
  return null
}

function validateNoRequestBody(body) {
  if (body !== undefined && (!isRecord(body) || Object.keys(body).length > 0)) {
    return { error: 'Request body is not supported.' }
  }
  return null
}

export function createLibraryRouter({
  prisma,
  csrfSecret,
  clientOrigin,
  isProduction = false,
}) {
  const router = Router()
  const requireCustomer = requireAuthentication(prisma, isProduction)
  const protectMutation = [
    requireSameOrigin(clientOrigin),
    requireCsrf(csrfSecret, LIBRARY_CSRF_COOKIE_NAME),
  ]

  router.get('/csrf', (_request, response) => {
    const token = createCsrfToken(csrfSecret)
    response.cookie(
      LIBRARY_CSRF_COOKIE_NAME,
      token,
      csrfCookieOptions(isProduction, '/api/library'),
    )
    response.set('Cache-Control', 'no-store')
    response.json({ csrfToken: token })
  })

  router.use(requireCustomer)

  router.get('/watchlist', async (request, response, next) => {
    const queryError = validateListQuery(request.query)
    if (queryError) return response.status(400).json(queryError)

    try {
      const items = await prisma.watchlistEntry.findMany({
        where: { userId: request.auth.userId },
        orderBy: [{ addedAt: 'desc' }, { id: 'desc' }],
      })
      response.json({ items })
    } catch (error) {
      next(error)
    }
  })

  router.post('/watchlist', ...protectMutation, async (request, response, next) => {
    const input = validateMediaInput(request.body, ALLOWED_WATCHLIST_FIELDS)
    if (input.error) return response.status(400).json({ error: input.error })

    try {
      const item = await prisma.watchlistEntry.upsert({
        where: {
          userId_mediaType_tmdbId: {
            userId: request.auth.userId,
            mediaType: input.mediaType,
            tmdbId: input.tmdbId,
          },
        },
        create: {
          ...input,
          userId: request.auth.userId,
        },
        update: {
          title: input.title,
          ...(Object.hasOwn(request.body, 'posterPath') ? { posterPath: input.posterPath } : {}),
        },
      })
      response.json({ item })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/watchlist/:mediaType/:tmdbId', ...protectMutation, async (request, response, next) => {
    const bodyError = validateNoRequestBody(request.body)
    if (bodyError) return response.status(400).json(bodyError)

    const { mediaType } = request.params
    const tmdbId = Number(request.params.tmdbId)
    if (
      !MEDIA_TYPES.has(mediaType)
      || !/^[1-9]\d*$/.test(request.params.tmdbId)
      || !Number.isSafeInteger(tmdbId)
      || tmdbId > MAX_TMDB_ID
    ) {
      return response.status(400).json({ error: 'Media type or TMDB ID is invalid.' })
    }

    try {
      await prisma.watchlistEntry.deleteMany({
        where: { userId: request.auth.userId, mediaType, tmdbId },
      })
      response.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  router.get('/recent', async (request, response, next) => {
    const queryError = validateListQuery(request.query)
    if (queryError) return response.status(400).json(queryError)

    try {
      const items = await prisma.recentActivity.findMany({
        where: { userId: request.auth.userId },
        orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
        take: MAX_RECENT_ACTIVITY,
      })
      response.json({ items, limit: MAX_RECENT_ACTIVITY })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/recent/:mediaType/:tmdbId', ...protectMutation, async (request, response, next) => {
    const bodyError = validateNoRequestBody(request.body)
    if (bodyError) return response.status(400).json(bodyError)

    const { mediaType } = request.params
    const tmdbId = Number(request.params.tmdbId)
    if (
      !MEDIA_TYPES.has(mediaType)
      || !/^[1-9]\d*$/.test(request.params.tmdbId)
      || !Number.isSafeInteger(tmdbId)
      || tmdbId > MAX_TMDB_ID
    ) {
      return response.status(400).json({ error: 'Media type or TMDB ID is invalid.' })
    }

    try {
      await prisma.recentActivity.deleteMany({
        where: { userId: request.auth.userId, mediaType, tmdbId },
      })
      response.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  router.post('/recent', ...protectMutation, async (request, response, next) => {
    const input = validateActivity(request.body)
    if (input.error) return response.status(400).json({ error: input.error })

    try {
      const item = await prisma.$transaction(async transaction => {
        const where = {
          userId: request.auth.userId,
          mediaType: input.mediaType,
          tmdbId: input.tmdbId,
          seasonNumber: input.seasonNumber,
          episodeNumber: input.episodeNumber,
        }
        const existing = await transaction.recentActivity.findFirst({
          where,
          orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
        })
        const data = {
          title: input.title,
          ...(Object.hasOwn(request.body, 'posterPath') ? { posterPath: input.posterPath } : {}),
          openedAt: new Date(),
        }
        const activity = existing
          ? await transaction.recentActivity.update({ where: { id: existing.id }, data })
          : await transaction.recentActivity.create({
            data: {
              ...where,
              ...data,
              posterPath: input.posterPath,
            },
          })

        const excessItems = await transaction.recentActivity.findMany({
          where: { userId: request.auth.userId },
          orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
          skip: MAX_RECENT_ACTIVITY,
          select: { id: true },
        })
        if (excessItems.length) {
          await transaction.recentActivity.deleteMany({
            where: {
              userId: request.auth.userId,
              id: { in: excessItems.map(entry => entry.id) },
            },
          })
        }
        return { activity, created: !existing }
      })
      response.status(item.created ? 201 : 200).json({ item: item.activity })
    } catch (error) {
      next(error)
    }
  })

  return router
}
