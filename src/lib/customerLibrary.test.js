import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { CustomerLibraryError, customerLibraryApi } from './customerLibrary.js'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

test('reads customer watchlist with cookies and validates the response shape', async () => {
  let request
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return new Response(JSON.stringify({ items: [{ id: 'item-1', mediaType: 'MOVIE', tmdbId: 1 }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  const items = await customerLibraryApi.getWatchlist()
  assert.equal(items.length, 1)
  assert.equal(request.url, '/api/library/watchlist')
  assert.equal(request.options.credentials, 'include')
  assert.equal(request.options.cache, 'no-store')
})

test('records an opened TV episode using the library CSRF token', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    if (url.endsWith('/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'library-csrf-token' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ item: { id: 'activity-1', ...JSON.parse(options.body) } }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    })
  }

  const item = await customerLibraryApi.recordRecent({
    mediaType: 'TV',
    tmdbId: 42,
    title: 'Series',
    posterPath: '/poster.jpg',
    seasonNumber: 2,
    episodeNumber: 4,
  })

  assert.equal(calls[0].url, '/api/library/csrf')
  assert.equal(calls[1].url, '/api/library/recent')
  assert.equal(calls[1].options.credentials, 'include')
  assert.equal(calls[1].options.headers['X-CSRF-Token'], 'library-csrf-token')
  assert.equal(item.episodeNumber, 4)
})

test('removes a title from recent activity with a CSRF-protected request', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    if (url.endsWith('/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'library-csrf-token' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(null, { status: 204 })
  }

  await customerLibraryApi.removeRecent('TV', 42)
  assert.equal(calls[0].url, '/api/library/csrf')
  assert.equal(calls[1].url, '/api/library/recent/TV/42')
  assert.equal(calls[1].options.method, 'DELETE')
  assert.equal(calls[1].options.credentials, 'include')
  assert.equal(calls[1].options.headers['X-CSRF-Token'], 'library-csrf-token')
})

test('surfaces library API error payloads', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Authentication required.' }), {
    status: 401,
    headers: { 'content-type': 'application/json' },
  })

  await assert.rejects(
    customerLibraryApi.getRecent(),
    error => error instanceof CustomerLibraryError
      && error.status === 401
      && error.message === 'Authentication required.',
  )
})
