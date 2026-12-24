import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { beforeEach, describe, it } from 'node:test'
import request from 'supertest'
import { createApp } from './app.js'

const CLIENT_ORIGIN = 'http://localhost:5173'
const ADMIN_ORIGIN = 'http://localhost:5174'
const CSRF_SECRET = 'test-secret-that-is-long-enough-123456'
const TMDB_API_KEY = 'test-only-tmdb-key'

function clone(value) {
  return structuredClone(value)
}

function createMemoryPrisma() {
  const users = new Map()
  const usersByEmail = new Map()
  const sessions = new Map()
  let tvSeries = new Map()
  let tvAuditLogs = []
  let failNextAuditCreate = false
  let auditSequence = 0

  const userModel = {
    async findUnique({ where }) {
      const id = where.email ? usersByEmail.get(where.email) : where.id
      return users.get(id) || null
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
  }

  const sessionModel = {
    async create({ data }) {
      const session = { id: randomUUID(), isAdminSession: false, ...data }
      sessions.set(session.tokenHash, session)
      return session
    },
    async findUnique({ where }) {
      const session = sessions.get(where.tokenHash)
      if (!session) return null
      return { ...session, user: users.get(session.userId) }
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
  }

  function matches(entry, where = {}) {
    if (where.status && entry.status !== where.status) return false
    if (where.isFeatured !== undefined && entry.isFeatured !== where.isFeatured) return false
    if (where.genreIds?.has && !entry.genreIds.includes(where.genreIds.has)) return false
    if (where.tmdbId && entry.tmdbId !== where.tmdbId) return false
    if (where.OR && !where.OR.some(condition => (
      condition.tmdbId
        ? entry.tmdbId === condition.tmdbId
        : entry.name.toLowerCase().includes(condition.name.contains.toLowerCase())
    ))) return false
    return true
  }

  const tvCatalogModel = {
    async findUnique({ where }) {
      return [...tvSeries.values()].find(entry => (
        where.id ? entry.id === where.id : entry.tmdbId === where.tmdbId
      )) || null
    },
    async create({ data }) {
      if ([...tvSeries.values()].some(entry => entry.tmdbId === data.tmdbId)) {
        const error = new Error('Unique constraint')
        error.code = 'P2002'
        throw error
      }
      const entry = {
        id: randomUUID(),
        displayOrder: null,
        createdAt: new Date(),
        ...clone(data),
        updatedAt: new Date(),
      }
      tvSeries.set(entry.id, entry)
      return entry
    },
    async update({ where, data }) {
      const entry = tvSeries.get(where.id)
      if (!entry) throw new Error('Record not found')
      Object.assign(entry, clone(data), { updatedAt: new Date() })
      return entry
    },
    async findMany({ where, orderBy, skip, take }) {
      const sort = orderBy[0]
      const [field, direction] = Object.entries(sort)[0]
      return [...tvSeries.values()]
        .filter(entry => matches(entry, where))
        .sort((a, b) => {
          const first = a[field] ?? ''
          const second = b[field] ?? ''
          const comparison = first < second ? -1 : first > second ? 1 : a.id.localeCompare(b.id)
          return direction === 'desc' ? -comparison : comparison
        })
        .slice(skip, skip + take)
    },
    async count({ where }) {
      return [...tvSeries.values()].filter(entry => matches(entry, where)).length
    },
  }

  const tvAuditModel = {
    async create({ data }) {
      if (failNextAuditCreate) {
        failNextAuditCreate = false
        throw new Error('Simulated TV audit failure')
      }
      const log = { id: randomUUID(), createdAt: new Date(Date.now() + auditSequence++), ...clone(data) }
      tvAuditLogs.push(log)
      return log
    },
    async findMany({ where, orderBy, take }) {
      const direction = orderBy[0].createdAt
      return tvAuditLogs
        .filter(log => log.entryId === where.entryId)
        .sort((a, b) => direction === 'desc' ? b.createdAt - a.createdAt : a.createdAt - b.createdAt)
        .slice(0, take)
    },
  }

  const prisma = {
    user: userModel,
    session: sessionModel,
    tVCatalogEntry: tvCatalogModel,
    tVAdminAuditLog: tvAuditModel,
    movieCatalogEntry: {
      async findUnique({ where }) {
        return where.tmdbId === 42 ? { id: 'existing-movie-42', tmdbId: 42 } : null
      },
    },
    async $transaction(operation) {
      if (Array.isArray(operation)) return Promise.all(operation)
      const oldTVSeries = clone(tvSeries)
      const oldAuditLogs = clone(tvAuditLogs)
      try {
        return await operation({
          tVCatalogEntry: tvCatalogModel,
          tVAdminAuditLog: tvAuditModel,
        })
      } catch (error) {
        tvSeries = oldTVSeries
        tvAuditLogs = oldAuditLogs
        throw error
      }
    },
  }

  return {
    prisma,
    users,
    get tvSeries() { return tvSeries },
    get tvAuditLogs() { return tvAuditLogs },
    failAudit() { failNextAuditCreate = true },
  }
}

const tmdbTV = (id, name = `Series ${id}`) => ({
  id,
  name,
  overview: 'A sample series description.',
  poster_path: '/poster.jpg',
  backdrop_path: '/backdrop.jpg',
  first_air_date: '2021-06-07',
  genres: [{ id: 10759, name: 'Action & Adventure' }, { id: 18, name: 'Drama' }],
})

function mockFetch(payload = tmdbTV(42), status = 200) {
  return async () => new Response(JSON.stringify(payload), { status })
}

function setup(fetchImpl = mockFetch()) {
  const state = createMemoryPrisma()
  const app = createApp({
    prisma: state.prisma,
    csrfSecret: CSRF_SECRET,
    clientOrigin: CLIENT_ORIGIN,
    adminOrigin: ADMIN_ORIGIN,
    tmdbApiKey: TMDB_API_KEY,
    fetchImpl,
  })
  return {
    app,
    prisma: state.prisma,
    users: state.users,
    get tvSeries() { return state.tvSeries },
    get tvAuditLogs() { return state.tvAuditLogs },
    failAudit() { state.failAudit() },
  }
}

async function postAdminWithCsrf(agent, path, body, expectedStatus = 200) {
  const csrf = await agent.get('/api/admin/csrf').set('Origin', ADMIN_ORIGIN).expect(200)
  let req = agent.post(path)
    .set('Origin', ADMIN_ORIGIN)
    .set('X-CSRF-Token', csrf.body.csrfToken)
  if (body !== undefined) req = req.send(body)
  return req.expect(expectedStatus)
}

async function mutateWithCsrf(agent, method, path, body, expectedStatus = 200) {
  const csrf = await agent.get('/api/admin/csrf').set('Origin', ADMIN_ORIGIN).expect(200)
  let req = agent[method](path)
    .set('Origin', ADMIN_ORIGIN)
    .set('X-CSRF-Token', csrf.body.csrfToken)
  if (body !== undefined) req = req.send(body)
  return req.expect(expectedStatus)
}

async function registerUser(agent, memory, email, role = 'USER') {
  const csrf = await agent.get('/api/auth/csrf').set('Origin', CLIENT_ORIGIN).expect(200)
  await agent.post('/api/auth/register')
    .set('Origin', CLIENT_ORIGIN)
    .set('X-CSRF-Token', csrf.body.csrfToken)
    .send({ name: 'Alphaplay Test User', email, password: 'a-strong-password-123' })
    .expect(201)
  const user = [...memory.users.values()].find(item => item.email === email)
  user.role = role
  return user
}

async function createAdmin(agent, memory, email = 'tv-admin@example.com') {
  const user = await registerUser(agent, memory, email, 'ADMIN')
  await postAdminWithCsrf(agent, '/api/admin/login', {
    email,
    password: 'a-strong-password-123',
  })
  return user
}

describe('Stage 7B TV series management API', () => {
  let memory
  let app
  let agent
  let admin

  beforeEach(async () => {
    memory = setup()
    app = memory.app
    agent = request.agent(app)
    admin = await createAdmin(agent, memory)
  })

  it('rejects anonymous access and accepts a separate administrator session', async () => {
    await request(app).get('/api/admin/tv-series').expect(401)
    const response = await agent.get('/api/admin/tv-series').expect(200)
    assert.deepEqual(response.body.items, [])
    assert.equal(response.body.pagination.total, 0)
  })

  it('rejects a normal authenticated user', async () => {
    const userAgent = request.agent(app)
    await registerUser(userAgent, memory, 'tv-user@example.com')
    const csrf = await userAgent.get('/api/auth/csrf').set('Origin', CLIENT_ORIGIN).expect(200)
    await userAgent.post('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: 'tv-user@example.com', password: 'a-strong-password-123' })
      .expect(200)
    await userAgent.get('/api/admin/tv-series').expect(403)
  })

  it('rechecks the administrator role on each request', async () => {
    admin.role = 'USER'
    await agent.get('/api/admin/tv-series').expect(403)
  })

  it('requires admin origin and CSRF protection on mutations', async () => {
    await agent.post('/api/admin/tv-series/import')
      .set('Origin', ADMIN_ORIGIN)
      .send({ tmdbId: 42 })
      .expect(403)
    const csrf = await agent.get('/api/admin/csrf').set('Origin', ADMIN_ORIGIN).expect(200)
    await agent.post('/api/admin/tv-series/import')
      .set('Origin', ADMIN_ORIGIN)
      .set('X-CSRF-Token', 'invalid')
      .send({ tmdbId: 42 })
      .expect(403)
    await agent.post('/api/admin/tv-series/import')
      .set('Origin', 'https://untrusted.example')
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ tmdbId: 42 })
      .expect(403)
    await agent.patch('/api/admin/tv-series/example')
      .set('Origin', ADMIN_ORIGIN)
      .send({ displayOrder: 1 })
      .expect(403)
    await agent.delete('/api/admin/tv-series/example')
      .set('Origin', ADMIN_ORIGIN)
      .send()
      .expect(403)
  })

  it('validates import IDs and rejects unknown import fields', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 0 }, 400)
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: '42' }, 400)
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42, role: 'ADMIN' }, 400)
    assert.equal(memory.tvSeries.size, 0)
  })

  it('imports validated TMDB TV metadata as DRAFT and audits the authenticated actor', async () => {
    let fetchedUrl
    memory = setup(async url => {
      fetchedUrl = new URL(url)
      return new Response(JSON.stringify(tmdbTV(42, 'The Example Series')))
    })
    app = memory.app
    agent = request.agent(app)
    admin = await createAdmin(agent, memory)

    const response = await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 201)
    assert.equal(response.body.entry.status, 'DRAFT')
    assert.equal(response.body.entry.name, 'The Example Series')
    assert.equal(response.body.entry.createdById, admin.id)
    assert.deepEqual(response.body.entry.genreIds, [10759, 18])
    assert.equal(response.body.entry.firstAirDate.toString(), '2021-06-07T00:00:00.000Z')
    assert.equal(fetchedUrl.origin, 'https://api.themoviedb.org')
    assert.equal(fetchedUrl.pathname, '/3/tv/42')
    assert.equal(fetchedUrl.searchParams.get('api_key'), TMDB_API_KEY)
    assert.equal(JSON.stringify(response.body).includes(TMDB_API_KEY), false)
    assert.equal(memory.tvAuditLogs.length, 1)
    assert.equal(memory.tvAuditLogs[0].action, 'TV_SERIES_IMPORTED')
    assert.equal(memory.tvAuditLogs[0].administratorId, admin.id)
    assert.equal(memory.tvAuditLogs[0].administratorEmailSnapshot, admin.email)
    assert.equal(memory.tvAuditLogs[0].beforeSettings, null)
  })

  it('sanitizes TMDB timeouts, upstream failures, and malformed metadata', async () => {
    memory = setup(async (_url, { signal }) => {
      assert.ok(signal instanceof AbortSignal)
      throw new DOMException(`timeout ${TMDB_API_KEY}`, 'TimeoutError')
    })
    app = memory.app
    agent = request.agent(app)
    await createAdmin(agent, memory)
    const timeout = await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 502)
    assert.equal(timeout.body.error, 'Unable to retrieve TV metadata from TMDB.')
    assert.equal(JSON.stringify(timeout.body).includes(TMDB_API_KEY), false)

    memory = setup(async () => new Response('unavailable', { status: 503 }))
    app = memory.app
    agent = request.agent(app)
    await createAdmin(agent, memory, 'second-tv-admin@example.com')
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 502)

    memory = setup(async () => new Response(JSON.stringify({ ...tmdbTV(42), name: '' })))
    app = memory.app
    agent = request.agent(app)
    await createAdmin(agent, memory, 'third-tv-admin@example.com')
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 502)
    assert.equal(memory.tvSeries.size, 0)
  })

  it('returns a not-found response when TMDB has no matching series', async () => {
    memory = setup(async () => new Response('{}', { status: 404 }))
    app = memory.app
    agent = request.agent(app)
    await createAdmin(agent, memory)
    const response = await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 404)
    assert.equal(response.body.error, 'TMDB TV series was not found.')
  })

  it('rejects duplicate active imports', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 201)
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 409)
    assert.equal(memory.tvSeries.size, 1)
    assert.equal(memory.tvAuditLogs.length, 1)
  })

  it('restores an archived ID as the same DRAFT entry', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 201)
    const original = [...memory.tvSeries.values()][0]
    original.status = 'ARCHIVED'
    original.isFeatured = false

    const response = await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 200)
    assert.equal(response.body.restored, true)
    assert.equal(response.body.entry.id, original.id)
    assert.equal(response.body.entry.status, 'DRAFT')
    assert.equal(response.body.entry.isFeatured, false)
    assert.equal(memory.tvSeries.size, 1)
    assert.equal(memory.tvAuditLogs.length, 2)
    assert.equal(memory.tvAuditLogs[1].beforeSettings.status, 'ARCHIVED')
  })

  it('allows the same numeric TMDB ID in the movie and TV catalogue namespaces', async () => {
    const sameIdMovie = await memory.prisma.movieCatalogEntry.findUnique({ where: { tmdbId: 42 } })
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 201)
    assert.equal(sameIdMovie.tmdbId, [...memory.tvSeries.values()][0].tmdbId)
    assert.equal(memory.tvSeries.size, 1)
  })

  it('supports bounded pagination, search, filters, and allowlisted sorting', async () => {
    memory = setup()
    app = memory.app
    agent = request.agent(app)
    await createAdmin(agent, memory)
    for (const [id, name] of [[51, 'Beta Series'], [52, 'Alpha Series'], [53, 'Gamma Series']]) {
      memory.tvSeries.set(`entry-${id}`, {
        id: `entry-${id}`,
        tmdbId: id,
        name,
        status: id === 51 ? 'PUBLISHED' : 'DRAFT',
        isFeatured: id === 51,
        displayOrder: null,
        genreIds: id === 51 ? [10759] : [18],
        createdAt: new Date(`2024-01-0${id - 50}T00:00:00Z`),
        updatedAt: new Date(`2024-02-0${id - 50}T00:00:00Z`),
      })
    }

    const page = await agent.get('/api/admin/tv-series?page=1&pageSize=2&sortBy=name&sortOrder=asc').expect(200)
    assert.equal(page.body.pagination.total, 3)
    assert.equal(page.body.pagination.totalPages, 2)
    assert.deepEqual(page.body.items.map(item => item.name), ['Alpha Series', 'Beta Series'])
    const byName = await agent.get('/api/admin/tv-series?search=Gamma').expect(200)
    assert.equal(byName.body.items[0].tmdbId, 53)
    const byTmdb = await agent.get('/api/admin/tv-series?search=52').expect(200)
    assert.equal(byTmdb.body.items[0].name, 'Alpha Series')
    const filters = await agent.get('/api/admin/tv-series?status=PUBLISHED&genre=10759&featured=true').expect(200)
    assert.deepEqual(filters.body.items.map(item => item.tmdbId), [51])
    await agent.get('/api/admin/tv-series?pageSize=1000').expect(400)
    await agent.get('/api/admin/tv-series?sortBy=passwordHash').expect(400)
    await agent.get('/api/admin/tv-series?passwordHash=x').expect(400)
  })

  it('returns series details and relevant audit history only', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 201)
    const entry = [...memory.tvSeries.values()][0]
    await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, { displayOrder: 3 })
    const response = await agent.get(`/api/admin/tv-series/${entry.id}`).expect(200)
    assert.equal(response.body.item.id, entry.id)
    assert.equal(response.body.auditLogs.length, 2)
    assert.equal(response.body.auditLogs[0].action, 'TV_SETTINGS_UPDATED')
    assert.equal(response.body.auditLogs[1].action, 'TV_SERIES_IMPORTED')
    await agent.get('/api/admin/tv-series/missing').expect(404)
  })

  it('enforces publication transitions and featuring only while published', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 201)
    const entry = [...memory.tvSeries.values()][0]
    await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, { isFeatured: true }, 400)

    const published = await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, {
      status: 'PUBLISHED',
      isFeatured: true,
    })
    assert.equal(published.body.item.status, 'PUBLISHED')
    assert.equal(published.body.item.isFeatured, true)
    assert.equal(memory.tvAuditLogs.at(-1).action, 'TV_SERIES_PUBLISHED')

    const hidden = await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, { status: 'HIDDEN' })
    assert.equal(hidden.body.item.isFeatured, false)
    assert.equal(memory.tvAuditLogs.at(-1).action, 'TV_SERIES_HIDDEN')
    await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, { status: 'DRAFT' }, 409)

    const republished = await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, {
      status: 'PUBLISHED',
      isFeatured: true,
    })
    assert.equal(republished.body.item.isFeatured, true)
    const unfeatured = await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, {
      isFeatured: false,
    })
    assert.equal(unfeatured.body.item.isFeatured, false)
    assert.equal(memory.tvAuditLogs.at(-1).action, 'TV_SERIES_UNFEATURED')
  })

  it('validates display priority and rejects unknown or metadata mutation fields', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 201)
    const entry = [...memory.tvSeries.values()][0]
    await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, { name: 'Forged name' }, 400)
    await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, { role: 'ADMIN' }, 400)
    await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, { displayOrder: -1 }, 400)
    await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, { displayOrder: 1.5 }, 400)
    const updated = await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, { displayOrder: 0 })
    assert.equal(updated.body.item.displayOrder, 0)
    assert.equal(memory.tvAuditLogs.at(-1).afterSettings.displayOrder, 0)
  })

  it('archives rather than deletes, clears featuring, and preserves audit history', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 201)
    const entry = [...memory.tvSeries.values()][0]
    await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, {
      status: 'PUBLISHED',
      isFeatured: true,
    })
    const response = await mutateWithCsrf(agent, 'delete', `/api/admin/tv-series/${entry.id}`)
    assert.equal(response.body.item.status, 'ARCHIVED')
    assert.equal(response.body.item.isFeatured, false)
    assert.equal(memory.tvSeries.size, 1)
    assert.equal(memory.tvAuditLogs.at(-1).action, 'TV_SERIES_ARCHIVED')
    assert.equal(memory.tvAuditLogs.at(-1).beforeSettings.isFeatured, true)
    assert.equal(memory.tvAuditLogs.at(-1).afterSettings.status, 'ARCHIVED')
    await mutateWithCsrf(agent, 'delete', `/api/admin/tv-series/${entry.id}`, undefined, 409)
  })

  it('rolls back catalogue changes when the audit insert fails', async () => {
    memory.failAudit()
    const response = await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 500)
    assert.equal(response.body.error, 'An unexpected server error occurred.')
    assert.equal(memory.tvSeries.size, 0)
    assert.equal(memory.tvAuditLogs.length, 0)
  })

  it('rolls back settings updates when their audit insert fails', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 201)
    const entry = [...memory.tvSeries.values()][0]
    memory.failAudit()
    const response = await mutateWithCsrf(
      agent,
      'patch',
      `/api/admin/tv-series/${entry.id}`,
      { displayOrder: 5 },
      500,
    )
    assert.equal(response.body.error, 'An unexpected server error occurred.')
    assert.equal(memory.tvSeries.get(entry.id).displayOrder, null)
    assert.equal(memory.tvAuditLogs.length, 1)
  })

  it('rejects edits to archived entries', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/tv-series/import', { tmdbId: 42 }, 201)
    const entry = [...memory.tvSeries.values()][0]
    entry.status = 'ARCHIVED'
    await mutateWithCsrf(agent, 'patch', `/api/admin/tv-series/${entry.id}`, { displayOrder: 1 }, 409)
    assert.equal(memory.tvAuditLogs.length, 1)
  })
})
