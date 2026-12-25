import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authorisedProviders, resolvePlayback } from './playbackProviders.js'

test('Vidy integration present but public activation disabled pending rights', () => {
  const vidy = authorisedProviders.find(p => p.id === 'vidy')
  assert.ok(vidy)
  assert.equal(vidy.enabled, false)
  assert.equal(vidy.movieUrl(550), 'https://vidy.st/movie/550')
  assert.equal(vidy.tvUrl(1399, 2, 3), 'https://vidy.st/tv/1399/2/3')
  assert.equal(resolvePlayback({ type: 'movie', tmdbId: 550 }), null)
  assert.equal(resolvePlayback({ type: 'tv', tmdbId: 1399, season: 2, episode: 3 }), null)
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

test('Vidy playback fails closed when no provider set is enabled', () => {
  assert.equal(resolvePlayback({ type: 'movie', tmdbId: 550 }, []), null)
})

test('Vidy resolves when the server flag activates a provider copy', () => {
  const enabledProviders = authorisedProviders.map(provider => ({ ...provider, enabled: true }))
  assert.equal(
    resolvePlayback({ type: 'movie', tmdbId: 550 }, enabledProviders).url,
    'https://vidy.st/movie/550',
  )
})
