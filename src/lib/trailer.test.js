import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildTrailerEmbedUrl,
  invalidateTrailer,
  loadBestTrailer,
  pickBestTrailer,
} from './trailer.js'

const trailer = (overrides = {}) => ({
  site: 'YouTube',
  type: 'Trailer',
  key: 'abcdefghijk',
  official: true,
  ...overrides,
})

test('pickBestTrailer prefers an official trailer over teasers and unofficial trailers', () => {
  const official = trailer()
  assert.equal(pickBestTrailer([
    trailer({ type: 'Teaser', key: 'lmnopqrstuv' }),
    trailer({ key: 'zyxwvutsrqp', official: false }),
    official,
  ]), official)
})

test('pickBestTrailer falls back to a teaser when no trailer exists', () => {
  const teaser = trailer({ type: 'Teaser', key: 'lmnopqrstuv', official: false })
  assert.equal(pickBestTrailer([
    { site: 'Vimeo', type: 'Trailer', key: 'abcdefghijk', official: true },
    teaser,
  ]), teaser)
})

test('pickBestTrailer rejects unsafe keys and non-YouTube sources', () => {
  assert.equal(pickBestTrailer([trailer({ key: 'not-a-video-id' })]), null)
  assert.equal(pickBestTrailer([{ site: 'Vimeo', type: 'Trailer', key: 'abcdefghijk' }]), null)
  assert.equal(pickBestTrailer(null), null)
  assert.equal(pickBestTrailer([]), null)
})

test('buildTrailerEmbedUrl builds a muted autoplay nocookie embed and validates the key', () => {
  const url = buildTrailerEmbedUrl('abcdefghijk')
  assert.match(url, /^https:\/\/www\.youtube-nocookie\.com\/embed\/abcdefghijk\?/)
  assert.match(url, /autoplay=1/)
  assert.match(url, /mute=1/)
  assert.match(url, /enablejsapi=1/)
  assert.equal(buildTrailerEmbedUrl('bad key'), null)
})

test('loadBestTrailer caches results, including titles with no trailer', async () => {
  const cache = new Map()
  let calls = 0
  const loader = async () => {
    calls += 1
    return { results: [trailer()] }
  }
  const first = await loadBestTrailer('movie', 42, { cache, videosLoader: loader })
  const second = await loadBestTrailer('movie', 42, { cache, videosLoader: loader })
  assert.equal(first.key, 'abcdefghijk')
  assert.equal(second, first)
  assert.equal(calls, 1)

  const emptyLoader = async () => ({ results: [] })
  assert.equal(await loadBestTrailer('tv', 7, { cache, videosLoader: emptyLoader }), null)
  assert.equal(await loadBestTrailer('tv', 7, { cache, videosLoader: emptyLoader }), null)
  assert.equal(cache.get('tv:7'), null)
})

test('loadBestTrailer routes TV lookups to the TV loader path and caches failures as no trailer', async () => {
  const cache = new Map()
  const seen = []
  const loader = async mediaType => {
    seen.push(mediaType)
    throw new Error('offline')
  }
  assert.equal(await loadBestTrailer('tv', 99, { cache, videosLoader: loader }), null)
  assert.deepEqual(seen, ['tv'])
  assert.equal(cache.get('tv:99'), null)
})

test('invalidateTrailer marks a title as having no playable trailer', async () => {
  const cache = new Map()
  const loader = async () => ({ results: [trailer()] })
  await loadBestTrailer('movie', 5, { cache, videosLoader: loader })
  invalidateTrailer('movie', 5, cache)
  assert.equal(cache.get('movie:5'), null)
})
