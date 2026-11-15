import { Router } from 'express'
import { issuePasswordReset, requireAdminAuthentication } from './auth.js'
import {
  MAX_REENGAGEMENT_RECIPIENTS,
  REENGAGEMENT_DAYS,
  findInactiveUsers,
  latestDate,
  loadLastActiveAtByUserId,
  resolveReengagementContent,
  sendReengagementBatch,
} from './reengagement.js'
import {
  ADMIN_CSRF_COOKIE_NAME,
  requireCsrf,
  requireSameOrigin,
} from './security.js'

const ROLES = new Set(['USER', 'ADMIN'])
const SORT_FIELDS = new Set(['createdAt', 'email', 'updatedAt'])
const MAX_PAGE_SIZE = 100
const MAX_PAGE = 100000
const MAX_SUBJECT_LENGTH = 120
const MAX_MESSAGE_LENGTH = 2000

const USER_SELECT = {
  id: true,
  email: true,
  role: true,
  createdAt: true,
  updatedAt: true,
  profile: { select: { displayName: true, avatarUrl: true } },
  _count: { select: { watchlist: true, activity: true } },
}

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
    'role',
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

  if (query.search !== undefined && typeof query.search !== 'string') {
    throw new RequestError(400, 'Search must be a string.')
  }
  const search = typeof query.search === 'string' ? query.search.trim() : ''
  if (search.length > 200) throw new RequestError(400, 'Search must not exceed 200 characters.')

  const where = {}
  if (search) {
    where.email = { contains: search, mode: 'insensitive' }
  }

  if (query.role !== undefined) {
    if (typeof query.role !== 'string' || !ROLES.has(query.role)) {
      throw new RequestError(400, 'Role filter is invalid.')
    }
    where.role = query.role
  }

  const sortBy = query.sortBy === undefined ? 'createdAt' : query.sortBy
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

function parseUserId(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(value)) {
    throw new RequestError(400, 'User ID is invalid.')
  }
  return value
}

function parseRoleChange(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError(400, 'Request body must be an object.')
  }
  const keys = Object.keys(body)
  if (keys.some(key => key !== 'role')) {
    throw new RequestError(400, 'Only role can be updated.')
  }
  if (keys.length === 0) throw new RequestError(400, 'A role is required.')
  if (typeof body.role !== 'string' || !ROLES.has(body.role)) {
    throw new RequestError(400, 'Role must be USER or ADMIN.')
  }
  return body.role
}

function rejectRequestBody(body) {
  if (body === undefined || body === null) return
  if (typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length === 0) return
  throw new RequestError(400, 'This request does not accept a request body.')
}

function parseDaysValue(value) {
  const parsed = typeof value === 'number'
    ? value
    : (typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : null)
  return parsed !== null && Number.isSafeInteger(parsed) && REENGAGEMENT_DAYS.includes(parsed)
    ? parsed
    : null
}

function parseInactiveQuery(query) {
  if (Object.keys(query).some(key => key !== 'days')) {
    throw new RequestError(400, 'A query parameter is not supported.')
  }
  const days = parseDaysValue(query.days)
  if (days === null) {
    throw new RequestError(400, `Days must be one of ${REENGAGEMENT_DAYS.join(', ')}.`)
  }
  return days
}

function parseReengagementBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError(400, 'Request body must be an object.')
  }
  const allowedFields = new Set(['days', 'subject', 'message'])
  if (Object.keys(body).some(key => !allowedFields.has(key))) {
    throw new RequestError(400, 'Only days, subject, and message can be provided.')
  }
  const days = parseDaysValue(body.days)
  if (days === null) {
    throw new RequestError(400, `Days must be one of ${REENGAGEMENT_DAYS.join(', ')}.`)
  }
  if (typeof body.subject !== 'string' || !body.subject.trim()) {
    throw new RequestError(400, 'A subject is required.')
  }
  const subject = body.subject.trim()
  if (subject.length > MAX_SUBJECT_LENGTH) {
    throw new RequestError(400, `Subject must not exceed ${MAX_SUBJECT_LENGTH} characters.`)
  }
  if (typeof body.message !== 'string' || !body.message.trim()) {
    throw new RequestError(400, 'A message is required.')
  }
  const message = body.message.trim()
  if (message.length > MAX_MESSAGE_LENGTH) {
    throw new RequestError(400, `Message must not exceed ${MAX_MESSAGE_LENGTH} characters.`)
  }
  return { days, subject, message }
}

function summarizeUser(user, { lastActiveAt = null, catalogActionCount = 0 } = {}) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    profile: user.profile
      ? {
        displayName: user.profile.displayName,
        avatarUrl: user.profile.avatarUrl,
      }
      : null,
    profileCount: user.profile ? 1 : 0,
    watchlistCount: user._count?.watchlist ?? 0,
    activityCount: user._count?.activity ?? 0,
    lastActiveAt,
    catalogActionCount,
  }
}

async function loadUserExtras(prisma, userIds) {
  const catalogActions = new Map()
  const lastActiveAt = await loadLastActiveAtByUserId(prisma, userIds)
  if (userIds.length === 0) return { lastActiveAt, catalogActions }

  const [movieAuditGroups, tvAuditGroups] = await Promise.all([
    prisma.adminAuditLog.groupBy({
      by: ['administratorId'],
      where: { administratorId: { in: userIds } },
      _count: { _all: true },
    }),
    prisma.tVAdminAuditLog.groupBy({
      by: ['administratorId'],
      where: { administratorId: { in: userIds } },
      _count: { _all: true },
    }),
  ])

  for (const group of [...movieAuditGroups, ...tvAuditGroups]) {
    const count = group._count?._all || 0
    catalogActions.set(
      group.administratorId,
      (catalogActions.get(group.administratorId) || 0) + count,
    )
  }
  return { lastActiveAt, catalogActions }
}

export function createUsersRouter({
  prisma,
  csrfSecret,
  adminOrigin,
  emailSender,
  customerOrigin,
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
      const [users, total] = await prisma.$transaction([
        prisma.user.findMany({
          where,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: USER_SELECT,
        }),
        prisma.user.count({ where }),
      ])
      const extras = await loadUserExtras(prisma, users.map(user => user.id))
      response.json({
        items: users.map(user => summarizeUser(user, {
          lastActiveAt: extras.lastActiveAt.get(user.id) ?? null,
          catalogActionCount: extras.catalogActions.get(user.id) ?? 0,
        })),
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

  router.get('/inactive', requireAdmin, async (request, response, next) => {
    try {
      const days = parseInactiveQuery(request.query)
      const recipients = await findInactiveUsers(prisma, { days })
      response.json({ days, count: recipients.length, recipients })
    } catch (error) {
      next(error)
    }
  })

  router.post('/re-engagement', requireAdmin, ...requireMutationProtection, async (request, response, next) => {
    try {
      const { days, subject, message } = parseReengagementBody(request.body)
      if (!emailSender?.configured || typeof emailSender.sendReengagement !== 'function') {
        throw new RequestError(503, 'Re-engagement email is unavailable until email delivery is configured.')
      }
      // Recipients are always recomputed here from the inactivity window;
      // a client-supplied recipient list is never accepted.
      const recipients = await findInactiveUsers(prisma, { days })
      if (recipients.length > MAX_REENGAGEMENT_RECIPIENTS) {
        throw new RequestError(409, `Too many members qualify (${recipients.length}). Narrow the inactivity window before sending.`)
      }
      if (recipients.length === 0) {
        return response.json({ sent: 0, failed: 0, failures: [], recipients: 0 })
      }
      const result = await sendReengagementBatch({
        emailSender,
        recipients,
        subject,
        message,
        siteUrl: customerOrigin,
      })
      response.json({ ...result, recipients: recipients.length })
    } catch (error) {
      next(error)
    }
  })

  router.post('/re-engagement/test', requireAdmin, ...requireMutationProtection, async (request, response, next) => {
    try {
      rejectRequestBody(request.body)
      if (!emailSender?.configured || typeof emailSender.sendReengagement !== 'function') {
        throw new RequestError(503, 'Re-engagement email is unavailable until email delivery is configured.')
      }
      // The recipient is always the signed-in administrator's own account,
      // resolved from the session. Nothing in the request can redirect this
      // email to anyone else.
      const admin = await prisma.user.findUnique({
        where: { id: request.auth.userId },
        select: { id: true, email: true, profile: { select: { displayName: true } } },
      })
      if (!admin) throw new RequestError(404, 'User was not found.')
      // Same content resolution as the automated day-3 email, so the test is
      // exactly what a member receives — only the subject carries a marker.
      const { subject, message } = resolveReengagementContent()
      const result = await sendReengagementBatch({
        emailSender,
        recipients: [{ email: admin.email, profileName: admin.profile?.displayName ?? null }],
        subject: `[TEST] ${subject}`,
        message,
        siteUrl: customerOrigin,
      })
      if (result.sent === 0) {
        throw new RequestError(502, 'The test email could not be delivered.')
      }
      response.json({ sent: true, to: admin.email })
    } catch (error) {
      next(error)
    }
  })

  router.get('/:id', requireAdmin, async (request, response, next) => {
    try {
      const id = parseUserId(request.params.id)
      const user = await prisma.user.findUnique({ where: { id }, select: USER_SELECT })
      if (!user) throw new RequestError(404, 'User was not found.')

      const [
        recentActivity,
        activeSessionCount,
        lastActivity,
        lastSession,
        movieAuditCount,
        tvAuditCount,
      ] = await Promise.all([
        prisma.recentActivity.findMany({
          where: { userId: id },
          orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
          take: 10,
          select: {
            mediaType: true,
            tmdbId: true,
            title: true,
            posterPath: true,
            openedAt: true,
          },
        }),
        prisma.session.count({
          where: { userId: id, expiresAt: { gt: new Date() } },
        }),
        prisma.recentActivity.findFirst({
          where: { userId: id },
          orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
          select: { openedAt: true },
        }),
        prisma.session.findFirst({
          where: { userId: id },
          orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
          select: { lastSeenAt: true },
        }),
        prisma.adminAuditLog.count({ where: { administratorId: id } }),
        prisma.tVAdminAuditLog.count({ where: { administratorId: id } }),
      ])

      response.json({
        item: {
          ...summarizeUser(user, {
            lastActiveAt: latestDate(lastActivity?.openedAt, lastSession?.lastSeenAt),
            catalogActionCount: movieAuditCount + tvAuditCount,
          }),
          activeSessionCount,
          recentActivity: recentActivity.map(item => ({
            mediaType: item.mediaType,
            tmdbId: item.tmdbId,
            title: item.title,
            posterPath: item.posterPath,
            openedAt: item.openedAt,
          })),
          catalogAuditActivity: {
            movies: movieAuditCount,
            tvSeries: tvAuditCount,
          },
        },
      })
    } catch (error) {
      next(error)
    }
  })

  router.patch('/:id/role', requireAdmin, ...requireMutationProtection, async (request, response, next) => {
    try {
      const id = parseUserId(request.params.id)
      const role = parseRoleChange(request.body)
      const updated = await prisma.$transaction(async tx => {
        const existing = await tx.user.findUnique({ where: { id }, select: USER_SELECT })
        if (!existing) throw new RequestError(404, 'User was not found.')
        if (existing.id === request.auth.userId) {
          throw new RequestError(409, 'You cannot change your own role.')
        }
        if (existing.role === 'ADMIN' && role === 'USER') {
          const administrators = await tx.user.count({ where: { role: 'ADMIN' } })
          if (administrators <= 1) {
            throw new RequestError(409, 'The last administrator cannot be demoted.')
          }
        }
        return tx.user.update({ where: { id }, data: { role }, select: USER_SELECT })
      })
      const extras = await loadUserExtras(prisma, [updated.id])
      response.json({
        item: summarizeUser(updated, {
          lastActiveAt: extras.lastActiveAt.get(updated.id) ?? null,
          catalogActionCount: extras.catalogActions.get(updated.id) ?? 0,
        }),
      })
    } catch (error) {
      next(error)
    }
  })

  router.post('/:id/revoke-sessions', requireAdmin, ...requireMutationProtection, async (request, response, next) => {
    try {
      rejectRequestBody(request.body)
      const id = parseUserId(request.params.id)
      const user = await prisma.user.findUnique({
        where: { id },
        select: { id: true },
      })
      if (!user) throw new RequestError(404, 'User was not found.')
      if (user.id === request.auth.userId) {
        throw new RequestError(409, 'You cannot revoke your own sessions. Sign out to end your current session.')
      }
      const result = await prisma.session.deleteMany({ where: { userId: id } })
      response.json({ revokedSessions: result.count })
    } catch (error) {
      next(error)
    }
  })

  router.post('/:id/password-reset', requireAdmin, ...requireMutationProtection, async (request, response, next) => {
    try {
      rejectRequestBody(request.body)
      const id = parseUserId(request.params.id)
      const user = await prisma.user.findUnique({
        where: { id },
        select: { id: true, email: true },
      })
      if (!user) throw new RequestError(404, 'User was not found.')
      if (!emailSender?.configured) {
        throw new RequestError(503, 'Password recovery is unavailable until email delivery is configured.')
      }
      const delivered = await issuePasswordReset(prisma, {
        user,
        emailSender,
        clientOrigin: customerOrigin,
      })
      if (!delivered) {
        throw new RequestError(502, 'The password reset email could not be delivered.')
      }
      response.json({ message: 'Password reset email sent.' })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/:id', requireAdmin, ...requireMutationProtection, async (request, response, next) => {
    try {
      rejectRequestBody(request.body)
      const id = parseUserId(request.params.id)
      const deleted = await prisma.$transaction(async tx => {
        const existing = await tx.user.findUnique({
          where: { id },
          select: { id: true, email: true, role: true, createdAt: true },
        })
        if (!existing) throw new RequestError(404, 'User was not found.')
        if (existing.id === request.auth.userId) {
          throw new RequestError(409, 'You cannot delete your own account.')
        }
        if (existing.role === 'ADMIN') {
          const administrators = await tx.user.count({ where: { role: 'ADMIN' } })
          if (administrators <= 1) {
            throw new RequestError(409, 'The last administrator cannot be deleted.')
          }
        }
        await tx.session.deleteMany({ where: { userId: id } })
        await tx.passwordResetToken.deleteMany({ where: { userId: id } })
        await tx.watchlistEntry.deleteMany({ where: { userId: id } })
        await tx.recentActivity.deleteMany({ where: { userId: id } })
        await tx.profile.deleteMany({ where: { userId: id } })
        await tx.user.delete({ where: { id } })
        return existing
      })
      response.json({ item: deleted })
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
