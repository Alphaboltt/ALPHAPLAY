function openedAtTime(item) {
  const time = new Date(item?.openedAt || 0).getTime()
  return Number.isNaN(time) ? 0 : time
}

export function getContinueWatchingItems(recent = []) {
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
    items.push(item)
  }

  return items
}
