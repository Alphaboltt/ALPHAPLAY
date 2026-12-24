import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authorisedProviders, resolvePlayback } from './playbackProviders.js'

test('no unverified provider is preconfigured', () => {
  assert.deepEqual(authorisedProviders, [])
  assert.equal(resolvePlayback({ type: 'movie', tmdbId: 550 }), null)
})

test('an authorised provider adapter resolves movie and episode URLs', () => {
  const providers = [{
    id: 'example',
    label: 'Example',
    kind: 'iframe',
    movieUrl: id => `https://provider.example/movie/${id}`,
    tvUrl: (id, s, e) => `https://provider.example/tv/${id}/${s}/${e}`,
  }]
  assert.equal(
    resolvePlayback({ type: 'movie', tmdbId: 550 }, providers).url,
    'https://provider.example/movie/550',
  )
  assert.equal(
    resolvePlayback({ type: 'tv', tmdbId: 1399, season: 2, episode: 3 }, providers).url,
    'https://provider.example/tv/1399/2/3',
  )
})
