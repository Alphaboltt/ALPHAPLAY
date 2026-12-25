function openedAtTime(item) {
  const time = new Date(item?.openedAt || 0).getTime()
  return Number.isNaN(time) ? 0 : time
}

export function getContinueWatchingItems(recent = [], progress = []) {
  const progressByKey = new Map(progress.map(item => [`${item.mediaType}:${item.tmdbId}:${item.seasonNumber || ''}:${item.episodeNumber || ''}`, item]))
  const localOnly = progress.filter(item => !recent.some(row => row.mediaType === item.mediaType && row.tmdbId === item.tmdbId && (row.seasonNumber || null) === (item.seasonNumber || null) && (row.episodeNumber || null) === (item.episodeNumber || null)))
  recent = [...recent, ...localOnly.map(item => ({ ...item, openedAt: item.updatedAt }))]
  const latestFirst = [...recent].sort((first, second) => openedAtTime(second) - openedAtTime(first))
  const seen = new Set()
  const items = []

  for (const item of latestFirst) {
    if (!item || (item.mediaType !== 'MOVIE' && item.mediaType !== 'TV')) continue
    if (!Number.isSafeInteger(item.tmdbId) || item.tmdbId < 1) continue
    if (item.mediaType === 'TV' && (
      !Number.isSafeInteger(item.seasonNumber)
      || item.seasonNumber < 1
      || !Number.isSafeInteger(item.episodeNumber)
      || item.episodeNumber < 1
    )) continue

    const key = `${item.mediaType}:${item.tmdbId}`
    if (seen.has(key)) continue
    seen.add(key)
    const saved = progressByKey.get(`${item.mediaType}:${item.tmdbId}:${item.seasonNumber || ''}:${item.episodeNumber || ''}`)
    const merged = saved ? { ...item, ...saved, title: item.title || saved.title, posterPath: item.posterPath || saved.posterPath } : item
    const ratio = merged.durationSeconds > 0 ? merged.positionSeconds / merged.durationSeconds : 0
    if (merged.completed || ratio >= 0.9) continue
    items.push({ ...merged, progress: ratio > 0 ? Math.round(ratio * 100) : merged.progress })
  }

  return items
}
