import assert from 'node:assert/strict'
import express from 'express'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import request from 'supertest'
import { test } from 'node:test'
import { createClientIpRateLimiter } from '../backend/rate-limit.js'
import { createApp } from '../backend/app.js'
import { createVercelHandler } from './index.js'

const projectRoot = resolve(fileURLToPath(new URL('../', import.meta.url)))
const CLIENT_ORIGIN = 'https://aflix.example'
const CSRF_SECRET = 'test-secret-with-more-than-thirty-two-bytes-for-route-tests'

function createTestPrisma() {
  const queries = []
  const movieCatalogEntry = {
    findMany: async query => {
      queries.push(query)
      return []
    },
    count: async () => 0,
    findFirst: async () => null,
  }
  const tVCatalogEntry = {
    findMany: async query => {
      queries.push(query)
      return []
    },
    count: async () => 0,
    findFirst: async () => null,
  }

  return {
    queries,
    prisma: {
      movieCatalogEntry,
      tVCatalogEntry,
      $transaction: operations => Promise.all(operations),
    },
  }
}

function createTestApi({ prisma, fetchImpl = globalThis.fetch }) {
  return createVercelHandler(createApp({
    prisma,
    csrfSecret: CSRF_SECRET,
    clientOrigin: CLIENT_ORIGIN,
    adminOrigin: CLIENT_ORIGIN,
    tmdbApiKey: 'test-tmdb-key',
    fetchImpl,
    trustProxyHops: 1,
    isProduction: true,
  }))
}

test('Vercel API rewrite restores the source path without creating a named query parameter', async () => {
  const config = JSON.parse(await readFile(resolve(projectRoot, 'vercel.json'), 'utf8'))
  const apiRewrite = config.rewrites.find(rule => rule.destination === '/api/index')
  assert.ok(apiRewrite)
  assert.equal(apiRewrite.source, '/api/(.*)')
  assert.deepEqual(apiRewrite.transforms, [{
    type: 'request.path',
    op: 'set',
    args: '/api/$1',
  }])
  assert.equal(apiRewrite.source.includes(':path'), false)

  const { prisma, queries } = createTestPrisma()
  const app = createTestApi({ prisma })
  const listing = await request(app)
    .get('/api/catalog/movies?page=1')
    .set('Origin', CLIENT_ORIGIN)
    .expect(200)
  assert.equal(listing.body.pagination.page, 1)

  const filtered = await request(app)
    .get('/api/catalog/movies?year=2026&genre=28')
    .set('Origin', CLIENT_ORIGIN)
    .expect(200)
  assert.equal(filtered.body.pagination.total, 0)
  assert.equal(queries[1].where.genreIds.has, 28)
  assert.ok(queries[1].where.releaseDate.gte instanceof Date)

  const invalidGenre = await request(app)
    .get('/api/catalog/movies?year=2026&genre=action')
    .set('Origin', CLIENT_ORIGIN)
    .expect(400)
  assert.match(invalidGenre.body.error, /genre/i)

  const spoofedPath = await request(app)
    .get('/api/catalog/movies?__aflix_path=auth%2Fme')
    .set('Origin', CLIENT_ORIGIN)
    .expect(400)
  assert.match(spoofedPath.body.error, /query parameter/i)
})

test('movie and TV trending preserve legitimate query values without a rewrite-injected path key', async () => {
  const upstreamUrls = []
  const fetchImpl = async url => {
    upstreamUrls.push(new URL(url))
    return new Response(JSON.stringify({
      page: 1,
      results: [],
      total_pages: 1,
      total_results: 0,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  const { prisma } = createTestPrisma()
  const app = createTestApi({ prisma, fetchImpl })

  await request(app)
    .get('/api/tmdb/movies/trending?page=2&window=week')
    .expect(200)
  await request(app)
    .get('/api/tmdb/tv/trending?page=3&window=day')
    .expect(200)

  assert.equal(upstreamUrls[0].pathname, '/3/trending/movie/week')
  assert.equal(upstreamUrls[0].searchParams.get('page'), '2')
  assert.equal(upstreamUrls[1].pathname, '/3/trending/tv/day')
  assert.equal(upstreamUrls[1].searchParams.get('page'), '3')

  const clientPathParameter = await request(app)
    .get('/api/tmdb/movies/trending?page=1&window=week&path=%2Fapi%2Fauth%2Fme')
    .expect(400)
  assert.match(clientPathParameter.body.error, /query parameter/i)
  assert.equal(upstreamUrls.length, 2)
})

test('TMDB search query parameters are preserved on the actual mounted route', async () => {
  let upstreamUrl
  const fetchImpl = async url => {
    upstreamUrl = new URL(url)
    return new Response(JSON.stringify({
      page: 1,
      results: [],
      total_pages: 1,
      total_results: 0,
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  const { prisma } = createTestPrisma()
  const app = createTestApi({ prisma, fetchImpl })

  await request(app)
    .get('/api/tmdb/movies/search?query=test')
    .set('Origin', CLIENT_ORIGIN)
    .expect(200)
  assert.equal(upstreamUrl.pathname, '/3/search/movie')
  assert.equal(upstreamUrl.searchParams.get('query'), 'test')

  const invalidRoute = await request(app)
    .get('/api/tmdb/search?query=test')
    .set('Origin', CLIENT_ORIGIN)
    .expect(404)
  assert.deepEqual(invalidRoute.body, { error: 'API route not found.' })
  assert.match(invalidRoute.headers['content-type'], /application\/json/)
})

test('Vercel adapter preserves methods, request bodies, headers, cookies, and query values', async () => {
  const app = express()
  app.use(express.json())
  app.all('/api/echo', (request, response) => {
    response.json({
      method: request.method,
      path: request.path,
      url: request.url,
      body: request.body,
      cookie: request.get('cookie'),
      csrf: request.get('x-csrf-token'),
      customHeader: request.get('x-aflix-test'),
    })
  })
  const handler = createVercelHandler(app)

  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const call = request(handler)[method.toLowerCase()]('/api/echo?page=1&path=%2Fapi%2Fauth%2Fme')
      .set('Cookie', 'aflix_session=session-token; aflix_csrf=csrf-token')
      .set('X-CSRF-Token', 'csrf-token')
      .set('X-AFLIX-Test', 'preserved')
    if (method !== 'GET') call.send({ methodPayload: method })

    const response = await call.expect(200)
    assert.equal(response.body.method, method)
    assert.equal(response.body.path, '/api/echo')
    assert.equal(response.body.url, '/api/echo?page=1&path=%2Fapi%2Fauth%2Fme')
    assert.equal(response.body.cookie, 'aflix_session=session-token; aflix_csrf=csrf-token')
    assert.equal(response.body.csrf, 'csrf-token')
    assert.equal(response.body.customHeader, 'preserved')
    if (method !== 'GET') assert.deepEqual(response.body.body, { methodPayload: method })
  }
})

test('Vercel proxy trust uses the nearest forwarded client IP and ignores spoofed forwarding values', async () => {
  const { prisma } = createTestPrisma()
  const expressOptions = {
    prisma,
    csrfSecret: CSRF_SECRET,
    clientOrigin: CLIENT_ORIGIN,
    adminOrigin: CLIENT_ORIGIN,
    isProduction: true,
  }
  assert.equal(createApp(expressOptions).get('trust proxy'), 0)
  assert.equal(createApp({ ...expressOptions, trustProxyHops: 1 }).get('trust proxy'), 1)
  assert.throws(
    () => createApp({ ...expressOptions, trustProxyHops: true }),
    /trustProxyHops must be a non-negative integer/,
  )

  const app = express()
  app.set('trust proxy', 1)
  app.use(createClientIpRateLimiter({
    windowMs: 60_000,
    limit: 1,
    standardHeaders: false,
    legacyHeaders: false,
    message: { error: 'rate limited' },
  }))
  app.get('/client-ip', (request, response) => response.json({ ip: request.ip }))

  const first = await request(app)
    .get('/client-ip')
    .set('X-Forwarded-For', '198.51.100.99, 203.0.113.10')
    .set('Forwarded', 'for=198.51.100.99')
    .expect(200)
  assert.equal(first.body.ip, '203.0.113.10')

  await request(app)
    .get('/client-ip')
    .set('X-Forwarded-For', '192.0.2.55, 203.0.113.10')
    .set('Forwarded', 'for=192.0.2.55')
    .expect(429)

  const secondClient = await request(app)
    .get('/client-ip')
    .set('X-Forwarded-For', '198.51.100.99, 203.0.113.11')
    .set('Forwarded', 'for=198.51.100.99')
    .expect(200)
  assert.equal(secondClient.body.ip, '203.0.113.11')
})

test('API health and unknown routes return JSON rather than an application shell', async () => {
  const { prisma } = createTestPrisma()
  const app = createTestApi({ prisma })

  await request(app)
    .get('/api/health')
    .expect('Content-Type', /application\/json/)
    .expect(200, { status: 'ok' })

  await request(app)
    .get('/api/not-a-route')
    .expect('Content-Type', /application\/json/)
    .expect(404, { error: 'API route not found.' })
})

test('Vercel routing keeps API first and maps customer, admin, and PWA paths to built assets', async () => {
  const config = JSON.parse(await readFile(resolve(projectRoot, 'vercel.json'), 'utf8'))
  const rewrites = config.rewrites
  assert.equal(rewrites[0].source, '/api/(.*)')
  assert.equal(rewrites[0].destination, '/api/index')
  assert.deepEqual(rewrites[0].transforms, [{
    type: 'request.path',
    op: 'set',
    args: '/api/$1',
  }])
  assert.ok(rewrites.some(rule => rule.source === '/admin/' && rule.destination === '/admin/index.html'))
  assert.ok(rewrites.some(rule => rule.source.includes('/admin/:path') && rule.destination === '/admin/index.html'))
  assert.ok(rewrites.some(rule => rule.source === '/watch/:path*' && rule.destination === '/index.html'))

  for (const asset of [
    'index.html',
    'admin/index.html',
    'sw.js',
    'manifest.webmanifest',
    'favicon.svg',
    'apple-touch-icon.png',
    'icons/icon-192.png',
  ]) {
    await assert.doesNotReject(readFile(resolve(projectRoot, 'dist', asset)), `Missing deployment asset ${asset}`)
  }
})
