import assert from 'node:assert/strict'
import { test } from 'node:test'
import { combineMediaPages, DISCOVERY_CATEGORIES, normalizeSearchQuery } from './discoverySearch.js'

test('combines movie and TV results with media types and native sort ordering', () => {
  const result = combineMediaPages([
    {
      type: 'movie',
      data: {
        total_results: 21,
        total_pages: 2,
        results: [
          { id: 1, title: 'Recent', release_date: '2024-01-01', vote_average: 7 },
          { id: 2, title: 'Classic', release_date: '1990-01-01', vote_average: 9 },
        ],
      },
    },
    {
      type: 'tv',
      data: {
        total_results: 12,
        total_pages: 4,
        results: [{ id: 3, name: 'Series', first_air_date: '2010-01-01', vote_average: 8 }],
      },
    },
  ], 'vote_average.desc')

  assert.deepEqual(result.results.map(item => [item.id, item.media_type]), [
    [2, 'movie'],
    [3, 'tv'],
    [1, 'movie'],
  ])
  assert.equal(result.totalResults, 33)
  assert.equal(result.totalPages, 4)
})

test('orders mixed media by release date and exposes TMDB-backed categories', () => {
  const result = combineMediaPages([
    { type: 'movie', data: { results: [{ id: 1, release_date: '2024-01-01' }] } },
    { type: 'tv', data: { results: [{ id: 2, first_air_date: '1999-01-01' }] } },
  ], 'primary_release_date.asc')

  assert.deepEqual(result.results.map(item => item.id), [2, 1])
  assert.deepEqual(DISCOVERY_CATEGORIES.map(category => category.id), [
    'trending',
    'popular-movies',
    'popular-tv',
    'top-rated-movies',
    'top-rated-tv',
    'upcoming-movies',
    'recently-released',
  ])
  assert.equal(normalizeSearchQuery('  solar   opposites '), 'solar opposites')
})

test('preserves a useful empty-result response when TMDB finds no titles', () => {
  assert.deepEqual(combineMediaPages([
    { type: 'movie', data: { total_results: 0, total_pages: 0, results: [] } },
    { type: 'tv', data: { total_results: 0, total_pages: 0, results: [] } },
  ]), { results: [], totalResults: 0, totalPages: 1 })
})
