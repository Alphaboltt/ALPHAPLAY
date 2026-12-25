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
    async topRatedMovies(page) {
      calls.push(['topRatedMovies', page])
      return { results: [
        { id: 12, title: 'Higher-rated movie', vote_average: 8.4 },
        { id: 11, title: 'Trending movie', vote_average: 7.1 },
      ] }
    },
    async discoverMovies(params) {
      calls.push(['discoverMovies', params.genre])
      return { results: [{ id: 1000 + params.genre, title: `Genre ${params.genre}` }] }
    },
    async popularMovies() { return { results: [{ id: 41, title: 'Popular movie' }] } },
    async popularTV() { return { results: [{ id: 42, name: 'Popular series', media_type: 'tv' }] } },
    async topRatedTV() { return { results: [{ id: 43, name: 'Top series', media_type: 'tv' }] } },
    async discoverTV(params) { return { results: [{ id: 2000 + params.genre, name: `TV genre ${params.genre}`, media_type: 'tv' }] } },
    async movieRecommendations(id) { return { results: [{ id: 3000 + id, title: 'Recommended movie' }] } },
    async tvRecommendations(id) { return { results: [{ id: 4000 + id, name: 'Recommended series', media_type: 'tv' }] } },
    async trendingTV(page) {
      calls.push(['trendingTV', page])
      return { results: [{ id: 22, name: 'Trending series', media_type: 'tv' }] }
    },
    ...overrides,
  }
  const catalogApi = {
    async listRecentlyAdded(limit) {
      calls.push(['listRecentlyAdded', limit])
      return [{ id: 33, title: 'Newest ALPHAPLAY catalogue title' }]
    },
    async getFeaturedMovies(limit) {
      calls.push(['getFeaturedMovies', limit])
      return []
    },
    ...overrides.catalogApi,
  }
  return { calls, discoveryApi, catalogApi }
}

test('loads TMDB trending, real top-rated and genre homepage rows', async () => {
  const { calls, discoveryApi, catalogApi } = fixture()
  const result = await loadHomepageDiscovery({ discoveryApi, catalogApi })

  assert.deepEqual(result.heroMovies.map(item => item.id), [11, 12])
  assert.deepEqual(result.trendingMovies.map(item => item.id), [11, 12])
  assert.deepEqual(result.topRatedMovies.map(item => item.id), [12, 11])
  assert.deepEqual(result.trendingTV.map(item => item.id), [22])
  assert.deepEqual(result.recentlyAdded.map(item => item.id), [33])
  assert.deepEqual(result.errors, { movies: '', tvSeries: '', recentlyAdded: '', featured: '' })
  assert.equal(result.genreRows.length, 8)
  assert.equal(result.tvGenreRows.length, 4)
  assert.deepEqual(result.popularMovies.map(i=>i.id),[41])
  assert.equal(result.becauseRows.length, 0)
  assert.deepEqual(calls.slice(0, 5), [
    ['trendingMovies', 1],
    ['trendingTV', 1],
    ['listRecentlyAdded', 20],
    ['getFeaturedMovies', 5],
    ['topRatedMovies', 1],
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
  assert.deepEqual(result.topRatedMovies.map(item => item.id), [12, 11])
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
  assert.deepEqual(result.topRatedMovies.map(item => item.id), [12, 11])
  assert.deepEqual(result.trendingTV, [])
  assert.deepEqual(result.recentlyAdded.map(item => item.id), [33])
  assert.deepEqual(result.errors, { movies: '', tvSeries: '', recentlyAdded: '', featured: '' })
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

test('uses featured catalogue movies for the hero in display order, capped at five', async () => {
  const featuredItems = [
    { id: 501, tmdbId: 501, title: 'Featured third', overview: 'Third pick', backdrop_path: '/third.jpg', poster_path: '/third-poster.jpg', release_date: '2024-03-01', displayOrder: 3 },
    { id: 502, tmdbId: 502, title: 'Featured first', overview: 'First pick', backdrop_path: '/first.jpg', displayOrder: 1 },
    { tmdbId: 503, title: 'Featured second', overview: 'Second pick', backdropPath: '/second.jpg', displayOrder: 2 },
    { id: 504, tmdbId: 504, title: 'Featured fourth', overview: '', backdrop_path: '/fourth.jpg', displayOrder: 4 },
    { id: 505, tmdbId: 505, title: 'Featured fifth', overview: '', backdrop_path: '/fifth.jpg', displayOrder: 5 },
    { id: 506, tmdbId: 506, title: 'Featured sixth', overview: '', backdrop_path: '/sixth.jpg', displayOrder: 6 },
    { id: 507, tmdbId: 507, title: 'Featured seventh', overview: '', backdrop_path: '/seventh.jpg', displayOrder: 7 },
  ]
  const { discoveryApi, catalogApi } = fixture({
    catalogApi: {
      async getFeaturedMovies() { return featuredItems },
    },
  })
  const result = await loadHomepageDiscovery({ discoveryApi, catalogApi })

  // Display order wins over response order, and the hero caps at five.
  assert.deepEqual(result.heroMovies.map(item => item.id), [502, 503, 501, 504, 505])
  // The TMDB id lands in `id` even when an entry only carried `tmdbId`,
  // and raw snapshot field names are normalised into the hero shape.
  const second = result.heroMovies[1]
  assert.equal(second.tmdbId, 503)
  assert.equal(second.backdrop_path, '/second.jpg')
  assert.equal(second.title, 'Featured second')
  assert.equal(second.overview, 'Second pick')
  assert.ok(result.heroMovies.every(item => item.media_type === 'movie'))
  // Trending rows are untouched by the featured hero.
  assert.deepEqual(result.trendingMovies.map(item => item.id), [11, 12])
  assert.deepEqual(result.topRatedMovies.map(item => item.id), [12, 11])
  assert.equal(result.errors.featured, '')
})

test('falls back to the trending hero slice when no movies are featured', async () => {
  const trending = Array.from({ length: 7 }, (_, index) => ({
    id: 900 + index,
    title: `Trending ${index + 1}`,
    vote_average: 7,
  }))
  const { discoveryApi, catalogApi } = fixture({
    async trendingMovies() { return { results: trending } },
    catalogApi: {
      async getFeaturedMovies() { return [] },
    },
  })
  const result = await loadHomepageDiscovery({ discoveryApi, catalogApi })

  assert.deepEqual(result.heroMovies.map(item => item.id), [900, 901, 902, 903, 904])
  assert.deepEqual(result.heroMovies, trending.slice(0, 5))
  assert.equal(result.errors.featured, '')
})

test('falls back to the trending hero when the featured request fails', async () => {
  const { discoveryApi, catalogApi } = fixture({
    catalogApi: {
      async getFeaturedMovies() {
        throw new Error('Featured unavailable')
      },
    },
  })
  const result = await loadHomepageDiscovery({ discoveryApi, catalogApi })

  assert.deepEqual(result.heroMovies.map(item => item.id), [11, 12])
  assert.equal(result.errors.featured, 'Featured unavailable')
  assert.equal(result.errors.movies, '')
  assert.deepEqual(result.trendingTV.map(item => item.id), [22])
  assert.deepEqual(result.recentlyAdded.map(item => item.id), [33])
})
