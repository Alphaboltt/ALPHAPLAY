import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { beforeEach, describe, it } from 'node:test'
import request from 'supertest'
import { createApp } from './app.js'

const CLIENT_ORIGIN = 'http://localhost:5173'
const ADMIN_ORIGIN = 'http://localhost:5174'
const CSRF_SECRET = 'test-secret-that-is-long-enough-123456'

function sortEntries(items, orderBy) {
  const sortFields = Array.isArray(orderBy) ? orderBy : [orderBy]
  return items.sort((first, second) => {
    for (const field of sortFields) {
      const [key, direction] = Object.entries(field)[0]
      const left = first[key]
      const right = second[key]
      if (left === right) continue
      if (left === null || left === undefined) return direction === 'asc' ? -1 : 1
      if (right === null || right === undefined) return direction === 'asc' ? 1 : -1
      if (left < right) return direction === 'asc' ? -1 : 1
      return direction === 'asc' ? 1 : -1
    }
    return 0
  })
}

function createMemoryPrisma() {
  const users = new Map()
  const usersByEmail = new Map()
  const sessions = new Map()
  const watchlist = new Map()
  const activity = new Map()

  const prisma = {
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
        return { ...session, user: users.get(session.userId) }
      },
      async deleteMany({ where }) {
        let count = 0
        for (const [tokenHash, session] of sessions) {
          if (where.tokenHash && tokenHash !== where.tokenHash) continue
          if (where.userId && session.userId !== where.userId) continue
          sessions.delete(tokenHash)
          count += 1
        }
        return { count }
      },
    },
    watchlistEntry: {
      async findMany({ where, orderBy }) {
        return sortEntries(
          [...watchlist.values()].filter(entry => entry.userId === where.userId),
          orderBy,
        )
      },
      async upsert({ where, create, update }) {
        const { userId, mediaType, tmdbId } = where.userId_mediaType_tmdbId
        const existing = [...watchlist.values()].find(entry =>
          entry.userId === userId && entry.mediaType === mediaType && entry.tmdbId === tmdbId)
        if (existing) {
          Object.assign(existing, update)
          return existing
        }
        const entry = { id: randomUUID(), addedAt: new Date(), ...create }
        watchlist.set(entry.id, entry)
        return entry
      },
      async deleteMany({ where }) {
        let count = 0
        for (const [id, entry] of watchlist) {
          if (entry.userId !== where.userId) continue
          if (entry.mediaType !== where.mediaType || entry.tmdbId !== where.tmdbId) continue
          watchlist.delete(id)
          count += 1
        }
        return { count }
      },
    },
    recentActivity: {
      async findFirst({ where, orderBy }) {
        return sortEntries(
          [...activity.values()].filter(entry =>
            entry.userId === where.userId
            && entry.mediaType === where.mediaType
            && entry.tmdbId === where.tmdbId
            && entry.seasonNumber === where.seasonNumber
            && entry.episodeNumber === where.episodeNumber),
          orderBy,
        )[0] || null
      },
      async findMany({ where, orderBy, skip = 0, take, select }) {
        let entries = sortEntries(
          [...activity.values()].filter(entry => entry.userId === where.userId),
          orderBy,
        ).slice(skip)
        if (take !== undefined) entries = entries.slice(0, take)
        if (select?.id) return entries.map(({ id }) => ({ id }))
        return entries
      },
      async create({ data }) {
        const entry = { id: randomUUID(), ...data }
        activity.set(entry.id, entry)
        return entry
      },
      async update({ where, data }) {
        const entry = activity.get(where.id)
        if (!entry) throw new Error('Activity not found')
        Object.assign(entry, data)
        return entry
      },
      async deleteMany({ where }) {
        let count = 0
        for (const [id, entry] of activity) {
          if (where.userId && entry.userId !== where.userId) continue
          if (where.id?.in && !where.id.in.includes(id)) continue
          if (where.mediaType && entry.mediaType !== where.mediaType) continue
          if (where.tmdbId && entry.tmdbId !== where.tmdbId) continue
          activity.delete(id)
          count += 1
        }
        return { count }
      },
    },
    async $transaction(callback) {
      return callback(prisma)
    },
  }

  return { prisma, users, watchlist, activity }
}

function setup() {
  const memory = createMemoryPrisma()
  const app = createApp({
    prisma: memory.prisma,
    csrfSecret: CSRF_SECRET,
    clientOrigin: CLIENT_ORIGIN,
    adminOrigin: ADMIN_ORIGIN,
  })
  return { ...memory, app }
}

async function postWithCsrf(agent, path, body, expectedStatus = 200, origin = CLIENT_ORIGIN) {
  const csrfResponse = await agent.get('/api/auth/csrf').set('Origin', origin).expect(200)
  return agent
    .post(path)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrfResponse.body.csrfToken)
    .send(body)
    .expect(expectedStatus)
}

async function postLibraryWithCsrf(agent, path, body, expectedStatus = 200, origin = CLIENT_ORIGIN) {
  const csrfResponse = await agent.get('/api/library/csrf').set('Origin', origin).expect(200)
  return agent
    .post(path)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrfResponse.body.csrfToken)
    .send(body)
    .expect(expectedStatus)
}

async function deleteWithCsrf(agent, path, expectedStatus = 204, origin = CLIENT_ORIGIN, body) {
  const csrfResponse = await agent.get('/api/library/csrf').set('Origin', origin).expect(200)
  const deletion = agent
    .delete(path)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrfResponse.body.csrfToken)
  if (body !== undefined) deletion.send(body)
  return deletion.expect(expectedStatus)
}

async function authenticate(agent, email) {
  const password = 'a-strong-password-123'
  await postWithCsrf(agent, '/api/auth/register', {
    name: 'Library User',
    email,
    password,
  }, 201)
  await postWithCsrf(agent, '/api/auth/login', { email, password }, 200)
}

const movie = {
  mediaType: 'MOVIE',
  tmdbId: 101,
  title: 'A Movie',
  posterPath: '/movie-poster.jpg',
}

const seriesEpisode = {
  mediaType: 'TV',
  tmdbId: 202,
  title: 'A Series',
  posterPath: '/series-poster.jpg',
  seasonNumber: 1,
  episodeNumber: 3,
}

describe('Customer personal library API', () => {
  let app
  let prisma
  let watchlist
  let activity
  let agent
  let userId

  beforeEach(async () => {
    const memory = setup()
    ;({ app, prisma, watchlist, activity } = memory)
    agent = request.agent(app)
    await authenticate(agent, 'library@example.com')
    userId = [...memory.users.keys()][0]
  })

  it('requires an authenticated customer for every library endpoint', async () => {
    const anonymous = request(app)
    await anonymous.get('/api/library/watchlist').expect(401)
    await anonymous.post('/api/library/watchlist').send(movie).expect(401)
    await anonymous.delete('/api/library/watchlist/MOVIE/101').expect(401)
    await anonymous.get('/api/library/recent').expect(401)
    await anonymous.post('/api/library/recent').send(movie).expect(401)
  })

  it('saves and lists movie and TV watchlist entries for the authenticated user', async () => {
    const savedMovie = await postLibraryWithCsrf(agent, '/api/library/watchlist', movie, 200)
    const savedSeries = await postLibraryWithCsrf(agent, '/api/library/watchlist', {
      mediaType: 'TV',
      tmdbId: 202,
      title: 'A Series',
    }, 200)

    assert.equal(savedMovie.body.item.userId, userId)
    assert.equal(savedSeries.body.item.mediaType, 'TV')
    const response = await agent.get('/api/library/watchlist').expect(200)
    assert.deepEqual(response.body.items.map(item => item.mediaType).sort(), ['MOVIE', 'TV'])
  })

  it('upserts duplicate watchlist entries instead of creating duplicates', async () => {
    await postLibraryWithCsrf(agent, '/api/library/watchlist', movie, 200)
    const response = await postLibraryWithCsrf(agent, '/api/library/watchlist', {
      ...movie,
      title: 'Updated Movie Title',
    }, 200)

    assert.equal(watchlist.size, 1)
    assert.equal(response.body.item.title, 'Updated Movie Title')
    assert.equal(typeof response.body.item.addedAt, 'string')
  })

  it('removes only the requested authenticated user entry', async () => {
    await postLibraryWithCsrf(agent, '/api/library/watchlist', movie, 200)
    await deleteWithCsrf(agent, '/api/library/watchlist/MOVIE/101')
    assert.equal((await agent.get('/api/library/watchlist').expect(200)).body.items.length, 0)
  })

  it('records and orders recently opened movie and TV episode activity', async () => {
    const first = await postLibraryWithCsrf(agent, '/api/library/recent', movie, 201)
    const second = await postLibraryWithCsrf(agent, '/api/library/recent', seriesEpisode, 201)

    assert.equal(first.body.item.userId, userId)
    assert.equal(second.body.item.seasonNumber, 1)
    assert.equal(second.body.item.episodeNumber, 3)
    const response = await agent.get('/api/library/recent').expect(200)
    assert.equal(response.body.limit, 100)
    assert.equal(response.body.items[0].mediaType, 'TV')
    assert.equal(response.body.items[1].mediaType, 'MOVIE')
  })

  it('updates repeated activity for the same title or episode rather than duplicating it', async () => {
    await postLibraryWithCsrf(agent, '/api/library/recent', seriesEpisode, 201)
    const updated = await postLibraryWithCsrf(agent, '/api/library/recent', {
      ...seriesEpisode,
      title: 'Updated Series Title',
    }, 200)

    assert.equal(activity.size, 1)
    assert.equal(updated.body.item.title, 'Updated Series Title')
    assert.equal((await agent.get('/api/library/recent').expect(200)).body.items.length, 1)
  })

  it('removes all activity for a title only from the authenticated user', async () => {
    await postLibraryWithCsrf(agent, '/api/library/recent', movie, 201)
    await postLibraryWithCsrf(agent, '/api/library/recent', seriesEpisode, 201)
    await postLibraryWithCsrf(agent, '/api/library/recent', {
      ...seriesEpisode,
      episodeNumber: 4,
    }, 201)

    const secondAgent = request.agent(app)
    await authenticate(secondAgent, 'other-library@example.com')
    await postLibraryWithCsrf(secondAgent, '/api/library/recent', seriesEpisode, 201)

    await deleteWithCsrf(agent, '/api/library/recent/TV/202')
    const remaining = (await agent.get('/api/library/recent').expect(200)).body.items
    assert.deepEqual(remaining.map(item => item.tmdbId), [101])
    assert.equal((await secondAgent.get('/api/library/recent').expect(200)).body.items.length, 1)
  })

  it('validates recent activity removal identifiers and requires CSRF protection', async () => {
    await agent.delete('/api/library/recent/TV/202')
      .set('Origin', CLIENT_ORIGIN)
      .expect(403)
    await deleteWithCsrf(agent, '/api/library/recent/OTHER/202', 400)
    await deleteWithCsrf(agent, '/api/library/recent/MOVIE/0', 400)
    await deleteWithCsrf(agent, '/api/library/recent/MOVIE/2147483648', 400)
  })

  it('validates media metadata, identifiers, and TV episode pairs', async () => {
    await postLibraryWithCsrf(agent, '/api/library/watchlist', { ...movie, tmdbId: 0 }, 400)
    await postLibraryWithCsrf(agent, '/api/library/watchlist', { ...movie, mediaType: 'OTHER' }, 400)
    await postLibraryWithCsrf(agent, '/api/library/watchlist', { ...movie, title: ' ' }, 400)
    await postLibraryWithCsrf(agent, '/api/library/watchlist', { ...movie, posterPath: 'https://bad.example/x' }, 400)
    await postLibraryWithCsrf(agent, '/api/library/watchlist', { ...movie, userId: 'another-user' }, 400)
    await postLibraryWithCsrf(agent, '/api/library/recent', {
      mediaType: 'TV', tmdbId: 202, title: 'Series', seasonNumber: 1,
    }, 400)
    await postLibraryWithCsrf(agent, '/api/library/recent', {
      ...seriesEpisode, episodeNumber: 0,
    }, 400)
    await postLibraryWithCsrf(agent, '/api/library/recent', {
      ...movie, seasonNumber: null, episodeNumber: null,
    }, 400)
    await postLibraryWithCsrf(agent, '/api/library/recent', {
      mediaType: 'TV', tmdbId: 202, title: 'Series', seasonNumber: 0, episodeNumber: 1,
    }, 400)
  })

  it('isolates watchlist and activity data by authenticated user, including deletion', async () => {
    const secondAgent = request.agent(app)
    await authenticate(secondAgent, 'other-library@example.com')
    await postLibraryWithCsrf(secondAgent, '/api/library/watchlist', movie, 200)
    await postLibraryWithCsrf(secondAgent, '/api/library/recent', movie, 201)

    assert.equal((await agent.get('/api/library/watchlist').expect(200)).body.items.length, 0)
    assert.equal((await agent.get('/api/library/recent').expect(200)).body.items.length, 0)
    await deleteWithCsrf(agent, '/api/library/watchlist/MOVIE/101')
    await postLibraryWithCsrf(agent, '/api/library/watchlist', {
      ...movie,
      title: 'User A copy',
    }, 200)
    await postLibraryWithCsrf(agent, '/api/library/watchlist', {
      ...movie,
      title: 'User A copy',
      userId: 'another-user',
    }, 400)
    await agent.get('/api/library/watchlist?userId=another-user').expect(400)
    assert.equal((await secondAgent.get('/api/library/watchlist').expect(200)).body.items[0].title, movie.title)
    assert.equal((await secondAgent.get('/api/library/recent').expect(200)).body.items.length, 1)
  })

  it('enforces customer origin and CSRF protections on mutations', async () => {
    const csrf = await agent.get('/api/library/csrf').set('Origin', CLIENT_ORIGIN).expect(200)
    await agent.post('/api/library/watchlist')
      .set('Origin', CLIENT_ORIGIN)
      .send(movie)
      .expect(403)
    await agent.post('/api/library/recent')
      .set('Origin', ADMIN_ORIGIN)
      .set('X-CSRF-Token', csrf.body.csrfToken)
      .send(movie)
      .expect(403)
    await agent.delete('/api/library/watchlist/MOVIE/101')
      .set('Origin', CLIENT_ORIGIN)
      .set('X-CSRF-Token', 'invalid')
      .expect(403)
  })

  it('limits each customer recent activity history to 100 entries', async () => {
    for (let tmdbId = 1; tmdbId <= 101; tmdbId += 1) {
      await postLibraryWithCsrf(agent, '/api/library/recent', {
        mediaType: 'MOVIE',
        tmdbId,
        title: `Movie ${tmdbId}`,
      }, 201)
    }

    const response = await agent.get('/api/library/recent').expect(200)
    assert.equal(response.body.items.length, 100)
    assert.equal(activity.size, 100)
    assert.equal(response.body.items.some(item => item.tmdbId === 1), false)
  })

  it('sanitizes database errors', async () => {
    prisma.watchlistEntry.findMany = async () => {
      throw new Error('private database details')
    }
    const response = await agent.get('/api/library/watchlist').expect(500)
    assert.deepEqual(response.body, { error: 'An unexpected server error occurred.' })
    assert.equal(JSON.stringify(response.body).includes('private database details'), false)
  })
})
