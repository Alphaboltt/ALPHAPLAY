import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  preferredYouTubePlaybackQuality,
  preferredYouTubeTrailer,
} from './trailers.js'

test('prefers official YouTube trailers and rejects non-trailer or unsafe video IDs', () => {
  const trailer = { site: 'YouTube', type: 'Trailer', key: 'abcdefghijk', official: true }
  assert.equal(preferredYouTubeTrailer([
    { site: 'Vimeo', type: 'Trailer', key: 'abcdefghijk', official: true },
    { site: 'YouTube', type: 'Teaser', key: 'lmnopqrstuv', official: true },
    { site: 'YouTube', type: 'Trailer', key: 'not-a-video-id', official: true },
    { site: 'YouTube', type: 'Trailer', key: 'zyxwvutsrqp', official: false },
    trailer,
  ]), trailer)
})

test('uses an available YouTube trailer when the result is not marked official', () => {
  const trailer = { site: 'YouTube', type: 'Trailer', key: 'abcdefghijk', official: false }
  assert.equal(preferredYouTubeTrailer([trailer]), trailer)
})

test('prefers 1080p when available and falls back to the best available YouTube quality', () => {
  assert.equal(preferredYouTubePlaybackQuality(['hd1080', 'hd720', 'large']), 'hd1080')
  assert.equal(preferredYouTubePlaybackQuality(['hd720', 'large']), 'hd720')
  assert.equal(preferredYouTubePlaybackQuality(['medium', 'small']), 'medium')
  assert.equal(preferredYouTubePlaybackQuality([]), null)
  assert.equal(preferredYouTubePlaybackQuality(null), null)
})
