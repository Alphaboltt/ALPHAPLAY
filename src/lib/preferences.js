// Device-local ALPHAPLAY preferences. These live in localStorage on this
// device only; account data (profile, watchlist, recent activity) is what
// syncs across devices through the library API.
export const PREFERENCES_KEY = 'alphaplay-preferences'

export const DEFAULT_PREFERENCES = {
  notifications: true,
  autoplayTrailers: true,
  defaultLanguage: 'all',
}

const LANGUAGES = new Set(['all', 'en', 'fr', 'es', 'hi', 'ja', 'ko', 'ar', 'pt', 'de', 'it', 'zh'])

export function normalizePreferences(value) {
  const input = value && typeof value === 'object' ? value : {}
  return {
    notifications: typeof input.notifications === 'boolean'
      ? input.notifications
      : DEFAULT_PREFERENCES.notifications,
    autoplayTrailers: typeof input.autoplayTrailers === 'boolean'
      ? input.autoplayTrailers
      : DEFAULT_PREFERENCES.autoplayTrailers,
    defaultLanguage: LANGUAGES.has(input.defaultLanguage)
      ? input.defaultLanguage
      : DEFAULT_PREFERENCES.defaultLanguage,
  }
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}

export function loadPreferences(storage = defaultStorage()) {
  if (!storage) return { ...DEFAULT_PREFERENCES }
  try {
    return normalizePreferences(JSON.parse(storage.getItem(PREFERENCES_KEY) || 'null'))
  } catch {
    return { ...DEFAULT_PREFERENCES }
  }
}

export function savePreferences(preferences, storage = defaultStorage()) {
  const normalized = normalizePreferences(preferences)
  if (storage) {
    try {
      storage.setItem(PREFERENCES_KEY, JSON.stringify(normalized))
    } catch {
      // Storage can be unavailable (private mode); preferences just
      // will not persist on this device.
    }
  }
  return normalized
}

export function buildDataExport({ user, watchlist = [], recent = [], exportedAt = new Date() }) {
  return {
    exportedAt: exportedAt.toISOString(),
    account: user
      ? {
        email: user.email || null,
        displayName: user.profile?.displayName || null,
        memberSince: user.createdAt || null,
      }
      : null,
    watchlist: watchlist.map(item => ({
      mediaType: item.mediaType,
      tmdbId: item.tmdbId,
      title: item.title,
      addedAt: item.addedAt || null,
    })),
    recentActivity: recent.map(item => ({
      mediaType: item.mediaType,
      tmdbId: item.tmdbId,
      title: item.title,
      seasonNumber: item.seasonNumber ?? null,
      episodeNumber: item.episodeNumber ?? null,
      openedAt: item.openedAt || null,
    })),
  }
}
