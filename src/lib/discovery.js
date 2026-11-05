const GENRES = {
  12: 'Adventure',
  14: 'Fantasy',
  16: 'Animation',
  18: 'Drama',
  27: 'Horror',
  28: 'Action',
  35: 'Comedy',
  36: 'History',
  37: 'Western',
  53: 'Thriller',
  80: 'Crime',
  99: 'Documentary',
  878: 'Science fiction',
  9648: 'Mystery',
  10402: 'Music',
  10749: 'Romance',
  10751: 'Family',
  10752: 'War',
  10759: 'Action & adventure',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-fi & fantasy',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'War & politics',
  10770: 'TV movie',
}

function getReleaseDate(item, type) {
  return type === 'tv' ? item.first_air_date : item.release_date
}

export function getYearOptions(firstYear = 1870, currentYear = new Date().getFullYear()) {
  return Array.from(
    { length: Math.max(0, currentYear - firstYear + 1) },
    (_, index) => String(currentYear - index),
  )
}

export function getDiscoveryOptions(items, type) {
  const genreIds = new Set()
  const years = new Set()

  items.forEach(item => {
    item.genre_ids?.forEach(id => genreIds.add(Number(id)))
    const year = getReleaseDate(item, type)?.slice(0, 4)
    if (year) years.add(year)
  })

  return {
    genres: [...genreIds]
      .filter(id => GENRES[id])
      .map(id => ({ id: String(id), name: GENRES[id] }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    years: [...years].sort((a, b) => b.localeCompare(a)),
  }
}

export function filterMediaItems(items, type, filters) {
  const filtered = items.filter(item => {
    const year = getReleaseDate(item, type)?.slice(0, 4)
    const matchesGenre = filters.genre === 'all'
      || item.genre_ids?.some(id => String(id) === filters.genre)
    const matchesYear = filters.year === 'all' || year === filters.year
    return matchesGenre && matchesYear
  })

  if (filters.sort === 'rating') {
    return filtered.sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0))
  }
  if (filters.sort === 'title') {
    return filtered.sort((a, b) => (
      (type === 'tv' ? a.name : a.title).localeCompare(type === 'tv' ? b.name : b.title)
    ))
  }
  if (filters.sort === 'tmdbId') {
    return filtered.sort((a, b) => (a.tmdbId || a.id) - (b.tmdbId || b.id))
  }
  if (filters.sort === 'newest') {
    return filtered.sort((a, b) => (
      (getReleaseDate(b, type) || '').localeCompare(getReleaseDate(a, type) || '')
    ))
  }
  if (filters.sort === 'displayOrder') {
    return filtered.sort((a, b) => (
      (a.displayOrder ?? Number.MAX_SAFE_INTEGER) - (b.displayOrder ?? Number.MAX_SAFE_INTEGER)
    ))
  }
  return filtered.sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
}
