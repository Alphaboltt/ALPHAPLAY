import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadHomepageDiscovery } from './homepageDiscovery.js'

function fixture(overrides = {}) {
  const calls = []
  const discoveryApi = {
    async trendingMovies(page) {
      calls.push(['trendingMovies', page])
      return {
        results: [
          { id: 11, title: 'Trending movie', vote_average: 7.1 },
          { id: 12, title: 'Higher-rated movie', vote_average: 8.4 },
        ],
      }
    },
    async trendingTV(page) {
      calls.push(['trendingTV', page])
      return { results: [{ id: 22, name: 'Trending series', media_type: 'tv' }] }
    },
    ...overrides,
  }
  const catalogApi = {
    async listRecentlyAdded(limit) {
      calls.push(['listRecentlyAdded', limit])
      return [{ id: 33, title: 'Newest AFLIX catalogue title' }]
    },
    ...overrides.catalogApi,
  }
  return { calls, discoveryApi, catalogApi }
}

test('loads the original TMDB trending homepage rows and ranks top-rated from fetched movies', async () => {
  const { calls, discoveryApi, catalogApi } = fixture()
  const result = await loadHomepageDiscovery({ discoveryApi, catalogApi })

  assert.deepEqual(result.heroMovies.map(item => item.id), [11, 12])
  assert.deepEqual(result.trendingMovies.map(item => item.id), [11, 12])
  assert.deepEqual(result.topRatedMovies.map(item => item.id), [12, 11])
  assert.deepEqual(result.trendingTV.map(item => item.id), [22])
  assert.deepEqual(result.recentlyAdded.map(item => item.id), [33])
  assert.deepEqual(result.errors, { movies: '', tvSeries: '', recentlyAdded: '' })
  assert.deepEqual(calls, [
    ['trendingMovies', 1],
    ['trendingTV', 1],
    ['listRecentlyAdded', 20],
  ])
})

test('keeps successful homepage rows available when one TMDB request fails', async () => {
  const { discoveryApi, catalogApi } = fixture({
    async trendingMovies() {
      throw new Error('Movies unavailable')
    },
  })
  const result = await loadHomepageDiscovery({ discoveryApi, catalogApi })

  assert.deepEqual(result.heroMovies, [])
  assert.deepEqual(result.trendingMovies, [])
  assert.deepEqual(result.topRatedMovies, [])
  assert.equal(result.errors.movies, 'Movies unavailable')
  assert.deepEqual(result.trendingTV.map(item => item.id), [22])
  assert.deepEqual(result.recentlyAdded.map(item => item.id), [33])
  assert.equal(result.errors.tvSeries, '')
  assert.equal(result.errors.recentlyAdded, '')
})

test('returns empty rows when TMDB has no trending titles', async () => {
  const { discoveryApi, catalogApi } = fixture({
    async trendingMovies() { return { results: [] } },
    async trendingTV() { return { results: [] } },
  })
  const result = await loadHomepageDiscovery({ discoveryApi, catalogApi })

  assert.deepEqual(result.heroMovies, [])
  assert.deepEqual(result.trendingMovies, [])
  assert.deepEqual(result.topRatedMovies, [])
  assert.deepEqual(result.trendingTV, [])
  assert.deepEqual(result.recentlyAdded.map(item => item.id), [33])
  assert.deepEqual(result.errors, { movies: '', tvSeries: '', recentlyAdded: '' })
})

test('keeps trending content available when the recently added catalogue request fails', async () => {
  const { discoveryApi, catalogApi } = fixture({
    catalogApi: {
      async listRecentlyAdded() {
        throw new Error('Catalogue unavailable')
      },
    },
  })
  const result = await loadHomepageDiscovery({ discoveryApi, catalogApi })

  assert.deepEqual(result.trendingMovies.map(item => item.id), [11, 12])
  assert.deepEqual(result.recentlyAdded, [])
  assert.equal(result.errors.recentlyAdded, 'Catalogue unavailable')
})
