import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  isValidTvWatchMetadata,
  movieWatchPath,
  parseWatchPath,
  tvWatchPath,
} from './watchRouting.js'

test('builds and parses dedicated movie and TV watch paths', () => {
  assert.equal(movieWatchPath(550), '/watch/movie/550')
  assert.deepEqual(parseWatchPath('/watch/movie/550'), { type: 'movie', tmdbId: 550 })
  assert.equal(tvWatchPath(1399, 2, 4), '/watch/tv/1399/2/4')
  assert.deepEqual(parseWatchPath('/watch/tv/1399/2/4'), {
    type: 'tv',
    tmdbId: 1399,
    season: 2,
    episode: 4,
  })
  assert.deepEqual(parseWatchPath('/watch/tv/1399/12/123'), {
    type: 'tv',
    tmdbId: 1399,
    season: 12,
    episode: 123,
  })
})

test('distinguishes normal routes from malformed or invalid watch paths', () => {
  assert.equal(parseWatchPath('/'), null)
  assert.equal(parseWatchPath('/movies'), null)
  assert.deepEqual(parseWatchPath('/watch/movie/0'), { type: 'invalid' })
  assert.deepEqual(parseWatchPath('/watch/tv/1399/season/4'), { type: 'invalid' })
  assert.deepEqual(parseWatchPath('/watch/unknown/1'), { type: 'invalid' })
})

test('accepts a TV season identifier distinct from its parent series ID', () => {
  const metadata = {
    tmdbId: 1399,
    seasonNumber: 12,
    episodeNumber: 123,
    details: { id: 1399, name: 'Series' },
    season: {
      id: 987654,
      season_number: 12,
      episodes: [{ episode_number: 123 }],
    },
  }

  assert.equal(isValidTvWatchMetadata(metadata), true)
  assert.equal(isValidTvWatchMetadata({
    ...metadata,
    season: { ...metadata.season, season_number: 11 },
  }), false)
  assert.equal(isValidTvWatchMetadata({
    ...metadata,
    season: { ...metadata.season, episodes: [{ episode_number: 12 }] },
  }), false)
  assert.equal(isValidTvWatchMetadata({
    ...metadata,
    details: { ...metadata.details, id: 1400 },
  }), false)
})
