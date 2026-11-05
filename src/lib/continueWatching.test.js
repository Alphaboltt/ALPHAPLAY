import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getContinueWatchingItems } from './continueWatching.js'

test('keeps the most recently opened movie and episode per title', () => {
  const rows = getContinueWatchingItems([
    { mediaType: 'TV', tmdbId: 7, seasonNumber: 1, episodeNumber: 2, openedAt: '2026-01-02T00:00:00Z' },
    { mediaType: 'MOVIE', tmdbId: 9, openedAt: '2026-01-01T00:00:00Z' },
    { mediaType: 'TV', tmdbId: 7, seasonNumber: 1, episodeNumber: 1, openedAt: '2026-01-01T00:00:00Z' },
    { mediaType: 'MOVIE', tmdbId: 9, openedAt: '2025-12-01T00:00:00Z' },
    { mediaType: 'TV', tmdbId: 11, openedAt: '2026-01-03T00:00:00Z' },
  ])

  assert.deepEqual(rows.map(item => [item.mediaType, item.tmdbId]), [
    ['TV', 7],
    ['MOVIE', 9],
  ])
  assert.equal(rows[0].episodeNumber, 2)
})

test('ignores malformed activity and TV shows without a resumable episode', () => {
  const rows = getContinueWatchingItems([
    { mediaType: 'TV', tmdbId: 7, seasonNumber: 0, episodeNumber: 1 },
    { mediaType: 'MOVIE', tmdbId: -1 },
    { mediaType: 'OTHER', tmdbId: 9 },
    null,
  ])

  assert.deepEqual(rows, [])
})
