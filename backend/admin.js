import { Router } from 'express'
import { createClientIpRateLimiter } from './rate-limit.js'
import {
  requireAdminAuthentication,
  validateLogin,
  verifyLoginCredentials,
} from './auth.js'
import {
  ADMIN_CSRF_COOKIE_NAME,
  ADMIN_SESSION_COOKIE_NAME,
  ADMIN_SESSION_TTL_MS,
  adminSessionCookieOptions,
  createCsrfToken,
  createSessionToken,
  csrfCookieOptions,
  hashSessionToken,
  readCookie,
  requireCsrf,
  requireSameOrigin,
} from './security.js'
import { createMoviesRouter } from './movies.js'
import { createTVSeriesRouter } from './tv-series.js'
import { createUsersRouter } from './users.js'

const DASHBOARD_RANGES = new Map([
  ['7d', 7],
  ['30d', 30],
  ['90d', 90],
])

function parseDashboardRange(query) {
  if (Object.keys(query).some(key => key !== 'range')) {
    return { error: 'Only the range query parameter is supported.' }
  }
  const range = query.range === undefined ? '30d' : query.range
  if (typeof range !== 'string' || !DASHBOARD_RANGES.has(range)) {
    return { error: 'Range must be one of 7d, 30d, or 90d.' }
  }
  return { range, days: DASHBOARD_RANGES.get(range) }
}

function startOfUtcDay(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
}

function dateKey(value) {
  return new Date(value).toISOString().slice(0, 10)
}

// Zero-filled per-day series (UTC) for the dashboard range, oldest first.
function zeroFilledDays(startDate, days, countsByDate) {
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(startDate)
    date.setUTCDate(startDate.getUTCDate() + index)
    const key = dateKey(date)
    return { date: key, count: countsByDate.get(key) || 0 }
  })
}

function mediaTypeCounts(groups) {
  const counts = { movie: 0, tv: 0 }
  for (const group of groups) {
    if (group.mediaType === 'MOVIE') counts.movie = group._count._all
    if (group.mediaType === 'TV') counts.tv = group._count._all
  }
  return counts
}

function createLoginLimiter() {
  return createClientIpRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many administrator sign-in attempts. Try again later.' },
  })
}

export function createAdminRouter({
  prisma,
  csrfSecret,
  clientOrigin,
  customerOrigin,
  emailSender,
  tmdbApiKey = process.env.TMDB_API_KEY,
  fetchImpl = globalThis.fetch,
  isProduction = false,
}) {
  const router = Router()
  const csrfForMutation = [
    requireSameOrigin(clientOrigin),
    requireCsrf(csrfSecret, ADMIN_CSRF_COOKIE_NAME),
  ]

  router.get('/csrf', (_request, response) => {
    const token = createCsrfToken(csrfSecret)
    response.cookie(
      ADMIN_CSRF_COOKIE_NAME,
      token,
      csrfCookieOptions(isProduction, '/api/admin'),
    )
    response.set('Cache-Control', 'no-store')
    response.json({ csrfToken: token })
  })

  router.post('/login', ...csrfForMutation, createLoginLimiter(), async (request, response, next) => {
    const input = validateLogin(request.body)
    if (!input) return response.status(401).json({ error: 'Email or password is incorrect.' })

    try {
      const user = await verifyLoginCredentials(prisma, input)
      if (!user || user.role !== 'ADMIN') {
        return response.status(401).json({ error: 'Email or password is incorrect.' })
      }

      const oldToken = readCookie(request, ADMIN_SESSION_COOKIE_NAME)
      if (oldToken && oldToken.length <= 256) {
        await prisma.session.deleteMany({
          where: { tokenHash: hashSessionToken(oldToken), isAdminSession: true },
        })
      }

      const token = createSessionToken()
      await prisma.session.create({
        data: {
          tokenHash: hashSessionToken(token),
          userId: user.id,
          expiresAt: new Date(Date.now() + ADMIN_SESSION_TTL_MS),
          isAdminSession: true,
        },
      })
      response.cookie(ADMIN_SESSION_COOKIE_NAME, token, adminSessionCookieOptions(isProduction))
      response.json({ user: { id: user.id, email: user.email, role: user.role } })
    } catch (error) {
      next(error)
    }
  })

  router.get('/me', requireAdminAuthentication(prisma, isProduction), (request, response) => {
    const { id, email, role } = request.auth.user
    response.json({ user: { id, email, role } })
  })

  router.post('/logout', ...csrfForMutation, async (request, response, next) => {
    try {
      const token = readCookie(request, ADMIN_SESSION_COOKIE_NAME)
      if (token && token.length <= 256) {
        await prisma.session.deleteMany({
          where: { tokenHash: hashSessionToken(token), isAdminSession: true },
        })
      }
      response.clearCookie(ADMIN_SESSION_COOKIE_NAME, {
        ...adminSessionCookieOptions(isProduction),
        maxAge: undefined,
      })
      response.clearCookie(ADMIN_CSRF_COOKIE_NAME, {
        ...csrfCookieOptions(isProduction, '/api/admin'),
        maxAge: undefined,
      })
      response.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  router.get('/dashboard', requireAdminAuthentication(prisma, isProduction), async (request, response, next) => {
    response.set('Cache-Control', 'no-store')
    const parsedRange = parseDashboardRange(request.query)
    if (parsedRange.error) return response.status(400).json({ error: parsedRange.error })

    const { range, days } = parsedRange
    const today = startOfUtcDay(new Date())
    const startDate = new Date(today)
    startDate.setUTCDate(startDate.getUTCDate() - days + 1)

    try {
      const [
        registeredUsers,
        administrators,
        publishedMovies,
        draftMovies,
        publishedTVSeries,
        draftTVSeries,
        watchlistEntries,
        recentlyActiveMembers,
        titleOpenGroups,
        recentActivity,
        registrationGroups,
        newUsersInRange,
        topTitleGroups,
        watchlistTypeGroups,
        activityRows,
      ] = await Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { role: 'ADMIN' } }),
        prisma.movieCatalogEntry.count({ where: { status: 'PUBLISHED' } }),
        prisma.movieCatalogEntry.count({ where: { status: 'DRAFT' } }),
        prisma.tVCatalogEntry.count({ where: { status: 'PUBLISHED' } }),
        prisma.tVCatalogEntry.count({ where: { status: 'DRAFT' } }),
        prisma.watchlistEntry.count(),
        prisma.user.count({
          where: {
            role: 'USER',
            activity: { some: { openedAt: { gte: startDate } } },
          },
        }),
        prisma.recentActivity.groupBy({
          by: ['mediaType'],
          where: { openedAt: { gte: startDate } },
          _count: { _all: true },
        }),
        prisma.recentActivity.findMany({
          where: { openedAt: { gte: startDate } },
          orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
          take: 8,
          select: { mediaType: true, title: true, openedAt: true },
        }),
        prisma.$queryRaw`
          SELECT DATE_TRUNC('day', "createdAt" AT TIME ZONE 'UTC') AS "date",
            COUNT(*) AS "count"
          FROM "User"
          WHERE "createdAt" >= ${startDate}
          GROUP BY 1
          ORDER BY 1
        `,
        prisma.user.count({ where: { createdAt: { gte: startDate } } }),
        prisma.recentActivity.groupBy({
          by: ['mediaType', 'tmdbId', 'title'],
          where: { openedAt: { gte: startDate } },
          _count: { _all: true },
        }),
        // All-time split, so it sums to metrics.watchlistEntries.
        prisma.watchlistEntry.groupBy({
          by: ['mediaType'],
          _count: { _all: true },
        }),
        prisma.recentActivity.findMany({
          where: { openedAt: { gte: startDate } },
          select: { openedAt: true },
        }),
      ])

      const growthByDate = new Map(
        registrationGroups.map(row => [dateKey(row.date), Number(row.count)]),
      )
      const registrationGrowth = zeroFilledDays(startDate, days, growthByDate)
      const titleOpens = mediaTypeCounts(titleOpenGroups)
      const watchlistByType = mediaTypeCounts(watchlistTypeGroups)

      const activityByDate = new Map()
      for (const row of activityRows) {
        const key = dateKey(row.openedAt)
        activityByDate.set(key, (activityByDate.get(key) || 0) + 1)
      }
      const activityByDay = zeroFilledDays(startDate, days, activityByDate)

      const topTitles = topTitleGroups
        .map(group => ({
          mediaType: group.mediaType,
          tmdbId: group.tmdbId,
          title: group.title,
          count: group._count._all,
        }))
        .sort((a, b) => (
          b.count - a.count
          || a.title.localeCompare(b.title)
          || a.mediaType.localeCompare(b.mediaType)
          || a.tmdbId - b.tmdbId
        ))
        .slice(0, 10)

      response.json({
        range: { value: range, days },
        metrics: {
          registeredUsers,
          administrators,
          publishedMovies,
          publishedTVSeries,
          draftMovies,
          draftTVSeries,
          watchlistEntries,
          recentlyActiveMembers,
        },
        registrationGrowth,
        titleOpens,
        newUsersInRange,
        topTitles,
        watchlistByType,
        activityByDay,
        recentActivity: recentActivity.map(item => ({
          mediaType: item.mediaType,
          title: item.title,
          openedAt: item.openedAt,
        })),
      })
    } catch (error) {
      next(error)
    }
  })

  router.use('/movies', createMoviesRouter({
    prisma,
    csrfSecret,
    adminOrigin: clientOrigin,
    tmdbApiKey,
    fetchImpl,
    isProduction,
  }))
  router.use('/tv-series', createTVSeriesRouter({
    prisma,
    csrfSecret,
    adminOrigin: clientOrigin,
    tmdbApiKey,
    fetchImpl,
    isProduction,
  }))
  router.use('/users', createUsersRouter({
    prisma,
    csrfSecret,
    adminOrigin: clientOrigin,
    emailSender,
    customerOrigin,
    isProduction,
  }))

  return router
}
