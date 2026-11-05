import assert from 'node:assert/strict'
import express from 'express'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import request from 'supertest'
import { test } from 'node:test'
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
    isProduction: true,
  }))
}

test('Vercel API rewrite restores the source path without using a client-controlled query parameter', async () => {
  const config = JSON.parse(await readFile(resolve(projectRoot, 'vercel.json'), 'utf8'))
  const apiRewrite = config.rewrites.find(rule => rule.source === '/api/:path*')
  assert.ok(apiRewrite)
  assert.equal(apiRewrite.destination, '/api/index')
  assert.deepEqual(apiRewrite.transforms, [{
    type: 'request.path',
    op: 'set',
    args: '/api/:path*',
  }])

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
      url: request.url,
      body: request.body,
      cookie: request.get('cookie'),
      csrf: request.get('x-csrf-token'),
      customHeader: request.get('x-aflix-test'),
    })
  })
  const handler = createVercelHandler(app)

  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const call = request(handler)[method.toLowerCase()]('/api/echo?page=1&__aflix_path=auth%2Fme')
      .set('Cookie', 'aflix_session=session-token; aflix_csrf=csrf-token')
      .set('X-CSRF-Token', 'csrf-token')
      .set('X-AFLIX-Test', 'preserved')
    if (method !== 'GET') call.send({ methodPayload: method })

    const response = await call.expect(200)
    assert.equal(response.body.method, method)
    assert.equal(response.body.url, '/api/echo?page=1&__aflix_path=auth%2Fme')
    assert.equal(response.body.cookie, 'aflix_session=session-token; aflix_csrf=csrf-token')
    assert.equal(response.body.csrf, 'csrf-token')
    assert.equal(response.body.customHeader, 'preserved')
    if (method !== 'GET') assert.deepEqual(response.body.body, { methodPayload: method })
  }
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
  assert.equal(rewrites[0].source, '/api/:path*')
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
