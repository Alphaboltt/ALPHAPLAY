import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { beforeEach, describe, it } from 'node:test'
import argon2 from 'argon2'
import request from 'supertest'
import { createApp } from './app.js'
import { provisionAdministrator } from './provision-admin.js'
import { hashSessionToken } from './security.js'

const CLIENT_ORIGIN = 'http://localhost:5173'
const ADMIN_ORIGIN = 'http://localhost:5174'
const CSRF_SECRET = 'test-secret-that-is-long-enough-123456'

function createMemoryPrisma() {
  const users = new Map()
  const usersByEmail = new Map()
  const sessions = new Map()
  const passwordResetTokens = new Map()

  const prisma = {
    async $transaction(operation) {
      return operation(prisma)
    },
    user: {
      async findUnique({ where }) {
        const user = where.email
          ? users.get(usersByEmail.get(where.email))
          : users.get(where.id)
        return user || null
      },
      async create({ data }) {
        if (usersByEmail.has(data.email)) {
          const error = new Error('Unique constraint')
          error.code = 'P2002'
          throw error
        }
        const id = randomUUID()
        const user = {
          id,
          email: data.email,
          passwordHash: data.passwordHash,
          createdAt: new Date('2024-01-01T00:00:00.000Z'),
          role: data.role || 'USER',
          profile: {
            id: randomUUID(),
            userId: id,
            displayName: data.profile.create.displayName,
            avatarUrl: null,
          },
        }
        users.set(id, user)
        usersByEmail.set(user.email, id)
        return user
      },
      async update({ where, data }) {
        const user = users.get(where.id)
        if (!user) throw new Error('User not found')
        Object.assign(user, data)
        return user
      },
    },
    profile: {
      async upsert({ where, create, update }) {
        const user = users.get(where.userId)
        if (!user) throw new Error('User not found')
        user.profile = {
          ...(user.profile || { id: randomUUID(), userId: where.userId, avatarUrl: null }),
          ...(!user.profile ? create : update),
        }
        return user.profile
      },
    },
    session: {
      async create({ data }) {
        const session = { id: randomUUID(), isAdminSession: false, ...data }
        sessions.set(session.tokenHash, session)
        return session
      },
      async findUnique({ where }) {
        const session = sessions.get(where.tokenHash)
        if (!session) return null
        return {
          ...session,
          user: users.get(session.userId),
        }
      },
      async deleteMany({ where }) {
        let count = 0
        for (const [tokenHash, session] of sessions) {
          if (where.tokenHash && tokenHash !== where.tokenHash) continue
          if (where.userId && session.userId !== where.userId) continue
          if (where.isAdminSession !== undefined && session.isAdminSession !== where.isAdminSession) continue
          sessions.delete(tokenHash)
          count += 1
        }
        return { count }
      },
    },
    passwordResetToken: {
      async create({ data }) {
        const record = { id: randomUUID(), createdAt: new Date(), ...data }
        passwordResetTokens.set(record.tokenHash, record)
        return record
      },
      async findUnique({ where }) {
        return passwordResetTokens.get(where.tokenHash) || null
      },
      async deleteMany({ where }) {
        let count = 0
        for (const [tokenHash, resetToken] of passwordResetTokens) {
          if (where.tokenHash && tokenHash !== where.tokenHash) continue
          if (where.userId && resetToken.userId !== where.userId) continue
          if (where.expiresAt?.gt && resetToken.expiresAt <= where.expiresAt.gt) continue
          passwordResetTokens.delete(tokenHash)
          count += 1
        }
        return { count }
      },
    },
  }
  return { prisma, users, sessions, passwordResetTokens }
}

function setup({ emailConfigured = true } = {}) {
  const memory = createMemoryPrisma()
  const emailMessages = []
  const app = createApp({
    prisma: memory.prisma,
    csrfSecret: CSRF_SECRET,
    clientOrigin: CLIENT_ORIGIN,
    adminOrigin: ADMIN_ORIGIN,
    passwordResetEmailSender: {
      configured: emailConfigured,
      async send(message) {
        emailMessages.push(message)
      },
    },
  })
  return { ...memory, app, emailMessages }
}

async function getCsrfToken(agent) {
  const response = await agent.get('/api/auth/csrf').expect(200)
  assert.equal(typeof response.body.csrfToken, 'string')
  return response.body.csrfToken
}

async function postWithCsrf(agent, path, body, expectedStatus = 200, origin = CLIENT_ORIGIN) {
  const csrfResponse = await agent.get('/api/auth/csrf').set('Origin', origin).expect(200)
  const csrfToken = csrfResponse.body.csrfToken
  return agent
    .post(path)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrfToken)
    .send(body)
    .expect(expectedStatus)
}

async function postAdminWithCsrf(agent, path, body, expectedStatus = 200, origin = ADMIN_ORIGIN) {
  const csrfResponse = await agent.get('/api/admin/csrf').set('Origin', origin).expect(200)
  assert.equal(typeof csrfResponse.body.csrfToken, 'string')
  return agent
    .post(path)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrfResponse.body.csrfToken)
    .send(body)
    .expect(expectedStatus)
}

async function register(agent, name, email, expectedStatus = 201) {
  return postWithCsrf(agent, '/api/auth/register', {
    name,
    email,
    password: 'a-strong-password-123',
  }, expectedStatus)
}

describe('Stage 3/4B authentication API', () => {
  let app
  let users
  let sessions
  let passwordResetTokens
  let emailMessages

  beforeEach(() => {
    ({ app, users, sessions, passwordResetTokens, emailMessages } = setup())
  })

  it('registers a normalized account and stores an Argon2id password hash', async () => {
    const response = await register(request.agent(app), 'Alphaplay User', '  User@Example.com ')

    assert.equal(response.body.user.email, 'user@example.com')
    assert.equal(response.body.user.profile.displayName, 'Alphaplay User')
    assert.equal('passwordHash' in response.body.user, false)
    assert.equal(users.size, 1)
    const user = [...users.values()][0]
    assert.match(user.passwordHash, /^\$argon2id\$/)
  })

  it('rejects duplicate email registration after normalization', async () => {
    const agent = request.agent(app)
    await register(agent, 'First User', 'user@example.com')
    const response = await register(agent, 'Second User', ' USER@example.com ', 409)

    assert.equal(response.body.error, 'An account with that email already exists.')
    assert.equal(users.size, 1)
  })

  it('rejects invalid registration input', async () => {
    const response = await postWithCsrf(request.agent(app), '/api/auth/register', {
      name: '',
      email: 'not-an-email',
      password: 'short',
    }, 400)
    assert.equal(users.size, 0)
    assert.equal(typeof response.body.error, 'string')
  })

  it('logs in with a new opaque HttpOnly session and rejects an invalid password generically', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay User', 'user@example.com')

    const invalid = await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'wrong-password',
    }, 401)
    assert.equal(invalid.body.error, 'Email or password is incorrect.')
    const unknownUser = await postWithCsrf(agent, '/api/auth/login', {
      email: 'missing@example.com',
      password: 'wrong-password',
    }, 401)
    assert.equal(unknownUser.body.error, invalid.body.error)

    const response = await postWithCsrf(agent, '/api/auth/login', {
      email: ' USER@example.com ',
      password: 'a-strong-password-123',
    }, 200)
    assert.equal(response.body.user.email, 'user@example.com')
    assert.equal('passwordHash' in response.body.user, false)

    const sessionCookie = response.headers['set-cookie'].find(cookie => cookie.startsWith('alphaplay_session='))
    assert.match(sessionCookie, /HttpOnly/i)
    assert.match(sessionCookie, /SameSite=Lax/i)
    const sessionToken = decodeURIComponent(sessionCookie.split(';')[0].split('=').slice(1).join('='))
    const firstSessionHash = hashSessionToken(sessionToken)
    assert.equal(sessions.has(firstSessionHash), true)
    assert.equal([...sessions.values()][0].tokenHash === sessionToken, false)

    const renewedResponse = await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'a-strong-password-123',
    }, 200)
    const renewedCookie = renewedResponse.headers['set-cookie']
      .find(cookie => cookie.startsWith('alphaplay_session='))
    const renewedToken = decodeURIComponent(renewedCookie.split(';')[0].split('=').slice(1).join('='))
    assert.notEqual(renewedToken, sessionToken)
    assert.equal(sessions.has(firstSessionHash), false)
    assert.equal(sessions.size, 1)
  })

  it('returns only the current authenticated user from /me', async () => {
    const firstAgent = request.agent(app)
    const secondAgent = request.agent(app)
    await register(firstAgent, 'First User', 'first@example.com')
    await register(secondAgent, 'Second User', 'second@example.com')
    await postWithCsrf(firstAgent, '/api/auth/login', {
      email: 'first@example.com',
      password: 'a-strong-password-123',
    }, 200)

    const otherUserId = [...users.values()].find(user => user.email === 'second@example.com').id
    const response = await firstAgent.get(`/api/auth/me?userId=${otherUserId}`).expect(200)
    assert.equal(response.body.user.email, 'first@example.com')
    assert.equal(response.body.user.id === otherUserId, false)
    assert.equal('passwordHash' in response.body.user, false)
  })

  it('updates only the authenticated user profile with validated image data', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay User', 'user@example.com')
    await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'a-strong-password-123',
    })

    const csrf = await getCsrfToken(agent)
    const imageBytes = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff]),
      Buffer.alloc(20 * 1024, 1),
    ])
    const avatarUrl = `data:image/jpeg;base64,${imageBytes.toString('base64')}`
    const response = await agent.patch('/api/auth/profile')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', csrf)
      .send({ displayName: 'Updated Member', avatarUrl })
      .expect(200)

    assert.equal(response.body.user.profile.displayName, 'Updated Member')
    assert.equal(response.body.user.profile.avatarUrl, avatarUrl)
    assert.equal(response.body.user.createdAt, '2024-01-01T00:00:00.000Z')
    assert.equal('passwordHash' in response.body.user, false)
    assert.equal('sessions' in response.body.user, false)
    assert.equal([...users.values()][0].profile.displayName, 'Updated Member')
  })

  it('rejects invalid profile data and requires authentication and CSRF protection', async () => {
    const guest = request.agent(app)
    const guestCsrf = await getCsrfToken(guest)
    await guest.patch('/api/auth/profile')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', guestCsrf)
      .send({ displayName: 'Guest' })
      .expect(401)

    const agent = request.agent(app)
    await register(agent, 'Alphaplay User', 'user@example.com')
    await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'a-strong-password-123',
    })

    await agent.patch('/api/auth/profile')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', 'invalid')
      .send({ displayName: 'Updated Member' })
      .expect(403)

    const csrf = await getCsrfToken(agent)
    await agent.patch('/api/auth/profile')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', csrf)
      .send({ displayName: '  ', avatarUrl: 'https://example.com/avatar.png' })
      .expect(400)
    assert.equal([...users.values()][0].profile.displayName, 'Alphaplay User')
  })

  it('changes the authenticated user password only after verifying the current password', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay User', 'user@example.com')
    await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'a-strong-password-123',
    })

    const invalid = await postWithCsrf(agent, '/api/auth/change-password', {
      currentPassword: 'wrong-current-password',
      newPassword: 'a-new-strong-password-456',
      confirmPassword: 'a-new-strong-password-456',
    }, 400)
    assert.equal(invalid.body.error, 'The current password is incorrect.')

    const changed = await postWithCsrf(agent, '/api/auth/change-password', {
      currentPassword: 'a-strong-password-123',
      newPassword: 'a-new-strong-password-456',
      confirmPassword: 'a-new-strong-password-456',
    }, 204)
    assert.equal(changed.text, '')
    const user = [...users.values()][0]
    assert.match(user.passwordHash, /^\$argon2id\$/)
    assert.equal(await argon2.verify(user.passwordHash, 'a-new-strong-password-456'), true)
    assert.equal(await argon2.verify(user.passwordHash, 'a-strong-password-123'), false)
  })

  it('sends generic reset responses and stores only a 30-minute token hash', async () => {
    await register(request.agent(app), 'Alphaplay User', 'user@example.com')
    const agent = request.agent(app)

    const existing = await postWithCsrf(agent, '/api/auth/forgot-password', {
      email: ' USER@example.com ',
    }, 202)
    const unknown = await postWithCsrf(agent, '/api/auth/forgot-password', {
      email: 'missing@example.com',
    }, 202)

    assert.deepEqual(existing.body, unknown.body)
    assert.equal(
      existing.body.message,
      'If an account exists and email delivery is available, a password reset link will be sent.',
    )
    assert.equal(emailMessages.length, 1)
    assert.equal(emailMessages[0].to, 'user@example.com')
    const resetUrl = new URL(emailMessages[0].resetUrl)
    const sentToken = new URLSearchParams(resetUrl.hash.slice(1)).get('token')
    assert.match(sentToken, /^[A-Za-z0-9_-]{43}$/)
    assert.equal(passwordResetTokens.size, 1)
    const [storedToken] = passwordResetTokens.values()
    assert.notEqual(storedToken.tokenHash, sentToken)
    assert.match(storedToken.tokenHash, /^[a-f0-9]{64}$/)
    assert.ok(storedToken.expiresAt > new Date(Date.now() + 29 * 60 * 1000))
    assert.ok(storedToken.expiresAt <= new Date(Date.now() + 30 * 60 * 1000))
  })

  it('does not disclose account existence when email delivery is unconfigured', async () => {
    const { app: unconfiguredApp } = setup({ emailConfigured: false })
    await register(request.agent(unconfiguredApp), 'Alphaplay User', 'user@example.com')
    const agent = request.agent(unconfiguredApp)

    const existing = await postWithCsrf(agent, '/api/auth/forgot-password', {
      email: 'user@example.com',
    }, 503)
    const unknown = await postWithCsrf(agent, '/api/auth/forgot-password', {
      email: 'missing@example.com',
    }, 503)

    assert.deepEqual(existing.body, unknown.body)
    assert.match(existing.body.error, /email delivery is configured/i)
  })

  it('does not claim delivery when Resend rejects a customer recipient', async () => {
    const memory = createMemoryPrisma()
    const failedDeliveryApp = createApp({
      prisma: memory.prisma,
      csrfSecret: CSRF_SECRET,
      clientOrigin: CLIENT_ORIGIN,
      adminOrigin: ADMIN_ORIGIN,
      passwordResetEmailSender: {
        configured: true,
        async send() {
          throw new Error('Resend testing recipient restriction.')
        },
      },
    })
    await register(request.agent(failedDeliveryApp), 'Alphaplay User', 'customer@example.com')

    const response = await postWithCsrf(request.agent(failedDeliveryApp), '/api/auth/forgot-password', {
      email: 'customer@example.com',
    }, 202)

    assert.equal(
      response.body.message,
      'If an account exists and email delivery is available, a password reset link will be sent.',
    )
    assert.equal(memory.passwordResetTokens.size, 0)
  })

  it('resets the password once, requires a strong matching password, and revokes sessions', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay User', 'user@example.com')
    await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'a-strong-password-123',
    })
    await postWithCsrf(agent, '/api/auth/forgot-password', {
      email: 'user@example.com',
    }, 202)
    const token = new URLSearchParams(new URL(emailMessages[0].resetUrl).hash.slice(1)).get('token')
    assert.equal(sessions.size, 1)

    await postWithCsrf(agent, '/api/auth/reset-password', {
      token,
      password: 'short',
      confirmPassword: 'short',
    }, 400)
    await postWithCsrf(agent, '/api/auth/reset-password', {
      token,
      password: 'a-new-strong-password-456',
      confirmPassword: 'a-different-password-789',
    }, 400)
    await postWithCsrf(agent, '/api/auth/reset-password', {
      token,
      password: 'a-new-strong-password-456',
      confirmPassword: 'a-new-strong-password-456',
    }, 204)

    const user = [...users.values()][0]
    assert.match(user.passwordHash, /^\$argon2id\$/)
    assert.equal(await argon2.verify(user.passwordHash, 'a-new-strong-password-456'), true)
    assert.equal(passwordResetTokens.size, 0)
    assert.equal(sessions.size, 0)
    await agent.get('/api/auth/me').expect(401)
    await postWithCsrf(agent, '/api/auth/reset-password', {
      token,
      password: 'a-new-strong-password-789',
      confirmPassword: 'a-new-strong-password-789',
    }, 400)
    await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'a-new-strong-password-456',
    }, 200)
  })

  it('rejects expired password reset tokens', async () => {
    await register(request.agent(app), 'Alphaplay User', 'user@example.com')
    const agent = request.agent(app)
    await postWithCsrf(agent, '/api/auth/forgot-password', {
      email: 'user@example.com',
    }, 202)
    const token = new URLSearchParams(new URL(emailMessages[0].resetUrl).hash.slice(1)).get('token')
    const [storedToken] = passwordResetTokens.values()
    storedToken.expiresAt = new Date(Date.now() - 1)

    const response = await postWithCsrf(agent, '/api/auth/reset-password', {
      token,
      password: 'a-new-strong-password-456',
      confirmPassword: 'a-new-strong-password-456',
    }, 400)
    assert.equal(response.body.error, 'This password reset link is invalid or has expired.')
    assert.equal(passwordResetTokens.size, 1)
  })

  it('rate limits password reset requests', async () => {
    const agent = request.agent(app)
    let response
    for (let attempt = 0; attempt < 6; attempt += 1) {
      response = await postWithCsrf(agent, '/api/auth/forgot-password', {
        email: 'missing@example.com',
      }, attempt < 5 ? 202 : 429)
    }
    assert.equal(response.body.error, 'Too many password reset requests. Try again later.')
  })

  it('revokes the server session and clears cookies on logout', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay User', 'user@example.com')
    await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'a-strong-password-123',
    }, 200)
    assert.equal(sessions.size, 1)

    const response = await postWithCsrf(agent, '/api/auth/logout', undefined, 204)
    assert.equal(sessions.size, 0)
    assert.ok(response.headers['set-cookie'].some(cookie => cookie.startsWith('alphaplay_session=;')))
    await agent.get('/api/auth/me').expect(401)
  })

  it('rejects expired and revoked sessions', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay User', 'user@example.com')
    await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'a-strong-password-123',
    }, 200)

    const session = [...sessions.values()][0]
    session.expiresAt = new Date(Date.now() - 1000)
    await agent.get('/api/auth/me').expect(401)
    assert.equal(sessions.size, 0)

    await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'a-strong-password-123',
    }, 200)
    const liveSession = [...sessions.values()][0]
    sessions.delete(liveSession.tokenHash)
    await agent.get('/api/auth/me').expect(401)
  })

  it('requires same-origin and a valid CSRF token for state-changing auth requests', async () => {
    const agent = request.agent(app)
    const csrfToken = await getCsrfToken(agent)
    await agent.post('/api/auth/register')
      .set('Origin', 'https://untrusted.example')
      .set('X-CSRF-Token', csrfToken)
      .send({ name: 'Alphaplay User', email: 'user@example.com', password: 'a-strong-password-123' })
      .expect(403)

    await agent.post('/api/auth/register')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', 'forged')
      .send({ name: 'Alphaplay User', email: 'user@example.com', password: 'a-strong-password-123' })
      .expect(403)
    assert.equal(users.size, 0)
  })

  it('rate limits repeated login attempts', async () => {
    const agent = request.agent(app)
    let response
    for (let attempt = 0; attempt < 11; attempt += 1) {
      response = await postWithCsrf(agent, '/api/auth/login', {
        email: 'missing@example.com',
        password: 'wrong-password',
      }, attempt < 10 ? 401 : 429)
    }
    assert.equal(response.body.error, 'Too many login attempts. Try again later.')
  })

  it('sets Secure session and CSRF cookies in production mode', async () => {
    const { prisma } = createMemoryPrisma()
    const productionApp = createApp({
      prisma,
      csrfSecret: CSRF_SECRET,
      clientOrigin: 'https://alphaplay.example',
      adminOrigin: 'https://admin.alphaplay.example',
      isProduction: true,
    })
    const agent = request.agent(productionApp)
    const csrfResponse = await agent.get('/api/auth/csrf').expect(200)
    const csrfCookie = csrfResponse.headers['set-cookie'].find(cookie => cookie.startsWith('alphaplay_csrf='))
    assert.ok(csrfCookie && (
      /Secure/i.test(csrfCookie) && !/HttpOnly/i.test(csrfCookie)
    ))
    const csrfCookiePair = csrfCookie.split(';')[0]
    await agent.post('/api/auth/register')
      .set('Origin', 'https://alphaplay.example')
      .set('Cookie', csrfCookiePair)
      .set('X-CSRF-Token', csrfResponse.body.csrfToken)
      .send({ name: 'Alphaplay User', email: 'user@example.com', password: 'a-strong-password-123' })
      .expect(201)
    const loginCsrf = await agent.get('/api/auth/csrf').expect(200)
    const loginCsrfCookie = loginCsrf.headers['set-cookie']
      .find(cookie => cookie.startsWith('alphaplay_csrf='))
      .split(';')[0]
    const response = await agent.post('/api/auth/login')
      .set('Origin', 'https://alphaplay.example')
      .set('Cookie', loginCsrfCookie)
      .set('X-CSRF-Token', loginCsrf.body.csrfToken)
      .send({
      email: 'user@example.com',
      password: 'a-strong-password-123',
      })
      .expect(200)

    const cookies = response.headers['set-cookie']
    assert.ok(cookies.some(cookie => cookie.startsWith('alphaplay_session=') && /Secure/i.test(cookie) && /HttpOnly/i.test(cookie)))
  })

  it('always registers new accounts as USER, ignoring a submitted role', async () => {
    const agent = request.agent(app)
    await postWithCsrf(agent, '/api/auth/register', {
      name: 'Alphaplay User',
      email: 'user@example.com',
      password: 'a-strong-password-123',
      role: 'ADMIN',
    }, 201)

    assert.equal([...users.values()][0].role, 'USER')
  })

  it('denies unauthenticated visitors access to the admin identity endpoint', async () => {
    await request(app).get('/api/admin/me').expect(401)
  })

  it('denies a regular authenticated user access to the admin identity endpoint', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay User', 'user@example.com')
    await postWithCsrf(agent, '/api/auth/login', {
      email: 'user@example.com',
      password: 'a-strong-password-123',
    }, 200)

    await agent.get('/api/admin/me').expect(403)
  })

  it('allows an ADMIN account to access the admin identity endpoint', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay Admin', 'admin@example.com')
    const admin = [...users.values()][0]
    admin.role = 'ADMIN'
    await postAdminWithCsrf(agent, '/api/admin/login', {
      email: 'admin@example.com',
      password: 'a-strong-password-123',
    }, 200)

    assert.equal([...sessions.values()].some(session => session.isAdminSession), true)
    const response = await agent.get('/api/admin/me').expect(200)
    assert.deepEqual(response.body.user, {
      id: admin.id,
      email: admin.email,
      role: 'ADMIN',
    })
  })

  it('immediately revokes admin access when the current database role changes', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay Admin', 'admin@example.com')
    const admin = [...users.values()][0]
    admin.role = 'ADMIN'
    await postAdminWithCsrf(agent, '/api/admin/login', {
      email: 'admin@example.com',
      password: 'a-strong-password-123',
    }, 200)
    await agent.get('/api/admin/me').expect(200)

    admin.role = 'USER'
    await agent.get('/api/admin/me').expect(403)
  })

  it('rejects USER credentials with the same generic admin-login error as invalid credentials', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay User', 'user@example.com')

    const response = await postAdminWithCsrf(agent, '/api/admin/login', {
      email: 'user@example.com',
      password: 'a-strong-password-123',
    }, 401)
    assert.equal(response.body.error, 'Email or password is incorrect.')
    assert.equal([...sessions.values()].some(session => session.isAdminSession), false)
  })

  it('does not accept an ADMIN customer session as an administrator session', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay Admin', 'admin@example.com')
    const admin = [...users.values()][0]
    admin.role = 'ADMIN'
    await postWithCsrf(agent, '/api/auth/login', {
      email: 'admin@example.com',
      password: 'a-strong-password-123',
    }, 200)

    await agent.get('/api/admin/me').expect(403)
    assert.equal([...sessions.values()].some(session => session.isAdminSession), false)
  })

  it('issues a separate short-lived secure admin cookie and logout revokes only the admin session', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay Admin', 'admin@example.com')
    const admin = [...users.values()][0]
    admin.role = 'ADMIN'
    await postWithCsrf(agent, '/api/auth/login', {
      email: 'admin@example.com',
      password: 'a-strong-password-123',
    }, 200)
    const customerSession = [...sessions.values()][0]
    const login = await postAdminWithCsrf(agent, '/api/admin/login', {
      email: 'admin@example.com',
      password: 'a-strong-password-123',
    }, 200)

    const cookie = login.headers['set-cookie'].find(value => value.startsWith('alphaplay_admin_session='))
    assert.match(cookie, /HttpOnly/i)
    assert.match(cookie, /SameSite=Strict/i)
    assert.match(cookie, /Path=\/api\/admin/i)
    assert.match(cookie, /Max-Age=1800/i)
    assert.notEqual(cookie, undefined)
    assert.equal([...sessions.values()].filter(session => session.isAdminSession).length, 1)
    const adminSession = [...sessions.values()].find(session => session.isAdminSession)
    const adminCookiePair = cookie.split(';', 1)[0]
    assert.ok(adminSession.expiresAt - Date.now() <= 30 * 60 * 1000)
    await agent.get('/api/admin/me').expect(200)

    const logout = await postAdminWithCsrf(agent, '/api/admin/logout', undefined, 204)
    assert.equal(sessions.has(adminSession.tokenHash), false)
    assert.equal(sessions.has(customerSession.tokenHash), true)
    assert.ok(logout.headers['set-cookie'].some(value => value.startsWith('alphaplay_admin_session=;')))
    await request(app)
      .get('/api/admin/me')
      .set('Cookie', adminCookiePair)
      .expect(401)
    await agent.get('/api/auth/me').expect(200)
  })

  it('requires CSRF and same-origin for admin login and rate limits admin attempts', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay Admin', 'admin@example.com')
    const admin = [...users.values()][0]
    admin.role = 'ADMIN'
    const csrf = await agent.get('/api/admin/csrf').set('Origin', ADMIN_ORIGIN).expect(200)
    await agent.post('/api/admin/login')
      .set('Origin', 'https://untrusted.example')
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: 'admin@example.com', password: 'a-strong-password-123' })
      .expect(403)
    await agent.post('/api/admin/login')
      .set('Origin', ADMIN_ORIGIN)
      .set('X-CSRF-Token', 'invalid')
      .send({ email: 'admin@example.com', password: 'a-strong-password-123' })
      .expect(403)
    assert.equal([...sessions.values()].some(session => session.isAdminSession), false)

    let response
    for (let attempt = 0; attempt < 6; attempt += 1) {
      response = await postAdminWithCsrf(agent, '/api/admin/login', {
        email: 'admin@example.com',
        password: 'wrong-password',
      }, attempt < 5 ? 401 : 429)
    }
    assert.equal(response.body.error, 'Too many administrator sign-in attempts. Try again later.')
  })

  it('allows only the exact configured customer and admin origins', async () => {
    const customerPreflight = await request(app)
      .options('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .expect(204)
    assert.equal(customerPreflight.headers['access-control-allow-origin'], CLIENT_ORIGIN)
    assert.equal(customerPreflight.headers['access-control-allow-credentials'], 'true')

    const adminPreflight = await request(app)
      .options('/api/admin/login')
      .set('Origin', ADMIN_ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .expect(204)
    assert.equal(adminPreflight.headers['access-control-allow-origin'], ADMIN_ORIGIN)
    assert.equal(adminPreflight.headers['access-control-allow-credentials'], 'true')

    await request(app)
      .get('/api/admin/csrf')
      .set('Origin', 'https://unapproved.example')
      .expect(403)
  })

  it('keeps customer and admin mutations restricted to their respective origins', async () => {
    const agent = request.agent(app)
    await register(agent, 'Alphaplay Admin', 'admin@example.com')
    const admin = [...users.values()][0]
    admin.role = 'ADMIN'
    const adminCsrf = await agent.get('/api/admin/csrf')
      .set('Origin', ADMIN_ORIGIN)
      .expect(200)

    await agent.post('/api/admin/login')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', adminCsrf.body.csrfToken)
      .send({ email: 'admin@example.com', password: 'a-strong-password-123' })
      .expect(403)
    await agent.post('/api/auth/logout')
      .set('Origin', ADMIN_ORIGIN)
      .set('X-CSRF-Token', 'irrelevant')
      .expect(403)
    assert.equal([...sessions.values()].some(session => session.isAdminSession), false)
  })

  it('sets strict Secure admin and CSRF cookies in production mode', async () => {
    const { prisma, users } = createMemoryPrisma()
    const productionApp = createApp({
      prisma,
      csrfSecret: CSRF_SECRET,
      clientOrigin: 'https://alphaplay.example',
      adminOrigin: 'https://admin.alphaplay.example',
      isProduction: true,
    })
    const agent = request.agent(productionApp)
    const customerCsrf = await agent.get('/api/auth/csrf').expect(200)
    const customerCsrfCookie = customerCsrf.headers['set-cookie']
      .find(cookie => cookie.startsWith('alphaplay_csrf='))
      .split(';')[0]
    await agent.post('/api/auth/register')
      .set('Origin', 'https://alphaplay.example')
      .set('Cookie', customerCsrfCookie)
      .set('X-CSRF-Token', customerCsrf.body.csrfToken)
      .send({
        name: 'Alphaplay Admin',
        email: 'admin@example.com',
        password: 'a-strong-password-123',
      })
      .expect(201)
    const admin = [...users.values()][0]
    admin.role = 'ADMIN'

    const csrf = await agent.get('/api/admin/csrf')
      .set('Origin', 'https://admin.alphaplay.example')
      .expect(200)
    const csrfCookie = csrf.headers['set-cookie']
      .find(cookie => cookie.startsWith('alphaplay_admin_csrf='))
    assert.match(csrfCookie, /Secure/i)
    assert.match(csrfCookie, /SameSite=Strict/i)
    assert.match(csrfCookie, /Path=\/api\/admin/i)

    const login = await agent.post('/api/admin/login')
      .set('Origin', 'https://admin.alphaplay.example')
      .set('Cookie', csrfCookie.split(';')[0])
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: 'admin@example.com', password: 'a-strong-password-123' })
      .expect(200)
    const sessionCookie = login.headers['set-cookie']
      .find(cookie => cookie.startsWith('alphaplay_admin_session='))
    assert.match(sessionCookie, /Secure/i)
    assert.match(sessionCookie, /HttpOnly/i)
    assert.match(sessionCookie, /SameSite=Strict/i)
    assert.match(sessionCookie, /Path=\/api\/admin/i)
    assert.match(sessionCookie, /Max-Age=1800/i)
  })

  it('requires an exact confirmation and an existing account for CLI promotion', async () => {
    const { prisma, users } = createMemoryPrisma()
    const agent = request.agent(createApp({
      prisma,
      csrfSecret: CSRF_SECRET,
      clientOrigin: CLIENT_ORIGIN,
    }))
    await register(agent, 'Alphaplay User', 'user@example.com')
    const user = [...users.values()][0]

    assert.deepEqual(
      await provisionAdministrator(prisma, 'user@example.com', 'different@example.com'),
      { status: 'not-confirmed' },
    )
    assert.equal(user.role, 'USER')
    assert.deepEqual(
      await provisionAdministrator(prisma, 'missing@example.com', 'missing@example.com'),
      { status: 'not-found' },
    )
    assert.deepEqual(
      await provisionAdministrator(prisma, ' USER@example.com ', 'user@example.com'),
      { status: 'promoted' },
    )
    assert.equal(user.role, 'ADMIN')
  })
})
