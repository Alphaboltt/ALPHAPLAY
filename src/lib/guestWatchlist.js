// Guest (signed-out) watchlist, stored on this device only.
// Entries mirror the server watchlist shape so they can merge into a
// signed-in account later: { mediaType: 'MOVIE' | 'TV', tmdbId, title,
// posterPath, addedAt }.

export const GUEST_WATCHLIST_KEY = 'alphaplay-guest-watchlist'
export const GUEST_WATCHLIST_CAP = 200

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

export function guestWatchlistKey(mediaType, tmdbId) {
  return `${String(mediaType || '').toUpperCase()}:${Number(tmdbId)}`
}

function normalizeAddedAt(value) {
  if (value !== undefined && value !== null && value !== '') {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return date.toISOString()
  }
  return new Date().toISOString()
}

export function normalizeGuestWatchlistEntry(entry) {
  if (!entry || typeof entry !== 'object') return null
  const rawType = String(entry.mediaType || entry.media_type || '').toUpperCase()
  const mediaType = rawType === 'TV' ? 'TV' : rawType === 'MOVIE' ? 'MOVIE' : null
  if (!mediaType) return null
  const tmdbId = Number(entry.tmdbId ?? entry.id)
  if (!Number.isSafeInteger(tmdbId) || tmdbId < 1) return null
  const title = String(entry.title || entry.name || '').trim() || 'Untitled'
  const posterPath = entry.posterPath ?? entry.poster_path ?? null
  return {
    mediaType,
    tmdbId,
    title,
    posterPath: typeof posterPath === 'string' && posterPath ? posterPath : null,
    addedAt: normalizeAddedAt(entry.addedAt ?? entry.createdAt),
  }
}

export function normalizeGuestWatchlist(entries) {
  if (!Array.isArray(entries)) return []
  const seen = new Set()
  const normalized = []
  for (const entry of entries) {
    const item = normalizeGuestWatchlistEntry(entry)
    if (!item) continue
    const key = guestWatchlistKey(item.mediaType, item.tmdbId)
    if (seen.has(key)) continue
    seen.add(key)
    normalized.push(item)
    if (normalized.length >= GUEST_WATCHLIST_CAP) break
  }
  return normalized
}

export function loadGuestWatchlist(storage) {
  const store = resolveStorage(storage)
  if (!store) return []
  try {
    const raw = store.getItem(GUEST_WATCHLIST_KEY)
    if (!raw) return []
    return normalizeGuestWatchlist(JSON.parse(raw))
  } catch {
    return []
  }
}

export function saveGuestWatchlist(entries, storage) {
  const normalized = normalizeGuestWatchlist(entries)
  const store = resolveStorage(storage)
  if (store) {
    try {
      store.setItem(GUEST_WATCHLIST_KEY, JSON.stringify(normalized))
    } catch {
      // Storage can be full or blocked; callers still get the normalized list.
    }
  }
  return normalized
}

export function addGuestWatchlistEntry(entry, storage) {
  const item = normalizeGuestWatchlistEntry(entry)
  if (!item) throw new Error('This title could not be saved to My List.')
  const current = loadGuestWatchlist(storage)
  const key = guestWatchlistKey(item.mediaType, item.tmdbId)
  const existing = current.find(candidate => guestWatchlistKey(candidate.mediaType, candidate.tmdbId) === key)
  // Re-saving an existing title refreshes its details but keeps the
  // original addedAt, so it does not look newly added.
  const saved = existing && entry.addedAt === undefined && entry.createdAt === undefined
    ? { ...item, addedAt: existing.addedAt }
    : item
  const next = saveGuestWatchlist(
    [saved, ...current.filter(candidate => guestWatchlistKey(candidate.mediaType, candidate.tmdbId) !== key)],
    storage,
  )
  return next.find(candidate => guestWatchlistKey(candidate.mediaType, candidate.tmdbId) === key) || saved
}

export function removeGuestWatchlistEntry(mediaType, tmdbId, storage) {
  const key = guestWatchlistKey(mediaType, tmdbId)
  const next = loadGuestWatchlist(storage)
    .filter(entry => guestWatchlistKey(entry.mediaType, entry.tmdbId) !== key)
  return saveGuestWatchlist(next, storage)
}

// Accepts either isGuestWatchlistSaved(mediaType, tmdbId, storage?) reading
// from storage, or isGuestWatchlistSaved(entries, mediaType, tmdbId).
export function isGuestWatchlistSaved(first, second, third) {
  if (Array.isArray(first)) {
    const key = guestWatchlistKey(second, third)
    return normalizeGuestWatchlist(first)
      .some(entry => guestWatchlistKey(entry.mediaType, entry.tmdbId) === key)
  }
  const key = guestWatchlistKey(first, second)
  return loadGuestWatchlist(third)
    .some(entry => guestWatchlistKey(entry.mediaType, entry.tmdbId) === key)
}

export function clearGuestWatchlist(storage) {
  const store = resolveStorage(storage)
  if (store) {
    try {
      store.removeItem(GUEST_WATCHLIST_KEY)
    } catch {
      // Nothing else to do if storage is blocked.
    }
  }
  return []
}

// Merge the on-device guest list into a signed-in account. Entries already
// on the server and entries the API accepts are removed from local storage;
// entries that fail stay local so nothing is lost.
// addToServer receives { mediaType, tmdbId, title, posterPath } and should
// resolve with the saved server item.
export async function mergeGuestWatchlist({ serverItems = [], addToServer, storage } = {}) {
  const guestEntries = loadGuestWatchlist(storage)
  if (!guestEntries.length) {
    return { merged: [], failed: [], savedItems: [], remaining: [] }
  }
  const serverKeys = new Set(
    (Array.isArray(serverItems) ? serverItems : [])
      .map(item => guestWatchlistKey(item?.mediaType, item?.tmdbId)),
  )
  const merged = []
  const failed = []
  const savedItems = []
  for (const entry of guestEntries) {
    const key = guestWatchlistKey(entry.mediaType, entry.tmdbId)
    if (serverKeys.has(key)) {
      merged.push(entry)
      continue
    }
    try {
      const saved = await addToServer({
        mediaType: entry.mediaType,
        tmdbId: entry.tmdbId,
        title: entry.title,
        posterPath: entry.posterPath,
      })
      merged.push(entry)
      if (saved) savedItems.push(saved)
      serverKeys.add(key)
    } catch {
      failed.push(entry)
    }
  }
  const remaining = saveGuestWatchlist(failed, storage)
  return { merged, failed, savedItems, remaining }
}
