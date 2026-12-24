import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const SESSION_COOKIE_NAME = 'alphaplay_session'
export const CSRF_COOKIE_NAME = 'alphaplay_csrf'
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const ADMIN_SESSION_COOKIE_NAME = 'alphaplay_admin_session'
export const ADMIN_CSRF_COOKIE_NAME = 'alphaplay_admin_csrf'
export const ADMIN_SESSION_TTL_MS = 30 * 60 * 1000
const SESSION_TOKEN_BYTES = 32

export function hashSessionToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function signCsrfNonce(nonce, secret) {
  return createHmac('sha256', secret).update(nonce).digest('base64url')
}

export function createCsrfToken(secret) {
  const nonce = randomBytes(32).toString('base64url')
  return `${nonce}.${signCsrfNonce(nonce, secret)}`
}

export function verifyCsrfToken(token, secret) {
  if (typeof token !== 'string') return false
  const parts = token.split('.')
  if (parts.length !== 2) return false

  const [nonce, signature] = parts
  const expected = signCsrfNonce(nonce, secret)
  const signatureBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)
  return signatureBuffer.length === expectedBuffer.length
    && timingSafeEqual(signatureBuffer, expectedBuffer)
}

export function readCookie(request, name) {
  const cookieHeader = request.headers.cookie
  if (!cookieHeader) return null

  for (const pair of cookieHeader.split(';')) {
    const separator = pair.indexOf('=')
    if (separator < 0 || pair.slice(0, separator).trim() !== name) continue
    try {
      return decodeURIComponent(pair.slice(separator + 1).trim())
    } catch {
      return null
    }
  }
  return null
}

export function createSessionToken() {
  return randomBytes(SESSION_TOKEN_BYTES).toString('base64url')
}

export function sessionCookieOptions(isProduction) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS,
  }
}

export function adminSessionCookieOptions(isProduction) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    path: '/api/admin',
    maxAge: ADMIN_SESSION_TTL_MS,
  }
}

export function csrfCookieOptions(isProduction, path = '/api/auth') {
  return {
    httpOnly: false,
    secure: isProduction,
    sameSite: 'strict',
    path,
    maxAge: 2 * 60 * 60 * 1000,
  }
}

export function getConfiguredOrigin(value = process.env.CLIENT_ORIGIN || 'http://localhost:5173') {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('CLIENT_ORIGIN must be a valid absolute URL.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value.replace(/\/$/, '')) {
    throw new Error('CLIENT_ORIGIN must be an HTTP(S) origin without a path.')
  }
  return url.origin
}

export function requireSameOrigin(clientOrigin) {
  return (request, response, next) => {
    if (request.get('origin') !== clientOrigin) {
      return response.status(403).json({ error: 'Request origin is not allowed.' })
    }
    next()
  }
}

export function requireCsrf(secret, cookieName = CSRF_COOKIE_NAME) {
  return (request, response, next) => {
    const cookieToken = readCookie(request, cookieName)
    const headerToken = request.get('x-csrf-token')
    if (
      !cookieToken
      || !headerToken
      || cookieToken !== headerToken
      || !verifyCsrfToken(cookieToken, secret)
    ) {
      return response.status(403).json({ error: 'CSRF validation failed.' })
    }
    next()
  }
}
