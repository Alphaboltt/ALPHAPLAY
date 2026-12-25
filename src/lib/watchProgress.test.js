import assert from 'node:assert/strict'
import { test } from 'node:test'
import { finishedWatchProgress, isFinished, resumeSeconds } from './watchProgress.js'

test('resume only unfinished progress past ten seconds', () => {
  assert.equal(resumeSeconds({ positionSeconds: 8, durationSeconds: 100 }), 0)
  assert.equal(resumeSeconds({ positionSeconds: 42.9, durationSeconds: 100 }), 42)
  assert.equal(resumeSeconds({ positionSeconds: 90, durationSeconds: 100 }), 0)
})

test('finished means at least ninety percent watched', () => {
  assert.equal(isFinished({ positionSeconds: 899, durationSeconds: 1000 }), false)
  assert.equal(isFinished({ positionSeconds: 900, durationSeconds: 1000 }), true)
  assert.deepEqual(finishedWatchProgress([
    { mediaType: 'MOVIE', tmdbId: 1, title: 'Unfinished', positionSeconds: 50, durationSeconds: 100 },
    { mediaType: 'MOVIE', tmdbId: 2, title: 'Finished', positionSeconds: 95, durationSeconds: 100 },
  ]).map(item => item.title), ['Finished'])
})
