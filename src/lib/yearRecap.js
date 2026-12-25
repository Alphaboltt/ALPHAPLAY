// Real stats only, from the signed-in user's own library rows.
// RecentActivity: { mediaType, tmdbId, title, posterPath, seasonNumber,
// episodeNumber, openedAt } (one row per title/episode, openedAt refreshed
// on re-open, capped at 100). WatchlistEntry: { ..., addedAt }.
function inYear(value, year) {
  const date = new Date(value)
  return !Number.isNaN(date.getTime()) && date.getFullYear() === year
}

export function computeYearRecap({ recent = [], watchlist = [] } = {}, year = new Date().getFullYear()) {
  const activity = recent.filter(item => inYear(item.openedAt, year))
  const saved = watchlist.filter(item => inYear(item.addedAt, year))
  const titles = new Map()
  for (const item of activity) {
    const key = `${item.mediaType}:${item.tmdbId}`
    const entry = titles.get(key) || { ...item, opens: 0 }
    entry.opens += 1
    if (new Date(item.openedAt) > new Date(entry.openedAt)) entry.openedAt = item.openedAt
    titles.set(key, entry)
  }
  const unique = [...titles.values()]
  const sortedByOpen = [...activity].sort((a, b) => new Date(a.openedAt) - new Date(b.openedAt))
  const topTitle = [...unique].sort((a, b) => b.opens - a.opens || new Date(b.openedAt) - new Date(a.openedAt))[0] || null
  const months = new Set(activity.map(item => new Date(item.openedAt).getMonth()))
  const monthCounts = Array(12).fill(0)
  for (const item of activity) monthCounts[new Date(item.openedAt).getMonth()] += 1
  const busiestMonth = activity.length ? monthCounts.indexOf(Math.max(...monthCounts)) : null
  return {
    year,
    hasActivity: activity.length > 0 || saved.length > 0,
    titlesOpened: unique.length,
    moviesOpened: unique.filter(item => item.mediaType === 'MOVIE').length,
    showsOpened: unique.filter(item => item.mediaType === 'TV').length,
    episodesOpened: activity.filter(item => item.mediaType === 'TV' && item.episodeNumber).length,
    savedToList: saved.length,
    activeMonths: months.size,
    busiestMonth,
    topTitle,
    firstTitle: sortedByOpen[0] || null,
    latestTitle: sortedByOpen[sortedByOpen.length - 1] || null,
    posters: unique.filter(item => item.posterPath).slice(0, 5),
    capped: recent.length >= 100,
  }
}

export function recapShareText(recap) {
  const parts = [`My ${recap.year} on ALPHAPLAY`]
  if (recap.titlesOpened) parts.push(`${recap.titlesOpened} titles opened (${recap.moviesOpened} movies, ${recap.showsOpened} shows)`)
  if (recap.episodesOpened) parts.push(`${recap.episodesOpened} episodes`)
  if (recap.savedToList) parts.push(`${recap.savedToList} saved to My List`)
  if (recap.topTitle) parts.push(`Most opened: ${recap.topTitle.title}`)
  return parts.join(' · ')
}
