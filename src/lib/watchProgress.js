const STORAGE_KEY = 'alphaplay-watch-progress-v1'
export const FINISHED_RATIO = 0.9

export function progressKey({ mediaType, tmdbId, seasonNumber, episodeNumber }) {
  return mediaType === 'TV'
    ? `TV:${tmdbId}:${seasonNumber}:${episodeNumber}`
    : `MOVIE:${tmdbId}`
}

export function progressRatio(entry) {
  const position = Number(entry?.positionSeconds)
  const duration = Number(entry?.durationSeconds)
  if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0) return 0
  return Math.min(1, Math.max(0, position / duration))
}

export function isFinished(entry) {
  return entry?.completed === true || progressRatio(entry) >= FINISHED_RATIO
}

export function resumeSeconds(entry) {
  if (!entry || isFinished(entry)) return 0
  const position = Math.floor(Number(entry.positionSeconds) || 0)
  return position > 10 ? position : 0
}

function storage() {
  try { return globalThis.localStorage || null } catch { return null }
}

export function readWatchProgress() {
  try {
    const parsed = JSON.parse(storage()?.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.filter(entry => entry && entry.tmdbId) : []
  } catch { return [] }
}

function write(entries) {
  try { storage()?.setItem(STORAGE_KEY, JSON.stringify(entries.slice(0, 100))) } catch {}
  try { globalThis.dispatchEvent?.(new Event('alphaplay:watch-progress')) } catch {}
}

export function saveWatchProgress(entry) {
  const positionSeconds = Math.max(0, Number(entry.positionSeconds) || 0)
  const durationSeconds = Math.max(0, Number(entry.durationSeconds) || 0)
  if (!entry?.tmdbId || durationSeconds <= 0 || positionSeconds <= 0) return null
  const saved = {
    ...entry,
    positionSeconds,
    durationSeconds,
    completed: entry.completed === true || positionSeconds / durationSeconds >= FINISHED_RATIO,
    updatedAt: new Date().toISOString(),
  }
  const key = progressKey(saved)
  write([saved, ...readWatchProgress().filter(item => progressKey(item) !== key)])
  return saved
}

export function removeWatchProgress(mediaType, tmdbId) {
  write(readWatchProgress().filter(item => !(item.mediaType === mediaType && Number(item.tmdbId) === Number(tmdbId))))
}

export function findWatchProgress(route) {
  const wanted = progressKey({
    mediaType: route.type === 'tv' ? 'TV' : 'MOVIE',
    tmdbId: route.tmdbId,
    seasonNumber: route.season,
    episodeNumber: route.episode,
  })
  return readWatchProgress().find(entry => progressKey(entry) === wanted) || null
}

export function finishedWatchProgress(entries = readWatchProgress()) {
  const seen = new Set()
  return [...entries]
    .filter(isFinished)
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
    .filter(entry => {
      const key = `${entry.mediaType}:${entry.tmdbId}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}
