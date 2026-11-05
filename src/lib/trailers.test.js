import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canAutoplayHeroTrailer, preferredYouTubeTrailer } from './trailers.js'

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

test('does not autoplay when reduced motion or data saving is enabled', () => {
  assert.equal(canAutoplayHeroTrailer(), true)
  assert.equal(canAutoplayHeroTrailer({ prefersReducedMotion: true }), false)
  assert.equal(canAutoplayHeroTrailer({ saveData: true }), false)
})
