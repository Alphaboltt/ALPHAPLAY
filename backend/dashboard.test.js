import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import request from 'supertest'
import { createApp } from './app.js'
import {
  ADMIN_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  hashSessionToken,
} from './security.js'

const CLIENT_ORIGIN = 'http://localhost:5173'
const ADMIN_ORIGIN = 'http://localhost:5174'
const CSRF_SECRET = 'test-secret-that-is-long-enough-123456'
const ADMIN_TOKEN = 'dashboard-test-admin-token'
const USER_TOKEN = 'dashboard-test-user-token'

function createMemoryPrisma() {
  const now = new Date()
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const dateOffset = days => new Date(day.getTime() - (days * 24 * 60 * 60 * 1000))
  const users = [
    { id: 'admin-1', role: 'ADMIN', email: 'private-admin@example.com', passwordHash: 'secret', createdAt: dateOffset(4) },
    { id: 'user-1', role: 'USER', email: 'private-user@example.com', passwordHash: 'secret', createdAt: dateOffset(2) },
    { id: 'user-2', role: 'USER', email: 'another-private-user@example.com', passwordHash: 'secret', createdAt: dateOffset(1) },
  ]
  const activities = [
    { id: 'activity-1', userId: 'user-1', mediaType: 'MOVIE', title: 'Recent Movie', tmdbId: 1, openedAt: new Date(Date.now() - 60_000) },
    { id: 'activity-2', userId: 'user-2', mediaType: 'TV', title: 'Recent Series', tmdbId: 2, openedAt: new Date(Date.now() - 120_000) },
    { id: 'activity-old', userId: 'user-1', mediaType: 'MOVIE', title: 'Old Movie', tmdbId: 3, openedAt: dateOffset(100) },
  ]
  const sessions = new Map([
    [hashSessionToken(ADMIN_TOKEN), {
      userId: 'admin-1',
      user: users[0],
      isAdminSession: true,
      expiresAt: new Date(Date.now() + 60_000),
    }],
    [hashSessionToken(USER_TOKEN), {
      userId: 'user-1',
      user: users[1],
      isAdminSession: false,
      expiresAt: new Date(Date.now() + 60_000),
    }],
  ])
  let registrationQueryCount = 0

  const prisma = {
    user: {
      async count({ where } = {}) {
        return users.filter(user => {
          if (where?.role && user.role !== where.role) return false
          const activitySince = where?.activity?.some?.openedAt?.gte
          if (activitySince && !activities.some(activity => (
            activity.userId === user.id && activity.openedAt >= activitySince
          ))) return false
          return true
        }).length
      },
    },
    movieCatalogEntry: {
      async count({ where }) {
        return where.status === 'PUBLISHED' ? 2 : 1
      },
    },
    tVCatalogEntry: {
      async count({ where }) {
        return where.status === 'PUBLISHED' ? 1 : 2
      },
    },
    watchlistEntry: {
      async count() {
        return 3
      },
    },
    recentActivity: {
      async groupBy({ where }) {
        const counts = new Map()
        for (const activity of activities) {
          if (activity.openedAt < where.openedAt.gte) continue
          counts.set(activity.mediaType, (counts.get(activity.mediaType) || 0) + 1)
        }
        return [...counts].map(([mediaType, count]) => ({
          mediaType,
          _count: { _all: count },
        }))
      },
      async findMany({ where, orderBy, take, select }) {
        assert.deepEqual(orderBy, [{ openedAt: 'desc' }, { id: 'desc' }])
        assert.deepEqual(select, { mediaType: true, title: true, openedAt: true })
        return activities
          .filter(activity => activity.openedAt >= where.openedAt.gte)
          .sort((a, b) => b.openedAt - a.openedAt || b.id.localeCompare(a.id))
          .slice(0, take)
          .map(({ mediaType, title, openedAt }) => ({ mediaType, title, openedAt }))
      },
    },
    session: {
      async findUnique({ where }) {
        return sessions.get(where.tokenHash) || null
      },
    },
    async $queryRaw(strings, ...values) {
      registrationQueryCount += 1
      const sql = strings.join('?')
      assert.match(sql, /DATE_TRUNC\('day'/)
      assert.match(sql, /FROM "User"/)
      const startDate = values[0]
      const counts = new Map()
      for (const user of users) {
        if (user.createdAt < startDate) continue
        const key = user.createdAt.toISOString().slice(0, 10)
        counts.set(key, (counts.get(key) || 0) + 1)
      }
      return [...counts].map(([date, count]) => ({
        date: new Date(`${date}T00:00:00.000Z`),
        count: BigInt(count),
      }))
    },
  }

  return {
    prisma,
    get registrationQueryCount() { return registrationQueryCount },
  }
}

function setup() {
  const memory = createMemoryPrisma()
  const app = createApp({
    prisma: memory.prisma,
    csrfSecret: CSRF_SECRET,
    clientOrigin: CLIENT_ORIGIN,
    adminOrigin: ADMIN_ORIGIN,
  })
  return {
    app,
    prisma: memory.prisma,
    get registrationQueryCount() { return memory.registrationQueryCount },
  }
}

describe('admin dashboard summary API', () => {
  let app
  let memory

  beforeEach(() => {
    memory = setup()
    app = memory.app
  })

  it('rejects anonymous and ordinary customer sessions', async () => {
    await request(app).get('/api/admin/dashboard').expect(401)
    await request(app)
      .get('/api/admin/dashboard')
      .set('Cookie', `${SESSION_COOKIE_NAME}=${USER_TOKEN}`)
      .expect(403)
  })

  it('returns real Prisma-backed summary data to an ADMIN session without sensitive fields', async () => {
    const response = await request(app)
      .get('/api/admin/dashboard?range=7d')
      .set('Cookie', `${ADMIN_SESSION_COOKIE_NAME}=${ADMIN_TOKEN}`)
      .expect(200)

    assert.deepEqual(response.body.metrics, {
      registeredUsers: 3,
      administrators: 1,
      publishedMovies: 2,
      publishedTVSeries: 1,
      draftMovies: 1,
      draftTVSeries: 2,
      watchlistEntries: 3,
      recentlyActiveMembers: 2,
    })
    assert.equal(response.body.range.value, '7d')
    assert.equal(response.body.registrationGrowth.length, 7)
    assert.equal(response.body.registrationGrowth.reduce((total, item) => total + item.count, 0), 3)
    assert.deepEqual(response.body.titleOpens, { movie: 1, tv: 1 })
    assert.deepEqual(response.body.recentActivity.map(item => item.title), ['Recent Movie', 'Recent Series'])
    assert.equal(response.body.recentActivity[0].userId, undefined)
    assert.equal(response.body.recentActivity[0].tmdbId, undefined)
    assert.equal(JSON.stringify(response.body).includes('passwordHash'), false)
    assert.equal(JSON.stringify(response.body).includes('private-user@example.com'), false)
    assert.equal(memory.registrationQueryCount, 1)
    assert.equal(response.headers['cache-control'], 'no-store')
  })

  it('returns empty growth and activity results while retaining zero-valued statistics', async () => {
    const empty = createMemoryPrisma()
    empty.prisma.user.count = async () => 0
    empty.prisma.movieCatalogEntry.count = async () => 0
    empty.prisma.tVCatalogEntry.count = async () => 0
    empty.prisma.watchlistEntry.count = async () => 0
    empty.prisma.recentActivity.groupBy = async () => []
    empty.prisma.recentActivity.findMany = async () => []
    empty.prisma.$queryRaw = async () => []
    const emptyApp = createApp({
      prisma: empty.prisma,
      csrfSecret: CSRF_SECRET,
      clientOrigin: CLIENT_ORIGIN,
      adminOrigin: ADMIN_ORIGIN,
    })

    const response = await request(emptyApp)
      .get('/api/admin/dashboard')
      .set('Cookie', `${ADMIN_SESSION_COOKIE_NAME}=${ADMIN_TOKEN}`)
      .expect(200)

    assert.deepEqual(response.body.metrics, {
      registeredUsers: 0,
      administrators: 0,
      publishedMovies: 0,
      publishedTVSeries: 0,
      draftMovies: 0,
      draftTVSeries: 0,
      watchlistEntries: 0,
      recentlyActiveMembers: 0,
    })
    assert.equal(response.body.registrationGrowth.length, 30)
    assert.ok(response.body.registrationGrowth.every(item => item.count === 0))
    assert.deepEqual(response.body.titleOpens, { movie: 0, tv: 0 })
    assert.deepEqual(response.body.recentActivity, [])
  })

  it('validates dashboard range and rejects unsupported query parameters', async () => {
    const agent = request(app)
    const cookie = `${ADMIN_SESSION_COOKIE_NAME}=${ADMIN_TOKEN}`
    await agent.get('/api/admin/dashboard?range=1y').set('Cookie', cookie).expect(400)
    await agent.get('/api/admin/dashboard?range=7d&from=2026-01-01').set('Cookie', cookie).expect(400)
    await agent.get('/api/admin/dashboard?range=7d&range=30d').set('Cookie', cookie).expect(400)
  })
})
