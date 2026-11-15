import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { beforeEach, describe, it } from 'node:test'
import argon2 from 'argon2'
import request from 'supertest'
import { createApp } from './app.js'

const CLIENT_ORIGIN = 'http://localhost:5173'
const ADMIN_ORIGIN = 'http://localhost:5174'
const CSRF_SECRET = 'test-secret-that-is-long-enough-123456'
const PASSWORD = 'a-strong-password-123'

function clone(value) {
  return structuredClone(value)
}

function createMemoryPrisma() {
  const state = {
    users: new Map(),
    usersByEmail: new Map(),
    sessions: new Map(),
    passwordResetTokens: new Map(),
    watchlist: [],
    activity: [],
    movieAuditLogs: [],
    tvAuditLogs: [],
  }

  function publicCopy(user) {
    if (!user) return null
    return {
      ...user,
      profile: user.profile ? { ...user.profile } : null,
      _count: {
        watchlist: state.watchlist.filter(entry => entry.userId === user.id).length,
        activity: state.activity.filter(entry => entry.userId === user.id).length,
      },
    }
  }

  function matchesUser(user, where = {}) {
    if (where.role && user.role !== where.role) return false
    if (where.email?.contains) {
      const needle = where.email.contains.toLowerCase()
      if (!user.email.toLowerCase().includes(needle)) return false
    }
    return true
  }

  const userModel = {
    async findUnique({ where }) {
      const id = where.email ? state.usersByEmail.get(where.email) : where.id
      return publicCopy(state.users.get(id))
    },
    async create({ data }) {
      if (state.usersByEmail.has(data.email)) {
        const error = new Error('Unique constraint')
        error.code = 'P2002'
        throw error
      }
      const id = randomUUID()
      const user = {
        id,
        email: data.email,
        passwordHash: data.passwordHash,
        role: data.role || 'USER',
        createdAt: new Date(),
        updatedAt: new Date(),
        profile: data.profile?.create
          ? {
            id: randomUUID(),
            userId: id,
            displayName: data.profile.create.displayName,
            avatarUrl: null,
          }
          : null,
      }
      state.users.set(id, user)
      state.usersByEmail.set(user.email, id)
      return publicCopy(user)
    },
    async update({ where, data }) {
      const user = state.users.get(where.id)
      if (!user) throw new Error('Record not found')
      Object.assign(user, clone(data), { updatedAt: new Date() })
      return publicCopy(user)
    },
    async delete({ where }) {
      const user = state.users.get(where.id)
      if (!user) throw new Error('Record not found')
      state.users.delete(where.id)
      state.usersByEmail.delete(user.email)
      return publicCopy(user)
    },
    async findMany({ where, orderBy, skip = 0, take } = {}) {
      const sort = orderBy?.[0] || { createdAt: 'desc' }
      const [field, direction] = Object.entries(sort)[0]
      return [...state.users.values()]
        .filter(user => matchesUser(user, where))
        .sort((a, b) => {
          const first = a[field] ?? ''
          const second = b[field] ?? ''
          const comparison = first < second ? -1 : first > second ? 1 : a.id.localeCompare(b.id)
          return direction === 'desc' ? -comparison : comparison
        })
        .slice(skip, take === undefined ? undefined : skip + take)
        .map(publicCopy)
    },
    async count({ where } = {}) {
      return [...state.users.values()].filter(user => matchesUser(user, where)).length
    },
  }

  const sessionModel = {
    async create({ data }) {
      const session = {
        id: randomUUID(),
        isAdminSession: false,
        createdAt: new Date(),
        lastSeenAt: new Date(),
        ...data,
      }
      state.sessions.set(session.tokenHash, session)
      return session
    },
    async findUnique({ where }) {
      const session = state.sessions.get(where.tokenHash)
      if (!session) return null
      return { ...session, user: publicCopy(state.users.get(session.userId)) }
    },
    async findFirst({ where, orderBy }) {
      const [field, direction] = Object.entries(orderBy[0])[0]
      return [...state.sessions.values()]
        .filter(session => session.userId === where.userId)
        .sort((a, b) => {
          const comparison = a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0
          return direction === 'desc' ? -comparison : comparison
        })[0] || null
    },
    async count({ where }) {
      return [...state.sessions.values()].filter(session => {
        if (session.userId !== where.userId) return false
        if (where.expiresAt?.gt && session.expiresAt <= where.expiresAt.gt) return false
        return true
      }).length
    },
    async groupBy({ by, where }) {
      const groups = new Map()
      for (const session of state.sessions.values()) {
        if (!where.userId.in.includes(session.userId)) continue
        const current = groups.get(session.userId)
        if (!current || session.lastSeenAt > current) groups.set(session.userId, session.lastSeenAt)
      }
      return [...groups.entries()].map(([userId, lastSeenAt]) => ({
        userId,
        _max: { lastSeenAt },
      }))
    },
    async deleteMany({ where }) {
      let count = 0
      for (const [tokenHash, session] of state.sessions) {
        if (where.tokenHash && tokenHash !== where.tokenHash) continue
        if (where.userId && session.userId !== where.userId) continue
        if (where.isAdminSession !== undefined && session.isAdminSession !== where.isAdminSession) continue
        state.sessions.delete(tokenHash)
        count += 1
      }
      return { count }
    },
  }

  function activityMatches(entry, where = {}) {
    if (where.userId && entry.userId !== where.userId) return false
    return true
  }

  const activityModel = {
    async findMany({ where, orderBy, take }) {
      const [field, direction] = Object.entries(orderBy[0])[0]
      return state.activity
        .filter(entry => activityMatches(entry, where))
        .sort((a, b) => {
          const comparison = a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0
          return direction === 'desc' ? -comparison : comparison
        })
        .slice(0, take)
    },
    async findFirst({ where, orderBy }) {
      const rows = await activityModel.findMany({ where, orderBy, take: 1 })
      return rows[0] || null
    },
    async groupBy({ where }) {
      const groups = new Map()
      for (const entry of state.activity) {
        if (!where.userId.in.includes(entry.userId)) continue
        const current = groups.get(entry.userId)
        if (!current || entry.openedAt > current) groups.set(entry.userId, entry.openedAt)
      }
      return [...groups.entries()].map(([userId, openedAt]) => ({
        userId,
        _max: { openedAt },
      }))
    },
    async deleteMany({ where }) {
      const before = state.activity.length
      state.activity = state.activity.filter(entry => !activityMatches(entry, where))
      return { count: before - state.activity.length }
    },
  }

  function createAuditModel(store) {
    return {
      async count({ where }) {
        return store.filter(log => log.administratorId === where.administratorId).length
      },
      async groupBy({ where }) {
        const groups = new Map()
        for (const log of store) {
          if (!where.administratorId.in.includes(log.administratorId)) continue
          groups.set(log.administratorId, (groups.get(log.administratorId) || 0) + 1)
        }
        return [...groups.entries()].map(([administratorId, count]) => ({
          administratorId,
          _count: { _all: count },
        }))
      },
    }
  }

  const prisma = {
    user: userModel,
    session: sessionModel,
    recentActivity: activityModel,
    adminAuditLog: createAuditModel(state.movieAuditLogs),
    tVAdminAuditLog: createAuditModel(state.tvAuditLogs),
    profile: {
      async deleteMany({ where }) {
        const user = state.users.get(where.userId)
        if (user?.profile) {
          user.profile = null
          return { count: 1 }
        }
        return { count: 0 }
      },
    },
    watchlistEntry: {
      async deleteMany({ where }) {
        const before = state.watchlist.length
        state.watchlist = state.watchlist.filter(entry => entry.userId !== where.userId)
        return { count: before - state.watchlist.length }
      },
    },
    passwordResetToken: {
      async create({ data }) {
        const record = { id: randomUUID(), createdAt: new Date(), ...data }
        state.passwordResetTokens.set(record.tokenHash, record)
        return record
      },
      async findUnique({ where }) {
        return state.passwordResetTokens.get(where.tokenHash) || null
      },
      async deleteMany({ where }) {
        let count = 0
        for (const [tokenHash, record] of state.passwordResetTokens) {
          if (where.tokenHash && tokenHash !== where.tokenHash) continue
          if (where.userId && record.userId !== where.userId) continue
          if (where.expiresAt?.gt && record.expiresAt <= where.expiresAt.gt) continue
          state.passwordResetTokens.delete(tokenHash)
          count += 1
        }
        return { count }
      },
    },
    async $transaction(operation) {
      if (Array.isArray(operation)) return Promise.all(operation)
      const snapshot = {
        users: clone(state.users),
        usersByEmail: clone(state.usersByEmail),
        sessions: clone(state.sessions),
        passwordResetTokens: clone(state.passwordResetTokens),
        watchlist: clone(state.watchlist),
        activity: clone(state.activity),
        movieAuditLogs: clone(state.movieAuditLogs),
        tvAuditLogs: clone(state.tvAuditLogs),
      }
      try {
        return await operation(prisma)
      } catch (error) {
        Object.assign(state, snapshot)
        throw error
      }
    },
  }

  return { prisma, state }
}

async function seedUser(state, { email, role = 'USER', displayName, createdAt }) {
  const id = randomUUID()
  const user = {
    id,
    email,
    passwordHash: await argon2.hash(PASSWORD, { type: argon2.argon2id }),
    role,
    createdAt: createdAt || new Date(),
    updatedAt: createdAt || new Date(),
    profile: displayName === null
      ? null
      : {
        id: randomUUID(),
        userId: id,
        displayName: displayName || email.split('@')[0],
        avatarUrl: null,
      },
  }
  state.users.set(id, user)
  state.usersByEmail.set(email, id)
  return user
}

function setup({ emailConfigured = true, emailFails = false } = {}) {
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
        if (emailFails) throw new Error('Simulated delivery failure')
        emailMessages.push(message)
      },
    },
  })
  return { app, state: memory.state, emailMessages }
}

async function mutateWithCsrf(agent, method, path, body, expectedStatus = 200) {
  const csrf = await agent.get('/api/admin/csrf').set('Origin', ADMIN_ORIGIN).expect(200)
  let req = agent[method](path)
    .set('Origin', ADMIN_ORIGIN)
    .set('X-CSRF-Token', csrf.body.csrfToken)
  if (body !== undefined) req = req.send(body)
  return req.expect(expectedStatus)
}

async function loginAdmin(agent, email) {
  const csrf = await agent.get('/api/admin/csrf').set('Origin', ADMIN_ORIGIN).expect(200)
  await agent.post('/api/admin/login')
    .set('Origin', ADMIN_ORIGIN)
    .set('X-CSRF-Token', csrf.body.csrfToken)
    .send({ email, password: PASSWORD })
    .expect(200)
}

describe('Admin user management API', () => {
  let app
  let state
  let emailMessages
  let agent
  let admin

  beforeEach(async () => {
    ({ app, state, emailMessages } = setup())
    admin = await seedUser(state, {
      email: 'admin@example.com',
      role: 'ADMIN',
      displayName: 'Site Admin',
      createdAt: new Date('2024-01-01T00:00:00.000Z'),
    })
    agent = request.agent(app)
    await loginAdmin(agent, admin.email)
  })

  it('requires an authenticated administrator for user reads', async () => {
    await request(app).get('/api/admin/users').expect(401)

    const member = await seedUser(state, { email: 'member@example.com' })
    const userAgent = request.agent(app)
    const csrf = await userAgent.get('/api/auth/csrf').set('Origin', CLIENT_ORIGIN).expect(200)
    await userAgent.post('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: member.email, password: PASSWORD })
      .expect(200)
    await userAgent.get('/api/admin/users').expect(403)
  })

  it('requires CSRF and the configured admin origin for mutations', async () => {
    const member = await seedUser(state, { email: 'member@example.com' })
    await agent.patch(`/api/admin/users/${member.id}/role`)
      .set('Origin', ADMIN_ORIGIN)
      .send({ role: 'ADMIN' })
      .expect(403)
    const csrf = await agent.get('/api/admin/csrf').set('Origin', ADMIN_ORIGIN).expect(200)
    await agent.patch(`/api/admin/users/${member.id}/role`)
      .set('Origin', 'https://untrusted.example')
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ role: 'ADMIN' })
      .expect(403)
    assert.equal(state.users.get(member.id).role, 'USER')
  })

  it('lists users with counts, last activity, pagination, search, role filter, and sorting', async () => {
    const alpha = await seedUser(state, {
      email: 'alpha@example.com',
      displayName: 'Alpha',
      createdAt: new Date('2024-02-01T00:00:00.000Z'),
    })
    const beta = await seedUser(state, {
      email: 'beta@example.com',
      displayName: null,
      createdAt: new Date('2024-03-01T00:00:00.000Z'),
    })
    state.watchlist.push(
      { id: randomUUID(), userId: alpha.id, mediaType: 'MOVIE', tmdbId: 1, title: 'One', posterPath: null, addedAt: new Date() },
      { id: randomUUID(), userId: alpha.id, mediaType: 'TV', tmdbId: 2, title: 'Two', posterPath: null, addedAt: new Date() },
    )
    state.activity.push({
      id: randomUUID(),
      userId: alpha.id,
      mediaType: 'MOVIE',
      tmdbId: 1,
      title: 'One',
      posterPath: null,
      openedAt: new Date('2024-04-01T12:00:00.000Z'),
    })

    const page = await agent.get('/api/admin/users?page=1&pageSize=2&sortBy=createdAt&sortOrder=asc').expect(200)
    assert.equal(page.body.pagination.total, 3)
    assert.equal(page.body.pagination.totalPages, 2)
    assert.equal(page.body.items.length, 2)
    assert.equal(page.body.items[0].email, 'admin@example.com')

    const all = await agent.get('/api/admin/users?sortBy=email&sortOrder=asc').expect(200)
    assert.deepEqual(all.body.items.map(item => item.email), [
      'admin@example.com',
      'alpha@example.com',
      'beta@example.com',
    ])
    const alphaItem = all.body.items.find(item => item.id === alpha.id)
    assert.equal(alphaItem.profile.displayName, 'Alpha')
    assert.equal(alphaItem.profileCount, 1)
    assert.equal(alphaItem.watchlistCount, 2)
    assert.equal(alphaItem.activityCount, 1)
    assert.equal(alphaItem.lastActiveAt, '2024-04-01T12:00:00.000Z')
    const betaItem = all.body.items.find(item => item.id === beta.id)
    assert.equal(betaItem.profile, null)
    assert.equal(betaItem.profileCount, 0)
    assert.equal(betaItem.lastActiveAt, null)

    const searched = await agent.get('/api/admin/users?search=ALPHA').expect(200)
    assert.equal(searched.body.pagination.total, 1)
    assert.equal(searched.body.items[0].id, alpha.id)

    const adminsOnly = await agent.get('/api/admin/users?role=ADMIN').expect(200)
    assert.equal(adminsOnly.body.pagination.total, 1)
    assert.equal(adminsOnly.body.items[0].role, 'ADMIN')

    const serialized = JSON.stringify(all.body)
    assert.equal(serialized.includes('passwordHash'), false)
    assert.equal(serialized.includes(alpha.passwordHash), false)
  })

  it('rejects unsupported list parameters', async () => {
    await agent.get('/api/admin/users?passwordHash=x').expect(400)
    await agent.get('/api/admin/users?role=SUPERUSER').expect(400)
    await agent.get('/api/admin/users?sortBy=passwordHash').expect(400)
    await agent.get('/api/admin/users?pageSize=1000').expect(400)
  })

  it('returns user detail with profile, counts, recent activity, and sessions', async () => {
    const member = await seedUser(state, { email: 'member@example.com', displayName: 'Member One' })
    state.watchlist.push({
      id: randomUUID(), userId: member.id, mediaType: 'MOVIE', tmdbId: 7, title: 'Seven', posterPath: null, addedAt: new Date(),
    })
    state.activity.push({
      id: randomUUID(),
      userId: member.id,
      mediaType: 'TV',
      tmdbId: 9,
      title: 'Nine',
      posterPath: '/nine.jpg',
      openedAt: new Date('2027-05-01T09:30:00.000Z'),
    })
    state.movieAuditLogs.push({
      id: randomUUID(),
      administratorId: member.id,
      administratorIdSnapshot: member.id,
      administratorEmailSnapshot: member.email,
      entryId: randomUUID(),
      action: 'MOVIE_IMPORTED',
      createdAt: new Date(),
    })

    const memberAgent = request.agent(app)
    const csrf = await memberAgent.get('/api/auth/csrf').set('Origin', CLIENT_ORIGIN).expect(200)
    await memberAgent.post('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: member.email, password: PASSWORD })
      .expect(200)

    const response = await agent.get(`/api/admin/users/${member.id}`).expect(200)
    assert.equal(response.body.item.email, 'member@example.com')
    assert.equal(response.body.item.profile.displayName, 'Member One')
    assert.equal(response.body.item.watchlistCount, 1)
    assert.equal(response.body.item.activityCount, 1)
    assert.equal(response.body.item.activeSessionCount, 1)
    assert.equal(response.body.item.lastActiveAt, '2027-05-01T09:30:00.000Z')
    assert.equal(response.body.item.recentActivity.length, 1)
    assert.equal(response.body.item.recentActivity[0].title, 'Nine')
    assert.equal(response.body.item.catalogAuditActivity.movies, 1)
    assert.equal(response.body.item.catalogAuditActivity.tvSeries, 0)
    assert.equal(JSON.stringify(response.body).includes('passwordHash'), false)

    await agent.get('/api/admin/users/!invalid').expect(400)
    await agent.get(`/api/admin/users/${randomUUID()}`).expect(404)
  })

  it('promotes and demotes roles with guards', async () => {
    const member = await seedUser(state, { email: 'member@example.com' })
    const secondAdmin = await seedUser(state, { email: 'second@example.com', role: 'ADMIN' })

    const promoted = await mutateWithCsrf(agent, 'patch', `/api/admin/users/${member.id}/role`, { role: 'ADMIN' })
    assert.equal(promoted.body.item.role, 'ADMIN')
    assert.equal(state.users.get(member.id).role, 'ADMIN')

    const demoted = await mutateWithCsrf(agent, 'patch', `/api/admin/users/${secondAdmin.id}/role`, { role: 'USER' })
    assert.equal(demoted.body.item.role, 'USER')
    assert.equal(state.users.get(secondAdmin.id).role, 'USER')

    await mutateWithCsrf(agent, 'patch', `/api/admin/users/${admin.id}/role`, { role: 'USER' }, 409)
    await mutateWithCsrf(agent, 'patch', `/api/admin/users/${member.id}/role`, { role: 'SUPERUSER' }, 400)
    await mutateWithCsrf(agent, 'patch', `/api/admin/users/${member.id}/role`, { role: 'USER', email: 'x@example.com' }, 400)
    await mutateWithCsrf(agent, 'patch', `/api/admin/users/${randomUUID()}/role`, { role: 'ADMIN' }, 404)
    assert.equal(state.users.get(admin.id).role, 'ADMIN')
  })

  it('a demoted administrator loses admin access immediately', async () => {
    const secondAdmin = await seedUser(state, { email: 'second@example.com', role: 'ADMIN' })
    const secondAgent = request.agent(app)
    await loginAdmin(secondAgent, secondAdmin.email)
    await secondAgent.get('/api/admin/users').expect(200)

    await mutateWithCsrf(agent, 'patch', `/api/admin/users/${secondAdmin.id}/role`, { role: 'USER' })
    await secondAgent.get('/api/admin/users').expect(403)
  })

  it('revokes every session for a user but refuses self-revocation', async () => {
    const member = await seedUser(state, { email: 'member@example.com' })
    const memberAgent = request.agent(app)
    const csrf = await memberAgent.get('/api/auth/csrf').set('Origin', CLIENT_ORIGIN).expect(200)
    await memberAgent.post('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: member.email, password: PASSWORD })
      .expect(200)
    await memberAgent.get('/api/auth/me').expect(200)

    const response = await mutateWithCsrf(agent, 'post', `/api/admin/users/${member.id}/revoke-sessions`)
    assert.equal(response.body.revokedSessions, 1)
    await memberAgent.get('/api/auth/me').expect(401)

    await mutateWithCsrf(agent, 'post', `/api/admin/users/${admin.id}/revoke-sessions`, undefined, 409)
    await mutateWithCsrf(agent, 'post', `/api/admin/users/${randomUUID()}/revoke-sessions`, undefined, 404)
    await mutateWithCsrf(agent, 'post', `/api/admin/users/${member.id}/revoke-sessions`, { force: true }, 400)
  })

  it('triggers the shared password reset flow without leaking the token', async () => {
    const member = await seedUser(state, { email: 'member@example.com' })
    const response = await mutateWithCsrf(agent, 'post', `/api/admin/users/${member.id}/password-reset`)
    assert.equal(response.body.message, 'Password reset email sent.')
    assert.equal(emailMessages.length, 1)
    assert.equal(emailMessages[0].to, 'member@example.com')

    const resetUrl = new URL(emailMessages[0].resetUrl)
    assert.equal(resetUrl.origin, CLIENT_ORIGIN)
    assert.equal(resetUrl.pathname, '/reset-password')
    const rawToken = new URLSearchParams(resetUrl.hash.slice(1)).get('token')
    assert.ok(rawToken)
    assert.equal(JSON.stringify(response.body).includes(rawToken), false)
    assert.equal(state.passwordResetTokens.size, 1)
    assert.equal(state.passwordResetTokens.has(rawToken), false)

    await mutateWithCsrf(agent, 'post', `/api/admin/users/${randomUUID()}/password-reset`, undefined, 404)
  })

  it('reports unavailable email delivery and cleans up failed sends', async () => {
    const unconfigured = setup({ emailConfigured: false })
    const unconfiguredAdmin = await seedUser(unconfigured.state, { email: 'admin@example.com', role: 'ADMIN' })
    const member = await seedUser(unconfigured.state, { email: 'member@example.com' })
    const unconfiguredAgent = request.agent(unconfigured.app)
    await loginAdmin(unconfiguredAgent, unconfiguredAdmin.email)
    await mutateWithCsrf(unconfiguredAgent, 'post', `/api/admin/users/${member.id}/password-reset`, undefined, 503)
    assert.equal(unconfigured.state.passwordResetTokens.size, 0)

    const failing = setup({ emailFails: true })
    const failingAdmin = await seedUser(failing.state, { email: 'admin@example.com', role: 'ADMIN' })
    const failingMember = await seedUser(failing.state, { email: 'member@example.com' })
    const failingAgent = request.agent(failing.app)
    await loginAdmin(failingAgent, failingAdmin.email)
    await mutateWithCsrf(failingAgent, 'post', `/api/admin/users/${failingMember.id}/password-reset`, undefined, 502)
    assert.equal(failing.state.passwordResetTokens.size, 0)
  })

  it('deletes a user with all of their owned data and enforces guards', async () => {
    const member = await seedUser(state, { email: 'member@example.com' })
    const secondAdmin = await seedUser(state, { email: 'second@example.com', role: 'ADMIN' })
    state.watchlist.push({
      id: randomUUID(), userId: member.id, mediaType: 'MOVIE', tmdbId: 3, title: 'Three', posterPath: null, addedAt: new Date(),
    })
    state.activity.push({
      id: randomUUID(), userId: member.id, mediaType: 'MOVIE', tmdbId: 3, title: 'Three', posterPath: null, openedAt: new Date(),
    })
    state.passwordResetTokens.set('stored-hash', {
      id: randomUUID(), tokenHash: 'stored-hash', userId: member.id, expiresAt: new Date(Date.now() + 60000),
    })
    const memberAgent = request.agent(app)
    const csrf = await memberAgent.get('/api/auth/csrf').set('Origin', CLIENT_ORIGIN).expect(200)
    await memberAgent.post('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: member.email, password: PASSWORD })
      .expect(200)

    await mutateWithCsrf(agent, 'delete', `/api/admin/users/${admin.id}`, undefined, 409)
    await mutateWithCsrf(agent, 'delete', `/api/admin/users/${randomUUID()}`, undefined, 404)
    await mutateWithCsrf(agent, 'delete', `/api/admin/users/${member.id}`, { confirm: true }, 400)

    const response = await mutateWithCsrf(agent, 'delete', `/api/admin/users/${member.id}`)
    assert.equal(response.body.item.email, 'member@example.com')
    assert.equal(state.users.has(member.id), false)
    assert.equal(state.watchlist.some(entry => entry.userId === member.id), false)
    assert.equal(state.activity.some(entry => entry.userId === member.id), false)
    assert.equal(state.passwordResetTokens.size, 0)
    assert.equal([...state.sessions.values()].some(session => session.userId === member.id), false)
    await memberAgent.get('/api/auth/me').expect(401)

    const removedAdmin = await mutateWithCsrf(agent, 'delete', `/api/admin/users/${secondAdmin.id}`)
    assert.equal(removedAdmin.body.item.role, 'ADMIN')
    assert.equal(state.users.has(secondAdmin.id), false)
  })
})
