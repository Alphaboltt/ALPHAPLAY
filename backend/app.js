import 'dotenv/config'
import express from 'express'
import helmet from 'helmet'
import { createAdminRouter } from './admin.js'
import { createAuthRouter } from './auth.js'
import { createCatalogRouter } from './catalog.js'
import { createPasswordResetEmailSender } from './email.js'
import { createLibraryRouter } from './library.js'
import { createReengagementRouter } from './reengagement.js'
import { createTmdbRouter } from './tmdb.js'
import { getConfiguredOrigin } from './security.js'

export function createApp({
  prisma,
  csrfSecret = process.env.CSRF_SECRET,
  clientOrigin = process.env.CLIENT_ORIGIN,
  adminOrigin = process.env.ADMIN_ORIGIN,
  tmdbApiKey = process.env.TMDB_API_KEY,
  vidyEnabled = ['true', '1', 'yes', 'on'].includes(
    String(process.env.VIDY_ENABLED || '').trim().toLowerCase(),
  ),
  fetchImpl = globalThis.fetch,
  passwordResetEmailSender,
  cronSecret = process.env.CRON_SECRET,
  trustProxyHops = 0,
  isProduction = process.env.NODE_ENV === 'production',
}) {
  if (!prisma) throw new Error('A Prisma client must be provided to create the API app.')
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
    throw new Error('trustProxyHops must be a non-negative integer.')
  }
  if (typeof csrfSecret !== 'string' || Buffer.byteLength(csrfSecret) < 32) {
    throw new Error('CSRF_SECRET must contain at least 32 bytes.')
  }
  if (isProduction && (!clientOrigin || !adminOrigin)) {
    throw new Error('CLIENT_ORIGIN and ADMIN_ORIGIN must be explicitly configured in production.')
  }
  const allowedClientOrigin = getConfiguredOrigin(clientOrigin)
  const allowedAdminOrigin = getConfiguredOrigin(
    adminOrigin || 'http://localhost:5174',
  )
  const emailSender = passwordResetEmailSender || createPasswordResetEmailSender({
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.EMAIL_FROM,
    fetchImpl,
  })
  const allowedOrigins = new Set([allowedClientOrigin, allowedAdminOrigin])
  const app = express()

  app.disable('x-powered-by')
  app.set('trust proxy', trustProxyHops)
  app.use(helmet())
  app.use((request, response, next) => {
    const origin = request.get('origin')
    if (origin && !allowedOrigins.has(origin)) {
      return response.status(403).json({ error: 'Request origin is not allowed.' })
    }
    if (origin) {
      response.set('Access-Control-Allow-Origin', origin)
      response.set('Access-Control-Allow-Credentials', 'true')
      response.vary('Origin')
    }
    if (request.method === 'OPTIONS') {
      response.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS')
      response.set('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token')
      return response.status(204).end()
    }
    next()
  })
  app.use('/api/auth/profile', express.json({ limit: '420kb' }))
  app.use(express.json({ limit: '16kb' }))

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' })
  })
  app.get('/api/config', (_request, response) => {
    response.json({ vidyEnabled })
  })
  app.use('/api/catalog', createCatalogRouter({ prisma }))
  app.use('/api/tmdb', createTmdbRouter({ tmdbApiKey, fetchImpl }))
  app.use('/api/auth', createAuthRouter({
    prisma,
    csrfSecret,
    clientOrigin: allowedClientOrigin,
    emailSender,
    isProduction,
  }))
  app.use('/api/library', createLibraryRouter({
    prisma,
    csrfSecret,
    clientOrigin: allowedClientOrigin,
    isProduction,
  }))
  app.use('/api/admin', createAdminRouter({
    prisma,
    csrfSecret,
    clientOrigin: allowedAdminOrigin,
    customerOrigin: allowedClientOrigin,
    emailSender,
    tmdbApiKey,
    fetchImpl,
    isProduction,
  }))

  app.use('/api/internal/reengagement', createReengagementRouter({
    prisma,
    emailSender,
    clientOrigin: allowedClientOrigin,
    cronSecret,
  }))

  app.use('/api', (_request, response) => {
    response.status(404).json({ error: 'API route not found.' })
  })

  app.use((error, _request, response, _next) => {
    if (error instanceof SyntaxError && 'body' in error) {
      return response.status(400).json({ error: 'Request body must be valid JSON.' })
    }
    if (error?.type === 'entity.too.large') {
      return response.status(413).json({ error: 'Request body is too large.' })
    }
    console.error('Unhandled API request error.')
    response.status(500).json({ error: 'An unexpected server error occurred.' })
  })

  return app
}
