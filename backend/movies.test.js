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
  let movies = new Map()
  let auditLogs = []
  let failNextAuditCreate = false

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

  function matches(movie, where = {}) {
    if (where.status && movie.status !== where.status) return false
    if (where.isFeatured !== undefined && movie.isFeatured !== where.isFeatured) return false
    if (where.genreIds?.has && !movie.genreIds.includes(where.genreIds.has)) return false
    if (where.tmdbId && movie.tmdbId !== where.tmdbId) return false
    if (where.OR && !where.OR.some(condition => (
      condition.tmdbId
        ? movie.tmdbId === condition.tmdbId
        : movie.title.toLowerCase().includes(condition.title.contains.toLowerCase())
    ))) return false
    return true
  }

  const movieModel = {
    async findUnique({ where }) {
      return [...movies.values()].find(movie => (
        where.id ? movie.id === where.id : movie.tmdbId === where.tmdbId
      )) || null
    },
    async create({ data }) {
      if ([...movies.values()].some(movie => movie.tmdbId === data.tmdbId)) {
        const error = new Error('Unique constraint')
        error.code = 'P2002'
        throw error
      }
      const movie = { id: randomUUID(), createdAt: new Date(), ...clone(data), updatedAt: new Date() }
      movies.set(movie.id, movie)
      return movie
    },
    async update({ where, data }) {
      const movie = movies.get(where.id)
      if (!movie) throw new Error('Record not found')
      Object.assign(movie, clone(data), { updatedAt: new Date() })
      return movie
    },
    async findMany({ where, orderBy, skip, take }) {
      const sort = orderBy[0]
      const [field, direction] = Object.entries(sort)[0]
      return [...movies.values()]
        .filter(movie => matches(movie, where))
        .sort((a, b) => {
          const first = a[field] ?? ''
          const second = b[field] ?? ''
          const comparison = first < second ? -1 : first > second ? 1 : a.id.localeCompare(b.id)
          return direction === 'desc' ? -comparison : comparison
        })
        .slice(skip, skip + take)
    },
    async count({ where }) {
      return [...movies.values()].filter(movie => matches(movie, where)).length
    },
  }

  const auditModel = {
    async create({ data }) {
      if (failNextAuditCreate) {
        failNextAuditCreate = false
        throw new Error('Simulated audit failure')
      }
      const log = { id: randomUUID(), createdAt: new Date(), ...clone(data) }
      auditLogs.push(log)
      return log
    },
  }

  const prisma = {
    user: userModel,
    session: sessionModel,
    movieCatalogEntry: movieModel,
    adminAuditLog: auditModel,
    async $transaction(operation) {
      if (Array.isArray(operation)) return Promise.all(operation)
      const oldMovies = clone(movies)
      const oldAuditLogs = clone(auditLogs)
      try {
        return await operation({
          movieCatalogEntry: movieModel,
          adminAuditLog: auditModel,
        })
      } catch (error) {
        movies = oldMovies
        auditLogs = oldAuditLogs
        throw error
      }
    },
  }

  return {
    prisma,
    users,
    sessions,
    get movies() { return movies },
    get auditLogs() { return auditLogs },
    failAudit() { failNextAuditCreate = true },
  }
}

const tmdbMovie = (id, title = `Movie ${id}`) => ({
  id,
  title,
  overview: 'A sample plot.',
  poster_path: '/poster.jpg',
  backdrop_path: '/backdrop.jpg',
  release_date: '2024-01-02',
  genres: [{ id: 28, name: 'Action' }, { id: 18, name: 'Drama' }],
})

function mockFetch(payload = tmdbMovie(42), status = 200) {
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
    sessions: state.sessions,
    get movies() { return state.movies },
    get auditLogs() { return state.auditLogs },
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

async function createAdmin(agent, memory, email = 'admin@example.com') {
  const csrf = await agent.get('/api/auth/csrf').set('Origin', CLIENT_ORIGIN).expect(200)
  await agent.post('/api/auth/register')
    .set('Origin', CLIENT_ORIGIN)
    .set('X-CSRF-Token', csrf.body.csrfToken)
    .send({ name: 'Alphaplay Admin', email, password: 'a-strong-password-123' })
    .expect(201)
  const user = [...memory.users.values()].find(item => item.email === email)
  user.role = 'ADMIN'
  await postAdminWithCsrf(agent, '/api/admin/login', {
    email,
    password: 'a-strong-password-123',
  })
  return user
}

describe('Stage 4C movie management API', () => {
  let app
  let memory
  let agent

  beforeEach(async () => {
    memory = setup()
    app = memory.app
    agent = request.agent(app)
    await createAdmin(agent, memory)
  })

  it('requires an authenticated administrator for movie reads', async () => {
    await request(app).get('/api/admin/movies').expect(401)

    const userAgent = request.agent(app)
    const csrf = await userAgent.get('/api/auth/csrf').set('Origin', CLIENT_ORIGIN).expect(200)
    await userAgent.post('/api/auth/register')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ name: 'Regular User', email: 'user@example.com', password: 'a-strong-password-123' })
      .expect(201)
    await userAgent.post('/api/auth/login')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ email: 'user@example.com', password: 'a-strong-password-123' })
      .expect(200)
    await userAgent.get('/api/admin/movies').expect(403)
  })

  it('requires CSRF and the configured admin origin for mutations', async () => {
    await agent.post('/api/admin/movies/import')
      .set('Origin', ADMIN_ORIGIN)
      .send({ tmdbId: 42 })
      .expect(403)
    const csrf = await agent.get('/api/admin/csrf').set('Origin', ADMIN_ORIGIN).expect(200)
    await agent.post('/api/admin/movies/import')
      .set('Origin', ADMIN_ORIGIN)
      .set('X-CSRF-Token', 'invalid')
      .send({ tmdbId: 42 })
      .expect(403)
    await agent.post('/api/admin/movies/import')
      .set('Origin', 'https://untrusted.example')
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send({ tmdbId: 42 })
      .expect(403)
  })

  it('allows PATCH and DELETE preflights only from an approved origin', async () => {
    const response = await request(app)
      .options('/api/admin/movies/example')
      .set('Origin', ADMIN_ORIGIN)
      .set('Access-Control-Request-Method', 'PATCH')
      .set('Access-Control-Request-Headers', 'content-type,x-csrf-token')
      .expect(204)
    assert.match(response.headers['access-control-allow-methods'], /PATCH/)
    assert.match(response.headers['access-control-allow-methods'], /DELETE/)

    await request(app)
      .options('/api/admin/movies/example')
      .set('Origin', 'https://untrusted.example')
      .set('Access-Control-Request-Method', 'DELETE')
      .expect(403)
  })

  it('rejects invalid TMDB IDs and unknown import fields', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 0 }, 400)
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: '42' }, 400)
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42, role: 'ADMIN' }, 400)
    assert.equal(memory.movies.size, 0)
  })

  it('imports validated TMDB metadata as DRAFT with an authenticated audit actor', async () => {
    let fetchedUrl
    memory = setup(async url => {
      fetchedUrl = new URL(url)
      return new Response(JSON.stringify(tmdbMovie(42, 'The Example')))
    })
    app = memory.app
    agent = request.agent(app)
    const admin = await createAdmin(agent, memory)

    const response = await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 201)
    assert.equal(response.body.entry.status, 'DRAFT')
    assert.equal(response.body.entry.title, 'The Example')
    assert.equal(response.body.entry.createdById, admin.id)
    assert.deepEqual(response.body.entry.genreIds, [28, 18])
    assert.equal(fetchedUrl.origin, 'https://api.themoviedb.org')
    assert.equal(fetchedUrl.searchParams.get('api_key'), TMDB_API_KEY)
    assert.equal(memory.auditLogs.length, 1)
    assert.equal(memory.auditLogs[0].action, 'MOVIE_IMPORTED')
    assert.equal(memory.auditLogs[0].administratorEmailSnapshot, admin.email)
  })

  it('sanitizes invalid TMDB responses and upstream errors', async () => {
    memory = setup(mockFetch({ id: 41, title: '', genres: [] }))
    app = memory.app
    agent = request.agent(app)
    await createAdmin(agent, memory)
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 502)
    assert.equal(memory.movies.size, 0)
  })

  it('rejects oversized TMDB response bodies', async () => {
    memory = setup(async () => new Response('x'.repeat(1024 * 1024 + 1)))
    app = memory.app
    agent = request.agent(app)
    await createAdmin(agent, memory)
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 502)
    assert.equal(memory.movies.size, 0)
  })

  it('rejects duplicate active imports', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 201)
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 409)
    assert.equal(memory.movies.size, 1)
    assert.equal(memory.auditLogs.length, 1)
  })

  it('restores an archived TMDB ID as the same DRAFT entry', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 201)
    const original = [...memory.movies.values()][0]
    original.status = 'ARCHIVED'
    original.isFeatured = false

    const response = await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 200)
    assert.equal(response.body.restored, true)
    assert.equal(response.body.entry.id, original.id)
    assert.equal(response.body.entry.status, 'DRAFT')
    assert.equal(response.body.entry.isFeatured, false)
    assert.equal(memory.movies.size, 1)
    assert.equal(memory.auditLogs.length, 2)
    assert.equal(memory.auditLogs[1].beforeSettings.status, 'ARCHIVED')
  })

  it('enforces publication transitions and featured-only-when-published', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 201)
    const entry = [...memory.movies.values()][0]
    await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, { isFeatured: true }, 400)

    const published = await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, {
      status: 'PUBLISHED',
      isFeatured: true,
    })
    assert.equal(published.body.item.status, 'PUBLISHED')
    assert.equal(published.body.item.isFeatured, true)
    assert.equal(memory.auditLogs.at(-1).action, 'MOVIE_PUBLISHED')

    const hidden = await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, { status: 'HIDDEN' })
    assert.equal(hidden.body.item.isFeatured, false)
    assert.equal(memory.auditLogs.at(-1).action, 'MOVIE_HIDDEN')

    const republished = await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, {
      status: 'PUBLISHED',
      isFeatured: true,
    })
    assert.equal(republished.body.item.isFeatured, true)
    const unfeatured = await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, {
      isFeatured: false,
    })
    assert.equal(unfeatured.body.item.isFeatured, false)
    assert.equal(memory.auditLogs.at(-1).action, 'MOVIE_UNFEATURED')
    await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, { status: 'HIDDEN' })
    await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, { status: 'DRAFT' }, 409)
  })

  it('rejects unknown settings and TMDB metadata edits', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 201)
    const entry = [...memory.movies.values()][0]
    await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, { title: 'Forged title' }, 400)
    await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, {
      displayOrder: -1,
    }, 400)
  })

  it('rolls back catalogue changes when the audit insert fails', async () => {
    memory.failAudit()
    const response = await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 500)
    assert.equal(response.body.error, 'An unexpected server error occurred.')
    assert.equal(memory.movies.size, 0)
    assert.equal(memory.auditLogs.length, 0)
  })

  it('archives instead of deleting and keeps both catalogue and audit records', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 201)
    const entry = [...memory.movies.values()][0]
    await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, {
      status: 'PUBLISHED',
      isFeatured: true,
    })
    const response = await mutateWithCsrf(agent, 'delete', `/api/admin/movies/${entry.id}`)
    assert.equal(response.body.item.status, 'ARCHIVED')
    assert.equal(response.body.item.isFeatured, false)
    assert.equal(memory.movies.size, 1)
    assert.equal(memory.auditLogs.length, 3)
    assert.equal(memory.auditLogs.at(-1).action, 'MOVIE_ARCHIVED')
  })

  it('rejects request bodies on archive operations', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 201)
    const entry = [...memory.movies.values()][0]
    await mutateWithCsrf(agent, 'delete', `/api/admin/movies/${entry.id}`, { status: 'ARCHIVED' }, 400)
    assert.equal(entry.status, 'DRAFT')
  })

  it('does not allow PATCH edits to archived entries', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 201)
    const entry = [...memory.movies.values()][0]
    await mutateWithCsrf(agent, 'delete', `/api/admin/movies/${entry.id}`)
    await mutateWithCsrf(agent, 'patch', `/api/admin/movies/${entry.id}`, { displayOrder: 1 }, 409)
  })

  it('supports pagination, title/TMDB search, status, genre, featured, and sorting filters', async () => {
    memory = setup(async url => {
      const id = Number(new URL(url).pathname.split('/').pop())
      return mockFetch(tmdbMovie(id, id === 50 ? 'Beta Movie' : 'Gamma Movie'))()
    })
    app = memory.app
    agent = request.agent(app)
    await createAdmin(agent, memory)
    for (const id of [50, 51, 52]) {
      await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: id }, 201)
    }
    const movies = [...memory.movies.values()]
    movies[0].status = 'PUBLISHED'
    movies[0].isFeatured = true
    movies[1].status = 'PUBLISHED'

    const page = await agent.get('/api/admin/movies?page=1&pageSize=1&sortBy=tmdbId&sortOrder=asc').expect(200)
    assert.equal(page.body.items.length, 1)
    assert.equal(page.body.pagination.total, 3)
    assert.equal(page.body.pagination.totalPages, 3)

    const byTitle = await agent.get('/api/admin/movies?search=Beta').expect(200)
    assert.equal(byTitle.body.pagination.total, 1)
    const byTmdb = await agent.get('/api/admin/movies?search=51').expect(200)
    assert.equal(byTmdb.body.pagination.total, 1)
    const filters = await agent.get('/api/admin/movies?status=PUBLISHED&genre=28&featured=true').expect(200)
    assert.equal(filters.body.pagination.total, 1)
    await agent.get('/api/admin/movies?pageSize=1000').expect(400)
    await agent.get('/api/admin/movies?sortBy=passwordHash').expect(400)
    await agent.get('/api/admin/movies?passwordHash=x').expect(400)
  })

  it('returns one movie by ID and rejects invalid IDs', async () => {
    await mutateWithCsrf(agent, 'post', '/api/admin/movies/import', { tmdbId: 42 }, 201)
    const entry = [...memory.movies.values()][0]
    const response = await agent.get(`/api/admin/movies/${entry.id}`).expect(200)
    assert.equal(response.body.item.tmdbId, 42)
    await agent.get('/api/admin/movies/!invalid').expect(400)
    await agent.get('/api/admin/movies/unknown').expect(404)
  })

  it('derives audit actor identity from the authenticated session, not request data', async () => {
    const response = await postAdminWithCsrf(agent, '/api/admin/movies/import', {
      tmdbId: 42,
      administratorId: randomUUID(),
      role: 'USER',
    }, 400)
    assert.equal(response.body.error, 'Only tmdbId may be provided.')
    assert.equal(memory.auditLogs.length, 0)
  })
})
