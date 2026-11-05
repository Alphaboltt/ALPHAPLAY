import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import request from 'supertest'
import { createApp } from './app.js'

const API_KEY = 'test-only-tmdb-key'
const CSRF_SECRET = 'test-secret-that-is-long-enough-123456'

function setup(fetchImpl, tmdbApiKey = API_KEY) {
  const app = createApp({
    prisma: {},
    csrfSecret: CSRF_SECRET,
    clientOrigin: 'http://localhost:5173',
    adminOrigin: 'http://localhost:5174',
    tmdbApiKey,
    fetchImpl,
  })
  return request(app)
}

function upstream(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const listPayload = {
  page: 1,
  total_pages: 2,
  total_results: 21,
  results: [{ id: 501, title: 'TMDB movie' }],
}

describe('public TMDB discovery proxy', () => {
  it('proxies movie and TV discovery with server-only credentials and keeps TMDB response shape', async () => {
    const calls = []
    const app = setup(async url => {
      calls.push(new URL(url))
      return upstream(listPayload)
    })

    const movies = await app.get('/api/tmdb/movies/discover?page=2&genre=28&year=2024&sort=vote_average.desc&query=space')
      .expect(200)
    const tv = await app.get('/api/tmdb/tv/popular?page=3').expect(200)

    assert.deepEqual(movies.body, listPayload)
    assert.deepEqual(tv.body, listPayload)
    assert.equal(calls[0].pathname, '/3/discover/movie')
    assert.equal(calls[0].searchParams.get('page'), '2')
    assert.equal(calls[0].searchParams.get('with_genres'), '28')
    assert.equal(calls[0].searchParams.get('primary_release_year'), '2024')
    assert.equal(calls[0].searchParams.get('with_text_query'), 'space')
    assert.equal(calls[0].searchParams.get('vote_count.gte'), '100')
    assert.equal(calls[0].searchParams.get('api_key'), API_KEY)
    assert.equal(calls[1].pathname, '/3/tv/popular')
    assert.equal(calls[1].searchParams.get('page'), '3')
    assert.equal(JSON.stringify(movies.body).includes(API_KEY), false)
  })

  it('supports trending, title suggestions, video metadata, genre lists, details, and dynamic TV seasons', async () => {
    const calls = []
    const app = setup(async url => {
      const parsed = new URL(url)
      calls.push(parsed)
      if (parsed.pathname === '/3/genre/movie/list') return upstream({ genres: [{ id: 28, name: 'Action' }] })
      if (parsed.pathname === '/3/movie/501') return upstream({ id: 501, title: 'TMDB movie' })
      if (parsed.pathname === '/3/movie/501/recommendations') return upstream(listPayload)
      if (parsed.pathname === '/3/movie/501/videos') {
        return upstream({ id: 501, results: [{ site: 'YouTube', type: 'Trailer', key: 'abcdefghijk' }] })
      }
      if (parsed.pathname === '/3/tv/701') return upstream({ id: 701, name: 'TMDB series', seasons: [] })
      if (parsed.pathname === '/3/tv/701/season/2') return upstream({ id: 701, season_number: 2, episodes: [] })
      return upstream(listPayload)
    })

    await app.get('/api/tmdb/movies/trending?page=2&window=day').expect(200)
    await app.get('/api/tmdb/movies/search?query=ordinary%20people&page=1').expect(200)
    await app.get('/api/tmdb/movies/genres').expect(200)
    await app.get('/api/tmdb/movies/501/recommendations').expect(200)
    const videos = await app.get('/api/tmdb/movies/501/videos').expect(200)
    await app.get('/api/tmdb/movies/501?append=credits%2Crelease_dates').expect(200)
    await app.get('/api/tmdb/tv/701?append=credits%2Ccontent_ratings%2Cvideos').expect(200)
    await app.get('/api/tmdb/tv/701/season/2').expect(200)

    assert.equal(calls[0].pathname, '/3/trending/movie/day')
    assert.equal(calls[1].pathname, '/3/search/movie')
    assert.equal(calls[1].searchParams.get('query'), 'ordinary people')
    assert.equal(calls[2].pathname, '/3/genre/movie/list')
    assert.equal(calls[3].pathname, '/3/movie/501/recommendations')
    assert.deepEqual(videos.body.results, [{ site: 'YouTube', type: 'Trailer', key: 'abcdefghijk' }])
    assert.equal(calls[4].pathname, '/3/movie/501/videos')
    assert.equal(calls[5].pathname, '/3/movie/501')
    assert.equal(calls[6].pathname, '/3/tv/701')
    assert.equal(calls[5].searchParams.get('append_to_response'), 'credits,release_dates')
    assert.equal(calls[6].searchParams.get('append_to_response'), 'credits,content_ratings,videos')
    assert.equal(calls[7].pathname, '/3/tv/701/season/2')
  })

  it('logs only safe metadata for rejected trending query parameters and keeps validation strict', async () => {
    const app = setup(async () => {
      assert.fail('Invalid trending requests must be rejected before reaching TMDB')
    })
    const originalWarn = console.warn
    const originalCommitSha = process.env.VERCEL_GIT_COMMIT_SHA
    const diagnostics = []
    console.warn = message => diagnostics.push(message)
    process.env.VERCEL_GIT_COMMIT_SHA = 'test-deployment-sha'

    try {
      await app.get('/api/tmdb/movies/trending?page=1&window=week&unexpected=secret-query-value').expect(400)
      await app.get('/api/tmdb/tv/trending?page=1&window=week&another=another-secret-value').expect(400)
    } finally {
      console.warn = originalWarn
      if (originalCommitSha === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA
      else process.env.VERCEL_GIT_COMMIT_SHA = originalCommitSha
    }

    assert.equal(diagnostics.length, 2)
    const movieDiagnostic = JSON.parse(diagnostics[0])
    assert.deepEqual(movieDiagnostic, {
      event: 'query-validation-rejected',
      requestPath: '/api/tmdb/movies/trending',
      queryParameterNames: ['unexpected'],
      additionalQueryParameterCount: 0,
      deploymentCommitSha: 'test-deployment-sha',
      validationLayer: 'backend/tmdb.js:parseTrendWindow',
    })
    assert.equal(diagnostics[1].includes('secret-query-value'), false)
    assert.equal(diagnostics[1].includes('another-secret-value'), false)
    assert.deepEqual(JSON.parse(diagnostics[1]).queryParameterNames, ['another'])
  })

  it('proxies discovery categories, rating thresholds, and oldest-first sort to TMDB', async () => {
    const calls = []
    const app = setup(async url => {
      calls.push(new URL(url))
      return upstream(listPayload)
    })

    await app.get('/api/tmdb/movies/top-rated?page=2').expect(200)
    await app.get('/api/tmdb/tv/top-rated').expect(200)
    await app.get('/api/tmdb/movies/upcoming').expect(200)
    await app.get('/api/tmdb/movies/recently-released').expect(200)
    await app.get('/api/tmdb/movies/discover?sort=primary_release_date.asc&rating=7.5&year=1999').expect(200)

    assert.deepEqual(calls.map(url => url.pathname), [
      '/3/movie/top_rated',
      '/3/tv/top_rated',
      '/3/movie/upcoming',
      '/3/movie/now_playing',
      '/3/discover/movie',
    ])
    assert.equal(calls[0].searchParams.get('page'), '2')
    assert.equal(calls[4].searchParams.get('sort_by'), 'primary_release_date.asc')
    assert.equal(calls[4].searchParams.get('vote_average.gte'), '7.5')
    assert.equal(calls[4].searchParams.get('primary_release_year'), '1999')
  })

  it('rejects unsupported, invalid, and excessive discovery parameters before contacting TMDB', async () => {
    let calls = 0
    const app = setup(async () => {
      calls += 1
      return upstream(listPayload)
    })

    await app.get('/api/tmdb/movies/discover?page=0').expect(400)
    await app.get('/api/tmdb/movies/discover?page=501').expect(400)
    await app.get('/api/tmdb/movies/discover?genre=28,invalid').expect(400)
    await app.get('/api/tmdb/movies/discover?year=20x4').expect(400)
    await app.get('/api/tmdb/movies/discover?sort=created_at').expect(400)
    await app.get('/api/tmdb/movies/discover?rating=10.1').expect(400)
    await app.get('/api/tmdb/tv/discover?sort=invalid').expect(400)
    await app.get('/api/tmdb/movies/search?query=').expect(400)
    await app.get('/api/tmdb/movies/genres?unexpected=true').expect(400)
    await app.get('/api/tmdb/movies/0').expect(400)
    await app.get('/api/tmdb/movies/501?append=credits%2Cvideos').expect(400)
    await app.get('/api/tmdb/tv/701?append=credits%2Cunexpected').expect(400)
    await app.get('/api/tmdb/movies/501/recommendations?unexpected=true').expect(400)
    await app.get('/api/tmdb/movies/501/videos?unexpected=true').expect(400)
    await app.get('/api/tmdb/tv/701/season/-1').expect(400)
    assert.equal(calls, 0)
  })

  it('returns sanitized upstream errors and reports missing server configuration', async () => {
    const failed = setup(async () => upstream({ error: `denied ${API_KEY}` }, 401))
    const failedResponse = await failed.get('/api/tmdb/movies/popular').expect(502)
    assert.equal(failedResponse.body.error, 'Unable to retrieve discovery data from TMDB.')
    assert.equal(JSON.stringify(failedResponse.body).includes(API_KEY), false)

    const unconfigured = setup(async () => {
      assert.fail('TMDB should not be called without a configured key')
    }, '')
    const unconfiguredResponse = await unconfigured.get('/api/tmdb/tv/popular').expect(503)
    assert.equal(unconfiguredResponse.body.error, 'TMDB discovery is not configured.')
  })

  it('rejects malformed or oversized upstream payloads without exposing upstream details', async () => {
    const invalid = setup(async () => new Response('not json', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }))
    await invalid.get('/api/tmdb/movies/popular').expect(502)

    const malformed = setup(async () => upstream({ results: [] }))
    const malformedResponse = await malformed.get('/api/tmdb/movies/popular').expect(502)
    assert.equal(JSON.stringify(malformedResponse.body).includes(API_KEY), false)

    const oversized = setup(async () => new Response(' '.repeat(2 * 1024 * 1024 + 1), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }))
    const oversizedResponse = await oversized.get('/api/tmdb/movies/popular').expect(502)
    assert.equal(oversizedResponse.body.error, 'TMDB returned an oversized response.')
  })
})
