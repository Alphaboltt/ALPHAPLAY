import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authorisedProviders, resolvePlayback } from './playbackProviders.js'

test('Vidy integration present and enabled by owner; server gate controls public activation', () => {
  const vidy = authorisedProviders.find(p => p.id === 'vidy')
  assert.ok(vidy)
  assert.equal(vidy.enabled, true)
  assert.equal(vidy.movieUrl(550), 'https://vidy.st/movie/550')
  assert.equal(vidy.tvUrl(1399, 2, 3), 'https://vidy.st/tv/1399/2/3')
  assert.equal(resolvePlayback({ type: 'movie', tmdbId: 550 }).url, 'https://vidy.st/movie/550')
  assert.equal(resolvePlayback({ type: 'tv', tmdbId: 1399, season: 2, episode: 3 }).url, 'https://vidy.st/tv/1399/2/3')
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
