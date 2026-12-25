import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  GUEST_WATCHLIST_CAP,
  GUEST_WATCHLIST_KEY,
  addGuestWatchlistEntry,
  isGuestWatchlistSaved,
  loadGuestWatchlist,
  mergeGuestWatchlist,
  normalizeGuestWatchlistEntry,
  removeGuestWatchlistEntry,
  saveGuestWatchlist,
} from './guestWatchlist.js'

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
    data,
  }
}

test('normalizes entries and rejects invalid ones', () => {
  assert.deepEqual(
    normalizeGuestWatchlistEntry({
      mediaType: 'movie', tmdbId: '42', title: '  Dune  ', poster_path: '/dune.jpg',
      addedAt: '2026-12-01T10:00:00Z',
    }),
    {
      mediaType: 'MOVIE', tmdbId: 42, title: 'Dune', posterPath: '/dune.jpg',
      addedAt: '2026-12-01T10:00:00.000Z',
    },
  )
  assert.equal(normalizeGuestWatchlistEntry({ mediaType: 'BOOK', tmdbId: 1 }), null)
  assert.equal(normalizeGuestWatchlistEntry({ mediaType: 'TV', tmdbId: 0 }), null)
  assert.equal(normalizeGuestWatchlistEntry(null), null)
  const tv = normalizeGuestWatchlistEntry({ media_type: 'tv', id: 7, name: 'Show' })
  assert.equal(tv.mediaType, 'TV')
  assert.equal(tv.title, 'Show')
  assert.equal(tv.posterPath, null)
  assert.ok(!Number.isNaN(new Date(tv.addedAt).getTime()))
})

test('load/save round-trip under the guest key, deduped and capped', () => {
  const storage = fakeStorage()
  const entries = Array.from({ length: GUEST_WATCHLIST_CAP + 5 }, (_, index) => ({
    mediaType: 'MOVIE', tmdbId: index + 1, title: `Movie ${index + 1}`,
  }))
  entries.push({ mediaType: 'MOVIE', tmdbId: 1, title: 'Duplicate' })
  const saved = saveGuestWatchlist(entries, storage)
  assert.equal(saved.length, GUEST_WATCHLIST_CAP)
  assert.equal(JSON.parse(storage.data.get(GUEST_WATCHLIST_KEY)).length, GUEST_WATCHLIST_CAP)
  const loaded = loadGuestWatchlist(storage)
  assert.equal(loaded.length, GUEST_WATCHLIST_CAP)
  assert.equal(loaded[0].title, 'Movie 1')
})

test('load tolerates corrupt or missing storage', () => {
  assert.deepEqual(loadGuestWatchlist(fakeStorage({ [GUEST_WATCHLIST_KEY]: 'not json' })), [])
  assert.deepEqual(loadGuestWatchlist(fakeStorage({ [GUEST_WATCHLIST_KEY]: '{"a":1}' })), [])
  assert.deepEqual(loadGuestWatchlist(fakeStorage()), [])
})

test('add prepends, dedupes keeping original addedAt, remove and isSaved work', () => {
  const storage = fakeStorage()
  addGuestWatchlistEntry(
    { mediaType: 'MOVIE', tmdbId: 1, title: 'One', addedAt: '2026-12-01T00:00:00Z' },
    storage,
  )
  addGuestWatchlistEntry({ mediaType: 'TV', tmdbId: 2, title: 'Two' }, storage)
  const readded = addGuestWatchlistEntry(
    { mediaType: 'MOVIE', tmdbId: 1, title: 'One (updated)', posterPath: '/one.jpg' },
    storage,
  )
  assert.equal(readded.addedAt, '2026-12-01T00:00:00.000Z')
  const list = loadGuestWatchlist(storage)
  assert.equal(list.length, 2)
  assert.equal(list[0].title, 'One (updated)')
  assert.equal(isGuestWatchlistSaved('MOVIE', 1, storage), true)
  assert.equal(isGuestWatchlistSaved(list, 'TV', 2), true)
  assert.equal(isGuestWatchlistSaved('TV', 99, storage), false)
  const afterRemove = removeGuestWatchlistEntry('MOVIE', 1, storage)
  assert.deepEqual(afterRemove.map(entry => entry.tmdbId), [2])
  assert.equal(isGuestWatchlistSaved('MOVIE', 1, storage), false)
})

test('merge adds missing entries, skips server duplicates, clears merged only', async () => {
  const storage = fakeStorage()
  saveGuestWatchlist([
    { mediaType: 'MOVIE', tmdbId: 1, title: 'Already there' },
    { mediaType: 'TV', tmdbId: 2, title: 'New show', posterPath: '/show.jpg' },
    { mediaType: 'MOVIE', tmdbId: 3, title: 'Will fail' },
  ], storage)
  const calls = []
  const result = await mergeGuestWatchlist({
    serverItems: [{ mediaType: 'MOVIE', tmdbId: 1, title: 'Already there' }],
    storage,
    addToServer: async item => {
      calls.push(item)
      if (item.tmdbId === 3) throw new Error('Server unavailable')
      return { id: `srv-${item.tmdbId}`, ...item, addedAt: '2026-12-25T00:00:00Z' }
    },
  })
  assert.deepEqual(calls.map(call => call.tmdbId), [2, 3])
  assert.deepEqual(calls[0], { mediaType: 'TV', tmdbId: 2, title: 'New show', posterPath: '/show.jpg' })
  assert.deepEqual(result.merged.map(entry => entry.tmdbId), [1, 2])
  assert.deepEqual(result.failed.map(entry => entry.tmdbId), [3])
  assert.deepEqual(result.savedItems.map(entry => entry.tmdbId), [2])
  // Only the failed entry remains on the device.
  assert.deepEqual(loadGuestWatchlist(storage).map(entry => entry.tmdbId), [3])
})

test('merge with an empty guest list is a no-op', async () => {
  const storage = fakeStorage()
  const result = await mergeGuestWatchlist({
    serverItems: [],
    storage,
    addToServer: async () => { throw new Error('should not be called') },
  })
  assert.deepEqual(result, { merged: [], failed: [], savedItems: [], remaining: [] })
})
