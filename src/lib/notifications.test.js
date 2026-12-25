import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  NOTIFICATIONS_READ_KEY,
  countUnreadNotifications,
  deriveNotifications,
  formatNotificationTime,
  isNotificationRead,
  loadNotificationReadState,
  markAllNotificationsRead,
  markNotificationsRead,
} from './notifications.js'

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key),
    data,
  }
}

const watchlist = [
  { mediaType: 'MOVIE', tmdbId: 1, title: 'Dune', posterPath: '/dune.jpg', addedAt: '2026-12-24T10:00:00Z' },
  { mediaType: 'TV', tmdbId: 2, title: 'Severance', posterPath: null, addedAt: '2026-12-23T10:00:00Z' },
]
const recent = [
  {
    mediaType: 'TV', tmdbId: 3, title: 'Slow Horses', posterPath: '/horses.jpg',
    seasonNumber: 2, episodeNumber: 4, openedAt: '2026-12-25T09:00:00Z',
  },
]

test('guest gets continue, watchlist and welcome notifications from real data', () => {
  const notifications = deriveNotifications({ user: null, watchlist, recent })
  assert.deepEqual(notifications.map(item => item.kind), ['continue', 'watchlist', 'watchlist', 'welcome'])
  assert.equal(notifications[0].title, 'Continue watching Slow Horses')
  assert.match(notifications[0].message, /Season 2 · Episode 4/)
  assert.equal(notifications[1].title, 'Dune is in My List')
  assert.equal(notifications[3].id, 'welcome:guest')
  assert.match(notifications[3].message, /Sign in/)
})

test('signed-in user with no library data gets no notifications (empty state)', () => {
  assert.deepEqual(deriveNotifications({ user: { id: 'u1' }, watchlist: [], recent: [] }), [])
})

test('explicit continueWatching prop wins and duplicates with watchlist are dropped', () => {
  const notifications = deriveNotifications({
    user: { id: 'u1' },
    watchlist,
    recent,
    continueWatching: [
      { mediaType: 'MOVIE', tmdbId: 1, title: 'Dune', progress: 40, openedAt: '2026-12-25T08:00:00Z' },
    ],
  })
  assert.deepEqual(notifications.map(item => item.id), [
    'continue:MOVIE:1:2026-12-25T08:00:00.000Z',
    'watchlist:TV:2:2026-12-23T10:00:00.000Z',
  ])
  assert.match(notifications[0].message, /40% watched/)
})

test('invalid entries are ignored and each kind is capped', () => {
  const many = Array.from({ length: 9 }, (_, index) => ({
    mediaType: 'MOVIE', tmdbId: index + 1, title: `Movie ${index + 1}`,
    addedAt: '2026-12-20T00:00:00Z',
  }))
  const notifications = deriveNotifications({
    user: { id: 'u1' },
    watchlist: [...many, { mediaType: 'BOOK', tmdbId: 99, title: 'Nope' }, null],
    recent: [],
    continueWatching: [],
  })
  assert.equal(notifications.length, 5)
})

test('read state persists ids with timestamps and unread count tracks it', () => {
  const storage = fakeStorage()
  const notifications = deriveNotifications({ user: null, watchlist, recent })
  assert.equal(countUnreadNotifications(notifications, loadNotificationReadState(storage)), 4)

  const state = markNotificationsRead([notifications[0].id], storage, new Date('2026-12-25T12:00:00Z'))
  assert.equal(state[notifications[0].id], '2026-12-25T12:00:00.000Z')
  assert.equal(isNotificationRead(notifications[0], state), true)
  assert.equal(countUnreadNotifications(notifications, loadNotificationReadState(storage)), 3)
  assert.ok(storage.data.has(NOTIFICATIONS_READ_KEY))

  const allRead = markAllNotificationsRead(notifications, storage, new Date('2026-12-25T13:00:00Z'))
  assert.equal(countUnreadNotifications(notifications, allRead), 0)
})

test('read state tolerates corrupt storage', () => {
  assert.deepEqual(loadNotificationReadState(fakeStorage({ [NOTIFICATIONS_READ_KEY]: 'nope' })), {})
  assert.deepEqual(loadNotificationReadState(fakeStorage({ [NOTIFICATIONS_READ_KEY]: '[1,2]' })), {})
  assert.deepEqual(
    loadNotificationReadState(fakeStorage({
      [NOTIFICATIONS_READ_KEY]: JSON.stringify({ good: '2026-12-25T00:00:00Z', bad: 42 }),
    })),
    { good: '2026-12-25T00:00:00Z' },
  )
})

test('formatNotificationTime gives short relative labels', () => {
  const now = new Date('2026-12-25T12:00:00Z')
  assert.equal(formatNotificationTime(null, now), '')
  assert.equal(formatNotificationTime('2026-12-25T11:59:30Z', now), 'Just now')
  assert.equal(formatNotificationTime('2026-12-25T11:30:00Z', now), '30m ago')
  assert.equal(formatNotificationTime('2026-12-25T09:00:00Z', now), '3h ago')
  assert.equal(formatNotificationTime('2026-12-23T12:00:00Z', now), '2d ago')
})
