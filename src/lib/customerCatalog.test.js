import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import {
  CustomerCatalogError,
  customerCatalogApi,
  customerCatalogSortOptions,
} from './customerCatalog.js'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

test('lists and featured helpers retain the public catalogue response shape and support year filtering', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url: new URL(url, 'http://localhost'), options })
    if (calls.length === 1) {
      return jsonResponse({
        items: [{
          id: 101,
          tmdbId: 101,
          title: 'Published Movie',
          release_date: '2024-01-02',
          genre_ids: [28],
        }],
        pagination: { page: 1, pageSize: 25, total: 1, totalPages: 1 },
      })
    }
    return jsonResponse({ items: [{ id: 101, tmdbId: 101, title: 'Published Movie' }] })
  }

  const response = await customerCatalogApi.listPublishedMovies({
    search: 'Published',
    year: '2024',
    sortBy: 'releaseDate',
    sortOrder: 'desc',
  })
  const featured = await customerCatalogApi.getFeaturedMovies(5)

  assert.equal(calls[0].url.pathname, '/api/catalog/movies')
  assert.equal(calls[0].url.searchParams.get('year'), '2024')
  assert.equal(calls[0].url.searchParams.get('sortBy'), 'releaseDate')
  assert.equal(calls[0].options.cache, 'no-store')
  assert.equal(response.items[0].id, 101)
  assert.equal(response.items[0].tmdbId, 101)
  assert.deepEqual(response.items[0].genre_ids, [28])
  assert.equal(calls[1].url.pathname, '/api/catalog/movies/featured')
  assert.deepEqual(featured.map(item => item.id), [101])
  assert.deepEqual(customerCatalogSortOptions.movies.map(item => item.value), [
    'displayOrder', 'title', 'releaseDate', 'tmdbId',
  ])
  assert.equal(customerCatalogSortOptions.movies.some(item => ['rating', 'popularity'].includes(item.value)), false)
})

test('lists recently added published titles from the dedicated ALPHAPLAY catalogue endpoint', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url: new URL(url, 'http://localhost'), options })
    return jsonResponse({
      items: [
        { id: 201, tmdbId: 201, name: 'New Series', media_type: 'tv' },
        { id: 101, tmdbId: 101, title: 'New Movie' },
      ],
    })
  }

  const items = await customerCatalogApi.listRecentlyAdded(20)
  assert.equal(calls[0].url.pathname, '/api/catalog/recently-added')
  assert.equal(calls[0].url.searchParams.get('limit'), '20')
  assert.equal(calls[0].options.cache, 'no-store')
  assert.deepEqual(items.map(item => item.id), [201, 101])
  await assert.rejects(customerCatalogApi.listRecentlyAdded(51), CustomerCatalogError)
})

test('returns a valid empty recently added list', async () => {
  globalThis.fetch = async () => jsonResponse({ items: [] })
  assert.deepEqual(await customerCatalogApi.listRecentlyAdded(), [])
})

test('published detail enrichment checks catalogue publication before requesting TMDB', async () => {
  const calls = []
  globalThis.fetch = async url => {
    calls.push(new URL(url, 'http://localhost'))
    if (calls.length === 1) {
      return jsonResponse({
        item: { id: 101, tmdbId: 101, title: 'Catalogue Title', release_date: '2024-01-02' },
      })
    }
    return jsonResponse({ id: 101, title: 'TMDB Title', vote_average: 8.2 })
  }

  const details = await customerCatalogApi.getPublishedMovieDetails(101)
  assert.equal(calls[0].pathname, '/api/catalog/movies/101')
  assert.equal(calls[1].pathname, '/api/tmdb/movies/101')
  assert.equal(details.id, 101)
  assert.equal(details.tmdbId, 101)
  assert.equal(details.title, 'Catalogue Title')
  assert.equal(details.vote_average, 8.2)
})

test('does not request TMDB metadata or seasons for unpublished or invalid IDs', async () => {
  const calls = []
  globalThis.fetch = async url => {
    calls.push(new URL(url, 'http://localhost'))
    return jsonResponse({ error: 'Catalogue item was not found.' }, 404)
  }

  await assert.rejects(
    customerCatalogApi.getPublishedTVSeriesDetails(202),
    error => error instanceof CustomerCatalogError && error.status === 404,
  )
  assert.equal(calls.length, 1)
  assert.equal(calls[0].pathname, '/api/catalog/tv-series/202')
  await assert.rejects(customerCatalogApi.getPublishedMovie(0), CustomerCatalogError)
  assert.equal(calls.length, 1)
})

test('enriches published TV details only after the public catalogue check', async () => {
  const calls = []
  globalThis.fetch = async url => {
    calls.push(new URL(url, 'http://localhost'))
    if (calls.length === 1) {
      return jsonResponse({
        item: { id: 201, tmdbId: 201, name: 'Catalogue Series', first_air_date: '2023-02-03', media_type: 'tv' },
      })
    }
    return jsonResponse({ id: 201, name: 'TMDB Series', vote_average: 9.1 })
  }

  const details = await customerCatalogApi.getPublishedTVSeriesDetails(201)
  assert.equal(calls[0].pathname, '/api/catalog/tv-series/201')
  assert.equal(calls[1].pathname, '/api/tmdb/tv/201')
  assert.equal(details.id, 201)
  assert.equal(details.tmdbId, 201)
  assert.equal(details.name, 'Catalogue Series')
  assert.equal(details.vote_average, 9.1)
})

test('fetches TV season data from TMDB only after confirming the published series', async () => {
  const calls = []
  globalThis.fetch = async url => {
    calls.push(new URL(url, 'http://localhost'))
    if (calls.length === 1) {
      return jsonResponse({ item: { id: 201, tmdbId: 201, name: 'Published Series' } })
    }
    return jsonResponse({ id: 201, season_number: 2, episodes: [] })
  }

  const season = await customerCatalogApi.getPublishedTVSeasonDetails(201, 2)
  assert.equal(calls[0].pathname, '/api/catalog/tv-series/201')
  assert.equal(calls[1].pathname, '/api/tmdb/tv/201/season/2')
  assert.deepEqual(season.episodes, [])
})

test('filters My List and Recently Watched items through bounded published-availability batches', async () => {
  const calls = []
  globalThis.fetch = async url => {
    const parsed = new URL(url, 'http://localhost')
    calls.push(parsed)
    const movieIds = (parsed.searchParams.get('movieIds') || '').split(',').filter(Boolean).map(Number)
    const tvIds = (parsed.searchParams.get('tvIds') || '').split(',').filter(Boolean).map(Number)
    return jsonResponse({
      movies: movieIds.filter(id => id % 2 === 0),
      tvSeries: tvIds.filter(id => id % 2 === 0),
    })
  }

  const items = Array.from({ length: 102 }, (_, index) => ({
    mediaType: index % 2 ? 'TV' : 'MOVIE',
    tmdbId: index + 1,
    title: `Title ${index + 1}`,
  }))
  const published = await customerCatalogApi.getPublishedAvailability(items)
  assert.equal(calls.length, 2)
  assert.ok(calls.every(call => (
    (call.searchParams.get('movieIds') || '').split(',').filter(Boolean).length
    + (call.searchParams.get('tvIds') || '').split(',').filter(Boolean).length <= 100
  )))
  assert.ok(published.every(item => item.tmdbId % 2 === 0))
  assert.equal(published.length, 51)
  assert.deepEqual(await customerCatalogApi.getPublishedAvailability([]), [])
})

test('rejects unsupported catalogue sort fields and invalid years before fetching', async () => {
  let fetchCount = 0
  globalThis.fetch = async () => {
    fetchCount += 1
    return jsonResponse({ items: [], pagination: { total: 0 } })
  }

  await assert.rejects(
    customerCatalogApi.listPublishedMovies({ sortBy: 'popularity' }),
    CustomerCatalogError,
  )
  await assert.rejects(customerCatalogApi.listPublishedTVSeries({ year: '20x4' }), CustomerCatalogError)
  assert.equal(fetchCount, 0)
})
