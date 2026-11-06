import assert from 'node:assert/strict'
import { test } from 'node:test'
import { requestAudibleTrailerPlayback } from './trailerAudio.js'

test('requests YouTube trailer playback unmuted without a muted fallback', () => {
  const calls = []
  const muted = requestAudibleTrailerPlayback({
    unMute: () => calls.push('unmute'),
    playVideo: () => calls.push('play'),
    mute: () => calls.push('mute'),
    isMuted: () => false,
  })

  assert.deepEqual(calls, ['unmute', 'play'])
  assert.equal(muted, false)
})

test('reports when the player remains muted after requesting audible playback', () => {
  const muted = requestAudibleTrailerPlayback({
    unMute() {},
    playVideo() {},
    isMuted: () => true,
  })

  assert.equal(muted, true)
})

test('propagates browser playback rejection without pretending audio started', () => {
  const failure = new Error('autoplay blocked')
  const player = {
    unMute() {},
    playVideo() { throw failure },
  }

  assert.throws(() => requestAudibleTrailerPlayback(player), error => error === failure)
})
