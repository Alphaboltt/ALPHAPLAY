// Catalogue quality helpers: beat the reference site's duplicate titles
// and unreleased titles presented as playable.

export function mediaKey(item, fallbackType = 'movie') {
  const type = item?.media_type || fallbackType
  return `${type}:${item?.id}`
}

export function dedupeMedia(items, fallbackType = 'movie') {
  const seen = new Set()
  const out = []
  for (const item of items || []) {
    if (!item || item.id === undefined || item.id === null) continue
    const key = mediaKey(item, fallbackType)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out
}

export function releaseDateOf(item) {
  return item?.release_date || item?.first_air_date || ''
}

// A title is "coming soon" when TMDB gives a future release/air date.
// Unknown dates are treated as released so catalogue entries without
// dates are never hidden.
export function isComingSoon(item, today = new Date()) {
  const date = releaseDateOf(item)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const todayIso = today.toISOString().slice(0, 10)
  return date > todayIso
}

export function releasedOnly(items, today = new Date()) {
  return (items || []).filter(item => !isComingSoon(item, today))
}

export function cleanRow(items, fallbackType = 'movie', today = new Date()) {
  return releasedOnly(dedupeMedia(items, fallbackType), today)
}
