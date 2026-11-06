import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import request from 'supertest'
import { createApp } from './app.js'

const CLIENT_ORIGIN = 'http://localhost:5173'
const ADMIN_ORIGIN = 'http://localhost:5174'
const CSRF_SECRET = 'test-secret-that-is-long-enough-123456'

const movieEntries = [
  {
    id: 'internal-movie-1',
    tmdbId: 101,
    status: 'PUBLISHED',
    isFeatured: true,
    displayOrder: 1,
    title: 'Published Movie',
    overview: 'Public movie overview.',
    posterPath: '/movie.jpg',
    backdropPath: '/movie-backdrop.jpg',
    releaseDate: new Date('2024-01-02T00:00:00.000Z'),
    createdAt: new Date('2025-01-01T00:00:00.000Z'),
    genreIds: [28, 12],
    createdById: 'private-creator',
    updatedById: 'private-updater',
    metadataLastSyncedAt: new Date('2024-01-01T00:00:00.000Z'),
    vote_average: 8.5,
  },
  { id: 'internal-movie-2', tmdbId: 102, status: 'DRAFT', isFeatured: true, displayOrder: 2, title: 'Draft Movie', genreIds: [28] },
  { id: 'internal-movie-3', tmdbId: 103, status: 'HIDDEN', isFeatured: true, displayOrder: 3, title: 'Hidden Movie', genreIds: [28] },
  { id: 'internal-movie-4', tmdbId: 104, status: 'ARCHIVED', isFeatured: true, displayOrder: 4, title: 'Archived Movie', genreIds: [28] },
  {
    id: 'internal-movie-5',
    tmdbId: 105,
    status: 'PUBLISHED',
    isFeatured: false,
    displayOrder: 5,
    title: 'Another Movie',
    createdAt: new Date('2025-05-01T00:00:00.000Z'),
    genreIds: [18],
  },
]

const tvEntries = [
  {
    id: 'internal-tv-1',
    tmdbId: 201,
    status: 'PUBLISHED',
    isFeatured: true,
    displayOrder: 1,
    name: 'Published Series',
    overview: 'Public TV overview.',
    posterPath: '/series.jpg',
    backdropPath: '/series-backdrop.jpg',
    firstAirDate: new Date('2023-02-03T00:00:00.000Z'),
    createdAt: new Date('2025-03-01T00:00:00.000Z'),
    genreIds: [18, 10759],
    createdById: 'private-creator',
    updatedById: 'private-updater',
    metadataLastSyncedAt: new Date('2023-02-02T00:00:00.000Z'),
    vote_average: 9.1,
  },
  { id: 'internal-tv-2', tmdbId: 202, status: 'DRAFT', isFeatured: true, displayOrder: 2, name: 'Draft Series', genreIds: [18] },
  { id: 'internal-tv-3', tmdbId: 203, status: 'HIDDEN', isFeatured: true, displayOrder: 3, name: 'Hidden Series', genreIds: [18] },
  { id: 'internal-tv-4', tmdbId: 204, status: 'ARCHIVED', isFeatured: true, displayOrder: 4, name: 'Archived Series', genreIds: [18] },
  {
    id: 'internal-tv-5',
    tmdbId: 205,
    status: 'PUBLISHED',
    isFeatured: false,
    displayOrder: 5,
    name: 'Another Series',
    createdAt: new Date('2025-04-01T00:00:00.000Z'),
    genreIds: [10759],
  },
]

function matches(entry, where) {
  if (entry.status !== where.status) return false
  if (where.isFeatured !== undefined && entry.isFeatured !== where.isFeatured) return false
  if (where.genreIds?.has && !entry.genreIds?.includes(where.genreIds.has)) return false
  if (where.tmdbId?.in && !where.tmdbId.in.includes(entry.tmdbId)) return false
  if (typeof where.tmdbId === 'number' && entry.tmdbId !== where.tmdbId) return false
  const dateFilter = where.releaseDate || where.firstAirDate
  if (dateFilter) {
    const date = entry.releaseDate || entry.firstAirDate
    if (!date || date < dateFilter.gte || date >= dateFilter.lt) return false
  }
  if (where.OR && !where.OR.some(condition => {
    if (condition.tmdbId !== undefined) return entry.tmdbId === condition.tmdbId
    const field = condition.title || condition.name
    return entry[field ? Object.keys(condition)[0] : '']?.toLowerCase()
      .includes(field.contains.toLowerCase())
  })) return false
  return true
}

function orderEntries(items, orderBy) {
  return items.sort((first, second) => {
    for (const order of orderBy) {
      const [field, direction] = Object.entries(order)[0]
      const left = first[field] ?? ''
      const right = second[field] ?? ''
      if (left === right) continue
      return (left < right ? -1 : 1) * (direction === 'desc' ? -1 : 1)
    }
    return 0
  })
}

function createModel(entries) {
  const project = (entry, select) => Object.fromEntries(
    Object.keys(select).map(key => [key, entry[key]]),
  )

  return {
    async findMany({ where, select, orderBy = [], skip = 0, take }) {
      assert.equal(where.status, 'PUBLISHED', 'all list queries must constrain publication status')
      let items = entries.filter(entry => matches(entry, where))
      if (orderBy.length) items = orderEntries(items, orderBy)
      items = take === undefined ? items.slice(skip) : items.slice(skip, skip + take)
      return items.map(entry => project(entry, select))
    },
    async count({ where }) {
      assert.equal(where.status, 'PUBLISHED', 'all count queries must constrain publication status')
      return entries.filter(entry => matches(entry, where)).length
    },
    async findFirst({ where, select }) {
      assert.equal(where.status, 'PUBLISHED', 'detail queries must constrain publication status')
      const entry = entries.find(candidate => matches(candidate, where))
      return entry ? project(entry, select) : null
    },
  }
}

function setup({ movies = movieEntries, tv = tvEntries, failQueries = false } = {}) {
  const prisma = {
    movieCatalogEntry: createModel(movies),
    tVCatalogEntry: createModel(tv),
    async $transaction(operations) {
      if (failQueries) throw new Error('sensitive database failure')
      return Promise.all(operations)
    },
  }
  return request(createApp({
    prisma,
    csrfSecret: CSRF_SECRET,
    clientOrigin: CLIENT_ORIGIN,
    adminOrigin: ADMIN_ORIGIN,
  }))
}

describe('public movie catalogue', () => {
  it('allows anonymous access and returns published items in the customer response shape only', async () => {
    const response = await setup().get('/api/catalog/movies').expect(200)
    assert.deepEqual(response.body.items.map(item => item.id), [101, 105])
    assert.deepEqual(response.body.pagination, { page: 1, pageSize: 25, total: 2, totalPages: 1 })
    assert.deepEqual(Object.keys(response.body.items[0]).sort(), [
      'backdrop_path', 'genre_ids', 'id', 'overview', 'poster_path', 'release_date', 'title', 'tmdbId',
    ].sort())
    assert.equal(response.body.items[0].release_date, '2024-01-02')
    assert.equal(response.headers['cache-control'], 'no-store')
    assert.equal(JSON.stringify(response.body).includes('private-creator'), false)
    assert.equal(JSON.stringify(response.body).includes('metadataLastSyncedAt'), false)
    assert.equal(JSON.stringify(response.body).includes('vote_average'), false)
  })

  it('returns published movie and TV catalogue titles newest-added first without exposing timestamps', async () => {
    const response = await setup()
      .get('/api/catalog/recently-added?limit=4')
      .expect(200)

    assert.deepEqual(response.body.items.map(item => `${item.media_type || 'movie'}:${item.id}`), [
      'movie:105',
      'tv:205',
      'tv:201',
      'movie:101',
    ])
    assert.equal(response.body.items.some(item => 'createdAt' in item), false)
    assert.equal(JSON.stringify(response.body).includes('internal-'), false)
    await setup().get('/api/catalog/recently-added?limit=51').expect(400)
    await setup().get('/api/catalog/recently-added?status=DRAFT').expect(400)
    assert.deepEqual(
      (await setup({ movies: [], tv: [] }).get('/api/catalog/recently-added').expect(200)).body,
      { items: [] },
    )
  })

  it('searches by title and numeric TMDB ID and filters by genre', async () => {
    const app = setup()
    assert.deepEqual((await app.get('/api/catalog/movies?search=published').expect(200)).body.items.map(x => x.id), [101])
    assert.deepEqual((await app.get('/api/catalog/movies?search=105').expect(200)).body.items.map(x => x.id), [105])
    assert.deepEqual((await app.get('/api/catalog/movies?genre=28').expect(200)).body.items.map(x => x.id), [101])
  })

  it('filters published movie results by release year', async () => {
    const app = setup()
    assert.deepEqual((await app.get('/api/catalog/movies?year=2024').expect(200)).body.items.map(x => x.id), [101])
    await app.get('/api/catalog/movies?year=24').expect(400)
    await app.get('/api/catalog/movies?year=0000').expect(400)
  })

  it('enforces bounded pagination, allowlisted sorting and rejects status selection', async () => {
    const app = setup()
    const page = await app.get('/api/catalog/movies?page=2&pageSize=1&sortBy=title&sortOrder=asc').expect(200)
    assert.deepEqual(page.body.items.map(item => item.id), [101])
    assert.deepEqual(page.body.pagination, { page: 2, pageSize: 1, total: 2, totalPages: 2 })
    await app.get('/api/catalog/movies?page=0').expect(400)
    await app.get('/api/catalog/movies?pageSize=101').expect(400)
    await app.get('/api/catalog/movies?page=100001').expect(400)
    await app.get('/api/catalog/movies?sortBy=status').expect(400)
    await app.get('/api/catalog/movies?sortOrder=random').expect(400)
    await app.get('/api/catalog/movies?status=DRAFT').expect(400)
  })

  it('returns only published featured movies and hides unpublished detail IDs', async () => {
    const app = setup()
    const featured = await app.get('/api/catalog/movies/featured?limit=1').expect(200)
    assert.deepEqual(featured.body.items.map(item => item.id), [101])
    await app.get('/api/catalog/movies/featured?limit=51').expect(400)
    await app.get('/api/catalog/movies/102').expect(404)
    await app.get('/api/catalog/movies/103').expect(404)
    await app.get('/api/catalog/movies/104').expect(404)
    await app.get('/api/catalog/movies/999').expect(404)
    await app.get('/api/catalog/movies/not-a-tmdb-id').expect(400)
    const detail = await app.get('/api/catalog/movies/101').expect(200)
    assert.equal(detail.body.item.id, 101)
    assert.equal('status' in detail.body.item, false)
    assert.equal('id' in detail.body.item && detail.body.item.id === 'internal-movie-1', false)
  })
})

describe('public TV catalogue', () => {
  it('allows anonymous access and returns published series without private fields', async () => {
    const response = await setup().get('/api/catalog/tv-series').expect(200)
    assert.deepEqual(response.body.items.map(item => item.id), [201, 205])
    assert.equal(response.body.items[0].media_type, 'tv')
    assert.equal(response.body.items[0].first_air_date, '2023-02-03')
    assert.deepEqual(Object.keys(response.body.items[0]).sort(), [
      'backdrop_path', 'first_air_date', 'genre_ids', 'id', 'media_type', 'name',
      'overview', 'poster_path', 'tmdbId',
    ].sort())
    assert.equal(JSON.stringify(response.body).includes('private-updater'), false)
    assert.equal(JSON.stringify(response.body).includes('audit'), false)
    assert.equal(JSON.stringify(response.body).includes('vote_average'), false)
  })

  it('searches by series name and numeric TMDB ID and filters by genre', async () => {
    const app = setup()
    assert.deepEqual((await app.get('/api/catalog/tv-series?search=published').expect(200)).body.items.map(x => x.id), [201])
    assert.deepEqual((await app.get('/api/catalog/tv-series?search=205').expect(200)).body.items.map(x => x.id), [205])
    assert.deepEqual((await app.get('/api/catalog/tv-series?genre=10759').expect(200)).body.items.map(x => x.id), [201, 205])
  })

  it('filters published TV results by first-air year', async () => {
    const app = setup()
    assert.deepEqual((await app.get('/api/catalog/tv-series?year=2023').expect(200)).body.items.map(x => x.id), [201])
    await app.get('/api/catalog/tv-series?year=not-a-year').expect(400)
  })

  it('enforces pagination, sort allowlists and publication-only featured/detail queries', async () => {
    const app = setup()
    await app.get('/api/catalog/tv-series?pageSize=0').expect(400)
    await app.get('/api/catalog/tv-series?sortBy=createdById').expect(400)
    await app.get('/api/catalog/tv-series?unknown=1').expect(400)
    assert.deepEqual((await app.get('/api/catalog/tv-series/featured').expect(200)).body.items.map(x => x.id), [201])
    await app.get('/api/catalog/tv-series/featured?limit=0').expect(400)
    await app.get('/api/catalog/tv-series/202').expect(404)
    await app.get('/api/catalog/tv-series/203').expect(404)
    await app.get('/api/catalog/tv-series/204').expect(404)
    await app.get('/api/catalog/tv-series/999').expect(404)
    await app.get('/api/catalog/tv-series/not-a-tmdb-id').expect(400)
    const detail = await app.get('/api/catalog/tv-series/201').expect(200)
    assert.equal(detail.body.item.id, 201)
    assert.equal('status' in detail.body.item, false)
  })
})

describe('public catalogue edge cases', () => {
  it('checks published availability in batches without exposing catalogue internals', async () => {
    const app = setup()
    const available = await app.get('/api/catalog/availability?movieIds=101,102,105&tvIds=201,204')
      .expect(200)
    assert.deepEqual(available.body, { movies: [101, 105], tvSeries: [201] })
    assert.equal(JSON.stringify(available.body).includes('internal-'), false)

    await app.get('/api/catalog/availability').expect(400)
    await app.get('/api/catalog/availability?movieIds=101,0').expect(400)
    await app.get('/api/catalog/availability?movieIds=101&unexpected=1').expect(400)
    const excessiveIds = Array.from({ length: 101 }, (_, index) => index + 1).join(',')
    await app.get(`/api/catalog/availability?movieIds=${excessiveIds}`).expect(400)
  })

  it('returns valid empty responses for empty catalogues', async () => {
    const app = setup({ movies: [], tv: [] })
    const movies = await app.get('/api/catalog/movies').expect(200)
    const tv = await app.get('/api/catalog/tv-series').expect(200)
    assert.deepEqual(movies.body.items, [])
    assert.deepEqual(movies.body.pagination, { page: 1, pageSize: 25, total: 0, totalPages: 0 })
    assert.deepEqual(tv.body.items, [])
  })

  it('returns generic server errors without database details', async () => {
    const response = await setup({ failQueries: true }).get('/api/catalog/movies').expect(500)
    assert.deepEqual(response.body, { error: 'An unexpected server error occurred.' })
    assert.equal(JSON.stringify(response.body).includes('sensitive database failure'), false)
  })
})
