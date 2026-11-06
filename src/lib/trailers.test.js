import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  canAutoplayHeroTrailer,
  preferredYouTubePlaybackQuality,
  preferredYouTubeTrailer,
  readTrailerMuted,
  TRAILER_SOUND_PREFERENCE_KEY,
  writeTrailerMuted,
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

test('does not autoplay when reduced motion or data saving is enabled', () => {
  assert.equal(canAutoplayHeroTrailer(), true)
  assert.equal(canAutoplayHeroTrailer({ prefersReducedMotion: true }), false)
  assert.equal(canAutoplayHeroTrailer({ saveData: true }), false)
})

test('prefers 1080p when available and falls back to the best available YouTube quality', () => {
  assert.equal(preferredYouTubePlaybackQuality(['hd1080', 'hd720', 'large']), 'hd1080')
  assert.equal(preferredYouTubePlaybackQuality(['hd720', 'large']), 'hd720')
  assert.equal(preferredYouTubePlaybackQuality(['medium', 'small']), 'medium')
  assert.equal(preferredYouTubePlaybackQuality([]), null)
  assert.equal(preferredYouTubePlaybackQuality(null), null)
})

test('persists trailer mute only as a separate explicit preference', () => {
  const values = new Map()
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }

  assert.equal(readTrailerMuted(storage), false)
  writeTrailerMuted(true, storage)
  assert.equal(values.get(TRAILER_SOUND_PREFERENCE_KEY), 'muted')
  assert.equal(readTrailerMuted(storage), true)
  writeTrailerMuted(false, storage)
  assert.equal(readTrailerMuted(storage), false)
})
