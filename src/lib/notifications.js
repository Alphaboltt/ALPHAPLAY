// Notifications derived from real library data the app already has.
// There is no notifications backend: items come from Continue Watching /
// recently watched activity and My List, plus a welcome item for guests.
// Read state lives on this device in localStorage.

import { getContinueWatchingItems } from './continueWatching.js'

export const NOTIFICATIONS_READ_KEY = 'alphaplay-notifications-read'
const READ_STATE_CAP = 500
const MAX_PER_KIND = 5

function defaultStorage() {
  try {
    return globalThis.localStorage || null
  } catch {
    return null
  }
}

function resolveStorage(storage) {
  if (storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function') {
    return storage
  }
  return defaultStorage()
}

function timestampOf(item) {
  const value = item?.openedAt || item?.updatedAt || item?.addedAt || item?.createdAt || null
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function validLibraryItem(item) {
  return item
    && (item.mediaType === 'MOVIE' || item.mediaType === 'TV')
    && Number.isSafeInteger(item.tmdbId)
    && item.tmdbId >= 1
}

function continueNotification(item) {
  const title = item.title || 'Untitled'
  const timestamp = timestampOf(item)
  const episode = item.mediaType === 'TV' && item.seasonNumber && item.episodeNumber
    ? `Season ${item.seasonNumber} · Episode ${item.episodeNumber}`
    : null
  const progress = Number.isFinite(item.progress) && item.progress > 0 && item.progress < 100
    ? `${Math.round(item.progress)}% watched`
    : null
  const detail = [episode, progress].filter(Boolean).join(' · ')
  return {
    // The timestamp is part of the id so fresh activity on the same title
    // shows up as a new, unread notification.
    id: `continue:${item.mediaType}:${item.tmdbId}:${timestamp || ''}`,
    kind: 'continue',
    title: `Continue watching ${title}`,
    message: detail || 'Pick up where you left off.',
    timestamp,
    mediaType: item.mediaType,
    tmdbId: item.tmdbId,
    posterPath: item.posterPath || null,
    item,
  }
}

function watchlistNotification(item) {
  const title = item.title || 'Untitled'
  const timestamp = timestampOf(item)
  return {
    id: `watchlist:${item.mediaType}:${item.tmdbId}:${timestamp || ''}`,
    kind: 'watchlist',
    title: `${title} is in My List`,
    message: item.mediaType === 'TV'
      ? 'Saved series, ready when you are.'
      : 'Saved movie, ready when you are.',
    timestamp,
    mediaType: item.mediaType,
    tmdbId: item.tmdbId,
    posterPath: item.posterPath || null,
    item,
  }
}

export function deriveNotifications({ user = null, watchlist = [], recent = [], continueWatching } = {}) {
  const continueItems = (Array.isArray(continueWatching)
    ? continueWatching
    : getContinueWatchingItems(Array.isArray(recent) ? recent : []))
    .filter(validLibraryItem)
    .slice(0, MAX_PER_KIND)
    .map(continueNotification)

  const continueKeys = new Set(continueItems.map(item => `${item.mediaType}:${item.tmdbId}`))
  const listItems = (Array.isArray(watchlist) ? watchlist : [])
    .filter(validLibraryItem)
    .filter(item => !continueKeys.has(`${item.mediaType}:${item.tmdbId}`))
    .slice(0, MAX_PER_KIND)
    .map(watchlistNotification)

  const notifications = [...continueItems, ...listItems]
    .sort((first, second) => String(second.timestamp || '').localeCompare(String(first.timestamp || '')))

  if (!user) {
    notifications.push({
      id: 'welcome:guest',
      kind: 'welcome',
      title: 'Welcome to ALPHAPLAY',
      message: 'Sign in to sync My List and Continue Watching across your devices. Titles you save as a guest stay on this device until then.',
      timestamp: null,
      mediaType: null,
      tmdbId: null,
      posterPath: null,
      item: null,
    })
  }

  return notifications
}

export function loadNotificationReadState(storage) {
  const store = resolveStorage(storage)
  if (!store) return {}
  try {
    const parsed = JSON.parse(store.getItem(NOTIFICATIONS_READ_KEY) || '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const state = {}
    for (const [id, readAt] of Object.entries(parsed)) {
      if (typeof id === 'string' && id && typeof readAt === 'string' && !Number.isNaN(new Date(readAt).getTime())) {
        state[id] = readAt
      }
    }
    return state
  } catch {
    return {}
  }
}

export function saveNotificationReadState(state, storage) {
  const entries = Object.entries(state && typeof state === 'object' ? state : {})
    .filter(([id, readAt]) => id && typeof readAt === 'string')
    .sort((first, second) => second[1].localeCompare(first[1]))
    .slice(0, READ_STATE_CAP)
  const next = Object.fromEntries(entries)
  const store = resolveStorage(storage)
  if (store) {
    try {
      store.setItem(NOTIFICATIONS_READ_KEY, JSON.stringify(next))
    } catch {
      // Blocked/full storage: read state just will not persist.
    }
  }
  return next
}

export function markNotificationsRead(ids, storage, now = new Date()) {
  const readAt = (now instanceof Date ? now : new Date(now)).toISOString()
  const state = loadNotificationReadState(storage)
  for (const id of Array.isArray(ids) ? ids : [ids]) {
    if (typeof id === 'string' && id) state[id] = readAt
  }
  return saveNotificationReadState(state, storage)
}

export function markAllNotificationsRead(notifications, storage, now = new Date()) {
  return markNotificationsRead(
    (Array.isArray(notifications) ? notifications : []).map(item => item?.id),
    storage,
    now,
  )
}

export function isNotificationRead(notification, readState) {
  const id = typeof notification === 'string' ? notification : notification?.id
  return Boolean(id && readState && typeof readState === 'object' && readState[id])
}

export function countUnreadNotifications(notifications, readState) {
  if (!Array.isArray(notifications)) return 0
  return notifications.filter(item => item?.id && !isNotificationRead(item, readState)).length
}

export function formatNotificationTime(timestamp, now = new Date()) {
  if (!timestamp) return ''
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const diffMs = (now instanceof Date ? now : new Date(now)).getTime() - date.getTime()
  if (diffMs < 60_000) return 'Just now'
  const minutes = Math.floor(diffMs / 60_000)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}
