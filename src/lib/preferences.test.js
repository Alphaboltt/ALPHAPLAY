import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildDataExport,
  loadPreferences,
  normalizePreferences,
  savePreferences,
} from './preferences.js'

function memoryStorage() {
  const data = new Map()
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  }
}

test('preferences default and normalize invalid values', () => {
  assert.deepEqual(normalizePreferences(null), {
    notifications: true,
    autoplayTrailers: true,
    defaultLanguage: 'all',
  })
  assert.deepEqual(normalizePreferences({
    notifications: false,
    autoplayTrailers: 'yes',
    defaultLanguage: 'xx',
  }), {
    notifications: false,
    autoplayTrailers: true,
    defaultLanguage: 'all',
  })
})

test('preferences round-trip through storage', () => {
  const storage = memoryStorage()
  savePreferences({ notifications: false, autoplayTrailers: false, defaultLanguage: 'ko' }, storage)
  assert.deepEqual(loadPreferences(storage), {
    notifications: false,
    autoplayTrailers: false,
    defaultLanguage: 'ko',
  })
})

test('data export contains account, watchlist and recent activity only', () => {
  const result = buildDataExport({
    user: { email: 'a@example.com', createdAt: '2026-01-01', profile: { displayName: 'A' }, passwordHash: 'secret' },
    watchlist: [{ mediaType: 'MOVIE', tmdbId: 1, title: 'One', addedAt: '2026-01-02' }],
    recent: [{ mediaType: 'TV', tmdbId: 2, title: 'Two', seasonNumber: 1, episodeNumber: 3, openedAt: '2026-01-03' }],
    exportedAt: new Date('2026-12-25T00:00:00Z'),
  })
  assert.equal(result.account.email, 'a@example.com')
  assert.equal(JSON.stringify(result).includes('secret'), false)
  assert.equal(result.watchlist[0].title, 'One')
  assert.equal(result.recentActivity[0].episodeNumber, 3)
})
