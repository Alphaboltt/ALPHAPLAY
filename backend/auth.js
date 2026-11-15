import { createHash, randomBytes } from 'node:crypto'
import argon2 from 'argon2'
import { Router } from 'express'
import { createClientIpRateLimiter } from './rate-limit.js'
import {
  createCsrfToken,
  createSessionToken,
  csrfCookieOptions,
  hashSessionToken,
  readCookie,
  requireCsrf,
  requireSameOrigin,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  sessionCookieOptions,
  CSRF_COOKIE_NAME,
  ADMIN_SESSION_COOKIE_NAME,
  adminSessionCookieOptions,
} from './security.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PASSWORD_RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/
const PASSWORD_RESET_TOKEN_TTL_MS = 30 * 60 * 1000
const DUMMY_PASSWORD_HASH = await argon2.hash(randomBytes(32).toString('hex'), {
  type: argon2.argon2id,
})

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    createdAt: user.createdAt,
    profile: user.profile
      ? {
        displayName: user.profile.displayName,
        avatarUrl: user.profile.avatarUrl,
      }
      : null,
  }
}

function validateProfileUpdate(body) {
  const allowedFields = new Set(['displayName', 'avatarUrl'])
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).some(key => !allowedFields.has(key))
    || Object.keys(body).length === 0) {
    return { error: 'Update a valid display name or profile picture.' }
  }

  const update = {}
  if (Object.hasOwn(body, 'displayName')) {
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : ''
    if (!displayName || displayName.length > 80 || /[\u0000-\u001f\u007f]/.test(displayName)) {
      return { error: 'Name must be between 1 and 80 valid characters.' }
    }
    update.displayName = displayName
  }
  if (Object.hasOwn(body, 'avatarUrl')) {
    if (body.avatarUrl !== null && !isValidAvatarDataUrl(body.avatarUrl)) {
      return { error: 'Choose a supported image no larger than 300 KB.' }
    }
    update.avatarUrl = body.avatarUrl
  }
  return update
}

function isValidAvatarDataUrl(value) {
  if (typeof value !== 'string') return false
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match) return false
  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.length === 0 || bytes.length > 300 * 1024) return false
  if (bytes.toString('base64') !== match[2]) return false

  const [mime, data] = [match[1], bytes]
  if (mime === 'jpeg') return data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
  if (mime === 'png') return data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  return data.toString('ascii', 0, 4) === 'RIFF'
    && data.toString('ascii', 8, 12) === 'WEBP'
}

function validateRegistration(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''

  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) {
    return { error: 'Name must be between 1 and 80 valid characters.' }
  }
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return { error: 'Enter a valid email address.' }
  }
  if (password.length < 12 || password.length > 128) {
    return { error: 'Password must be between 12 and 128 characters.' }
  }
  return { name, email, password }
}

function validatePasswordResetRequest(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return null
  return email
}

function validatePasswordReset(body) {
  const token = typeof body?.token === 'string' ? body.token : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  const confirmPassword = typeof body?.confirmPassword === 'string' ? body.confirmPassword : ''
  if (!PASSWORD_RESET_TOKEN_PATTERN.test(token)) {
    return { error: 'This password reset link is invalid or has expired.' }
  }
  if (password.length < 12 || password.length > 128) {
    return { error: 'Use a password between 12 and 128 characters.' }
  }
  if (confirmPassword !== password) {
    return { error: 'The passwords do not match.' }
  }
  return { token, password }
}

function hashPasswordResetToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

export async function issuePasswordReset(prisma, { user, emailSender, clientOrigin }) {
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashPasswordResetToken(token)
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS)
  await prisma.$transaction(async transaction => {
    await transaction.passwordResetToken.deleteMany({ where: { userId: user.id } })
    await transaction.passwordResetToken.create({
      data: { tokenHash, userId: user.id, expiresAt },
    })
  })

  const resetUrl = new URL('/reset-password', clientOrigin)
  resetUrl.hash = new URLSearchParams({ token }).toString()
  try {
    await emailSender.send({ to: user.email, resetUrl: resetUrl.toString() })
    return true
  } catch {
    await prisma.passwordResetToken.deleteMany({ where: { tokenHash } })
    console.error('Password reset email delivery failed.')
    return false
  }
}

export function validateLogin(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (email.length > 254 || !EMAIL_PATTERN.test(email) || password.length < 1 || password.length > 128) {
    return null
  }
  return { email, password }
}

export async function verifyLoginCredentials(prisma, input) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: { profile: true },
  })
  const passwordMatches = await argon2.verify(user?.passwordHash || DUMMY_PASSWORD_HASH, input.password)
  return user && passwordMatches ? user : null
}

function clearSessionCookie(response, isProduction) {
  response.clearCookie(SESSION_COOKIE_NAME, {
    ...sessionCookieOptions(isProduction),
    maxAge: undefined,
  })
}

async function revokeCookieSession(prisma, request) {
  const token = readCookie(request, SESSION_COOKIE_NAME)
  if (!token || token.length > 256) return
  await prisma.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } })
}

async function issueSession(prisma, request, response, user, isProduction) {
  await revokeCookieSession(prisma, request)
  const token = createSessionToken()
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS)
  await prisma.session.create({
    data: {
      tokenHash: hashSessionToken(token),
      userId: user.id,
      expiresAt,
    },
  })
  response.cookie(SESSION_COOKIE_NAME, token, sessionCookieOptions(isProduction))
}

function createLimiter(windowMs, limit, message) {
  return createClientIpRateLimiter({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: message },
  })
}

export function createAuthRouter({
  prisma,
  csrfSecret,
  clientOrigin,
  emailSender,
  isProduction = false,
}) {
  const router = Router()
  const csrfForMutation = [requireSameOrigin(clientOrigin), requireCsrf(csrfSecret)]
  const registrationLimiter = createLimiter(
    60 * 60 * 1000,
    5,
    'Too many registration attempts. Try again later.',
  )
  const loginLimiter = createLimiter(
    15 * 60 * 1000,
    10,
    'Too many login attempts. Try again later.',
  )
  const passwordChangeLimiter = createLimiter(
    15 * 60 * 1000,
    5,
    'Too many password change attempts. Try again later.',
  )
  const passwordResetRequestLimiter = createLimiter(
    60 * 60 * 1000,
    5,
    'Too many password reset requests. Try again later.',
  )
  const passwordResetLimiter = createLimiter(
    15 * 60 * 1000,
    10,
    'Too many password reset attempts. Try again later.',
  )

  router.get('/csrf', (request, response) => {
    const token = createCsrfToken(csrfSecret)
    response.cookie(CSRF_COOKIE_NAME, token, csrfCookieOptions(isProduction))
    response.set('Cache-Control', 'no-store')
    response.json({ csrfToken: token })
  })

  router.post('/register', ...csrfForMutation, registrationLimiter, async (request, response, next) => {
    const input = validateRegistration(request.body)
    if (input.error) return response.status(400).json({ error: input.error })

    try {
      const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id })
      const user = await prisma.user.create({
        data: {
          email: input.email,
          passwordHash,
          profile: { create: { displayName: input.name } },
        },
        include: { profile: true },
      })
      response.status(201).json({ user: publicUser(user) })
    } catch (error) {
      if (error?.code === 'P2002') {
        return response.status(409).json({ error: 'An account with that email already exists.' })
      }
      next(error)
    }
  })

  router.post('/login', ...csrfForMutation, loginLimiter, async (request, response, next) => {
    const input = validateLogin(request.body)
    if (!input) return response.status(400).json({ error: 'Enter a valid email and password.' })

    try {
      const user = await verifyLoginCredentials(prisma, input)
      if (!user) {
        return response.status(401).json({ error: 'Email or password is incorrect.' })
      }

      await issueSession(prisma, request, response, user, isProduction)
      response.json({ user: publicUser(user) })
    } catch (error) {
      next(error)
    }
  })

  router.post('/forgot-password', ...csrfForMutation, passwordResetRequestLimiter, async (request, response, next) => {
    response.set('Cache-Control', 'no-store')
    const email = validatePasswordResetRequest(request.body)
    if (!email) return response.status(400).json({ error: 'Enter a valid email address.' })
    if (!emailSender?.configured) {
      return response.status(503).json({
        error: 'Password recovery is unavailable until email delivery is configured.',
      })
    }

    try {
      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, email: true },
      })
      if (user) {
        await issuePasswordReset(prisma, { user, emailSender, clientOrigin })
      }

      response.status(202).json({
        message: 'If an account exists and email delivery is available, a password reset link will be sent.',
      })
    } catch (error) {
      next(error)
    }
  })

  router.post('/reset-password', ...csrfForMutation, passwordResetLimiter, async (request, response, next) => {
    response.set('Cache-Control', 'no-store')
    const input = validatePasswordReset(request.body)
    if (input.error) return response.status(400).json({ error: input.error })

    try {
      const tokenHash = hashPasswordResetToken(input.token)
      const resetToken = await prisma.passwordResetToken.findUnique({
        where: { tokenHash },
      })
      if (!resetToken || resetToken.expiresAt <= new Date()) {
        return response.status(400).json({
          error: 'This password reset link is invalid or has expired.',
        })
      }

      const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id })
      const consumed = await prisma.$transaction(async transaction => {
        const result = await transaction.passwordResetToken.deleteMany({
          where: { tokenHash, expiresAt: { gt: new Date() } },
        })
        if (result.count !== 1) return false

        await transaction.user.update({
          where: { id: resetToken.userId },
          data: { passwordHash },
        })
        await transaction.session.deleteMany({ where: { userId: resetToken.userId } })
        return true
      })
      if (!consumed) {
        return response.status(400).json({
          error: 'This password reset link is invalid or has expired.',
        })
      }

      response.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  router.get('/me', requireAuthentication(prisma, isProduction), (request, response) => {
    response.json({ user: publicUser(request.auth.user) })
  })

  router.patch('/profile', ...csrfForMutation, requireAuthentication(prisma, isProduction), async (request, response, next) => {
    const input = validateProfileUpdate(request.body)
    if (input.error) return response.status(400).json({ error: input.error })

    try {
      const profile = await prisma.profile.upsert({
        where: { userId: request.auth.userId },
        create: { userId: request.auth.userId, ...input },
        update: input,
      })
      response.json({ user: publicUser({ ...request.auth.user, profile }) })
    } catch (error) {
      next(error)
    }
  })

  router.post('/change-password', ...csrfForMutation, requireAuthentication(prisma, isProduction), passwordChangeLimiter, async (request, response, next) => {
    const { currentPassword, newPassword, confirmPassword } = request.body || {}
    if (
      typeof currentPassword !== 'string'
      || currentPassword.length < 1
      || currentPassword.length > 128
      || typeof newPassword !== 'string'
      || newPassword.length < 12
      || newPassword.length > 128
      || typeof confirmPassword !== 'string'
      || confirmPassword !== newPassword
    ) {
      return response.status(400).json({ error: 'Enter a valid current password and matching new passwords (12–128 characters).' })
    }

    try {
      const matches = await argon2.verify(request.auth.user.passwordHash, currentPassword)
      if (!matches) return response.status(400).json({ error: 'The current password is incorrect.' })

      const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id })
      await prisma.user.update({
        where: { id: request.auth.userId },
        data: { passwordHash },
      })
      response.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  router.post('/logout', ...csrfForMutation, async (request, response, next) => {
    try {
      await revokeCookieSession(prisma, request)
      clearSessionCookie(response, isProduction)
      response.clearCookie(CSRF_COOKIE_NAME, {
        ...csrfCookieOptions(isProduction),
        maxAge: undefined,
      })
      response.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  return router
}

export function requireAuthentication(prisma, isProduction = false) {
  return createSessionMiddleware(prisma, isProduction, {
    cookieName: SESSION_COOKIE_NAME,
    requireAdminSession: false,
  })
}

export function requireAdministrator(prisma, isProduction = false) {
  return requireAdminAuthentication(prisma, isProduction)
}

export function requireAdminAuthentication(prisma, isProduction = false) {
  return createSessionMiddleware(prisma, isProduction, {
    cookieName: ADMIN_SESSION_COOKIE_NAME,
    requireAdminSession: true,
  })
}

function createSessionMiddleware(prisma, isProduction, { cookieName, requireAdminSession }) {
  return async (request, response, next) => {
    const token = readCookie(request, cookieName)
    if (!token || token.length > 256) {
      try {
        if (requireAdminSession && !token) {
          const customerToken = readCookie(request, SESSION_COOKIE_NAME)
          if (customerToken && customerToken.length <= 256) {
            const customerSession = await prisma.session.findUnique({
              where: { tokenHash: hashSessionToken(customerToken) },
              select: { expiresAt: true },
            })
            if (customerSession && customerSession.expiresAt > new Date()) {
              return response.status(403).json({ error: 'Administrator access required.' })
            }
          }
        }
        response.clearCookie(cookieName, {
          ...(requireAdminSession
            ? adminSessionCookieOptions(isProduction)
            : sessionCookieOptions(isProduction)),
          maxAge: undefined,
        })
        return response.status(401).json({ error: 'Authentication required.' })
      } catch (error) {
        return next(error)
      }
    }

    try {
      const tokenHash = hashSessionToken(token)
      const session = await prisma.session.findUnique({
        where: { tokenHash },
        include: { user: { include: { profile: true } } },
      })
      if (!session) {
        response.clearCookie(cookieName, {
          ...(requireAdminSession
            ? adminSessionCookieOptions(isProduction)
            : sessionCookieOptions(isProduction)),
          maxAge: undefined,
        })
        return response.status(401).json({ error: 'Authentication required.' })
      }
      if (session.expiresAt <= new Date()) {
        await prisma.session.deleteMany({ where: { tokenHash } })
        response.clearCookie(cookieName, {
          ...(requireAdminSession
            ? adminSessionCookieOptions(isProduction)
            : sessionCookieOptions(isProduction)),
          maxAge: undefined,
        })
        return response.status(401).json({ error: 'Authentication required.' })
      }

      if (requireAdminSession && !session.isAdminSession) {
        return response.status(401).json({ error: 'Authentication required.' })
      }
      if (requireAdminSession && session.user.role !== 'ADMIN') {
        return response.status(403).json({ error: 'Administrator access required.' })
      }

      request.auth = { userId: session.userId, user: session.user }
      return next()
    } catch (error) {
      return next(error)
    }
  }
}
