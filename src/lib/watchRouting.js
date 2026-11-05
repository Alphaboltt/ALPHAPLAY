function positiveInteger(value) {
  if (!/^[1-9]\d*$/.test(value || '')) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : null
}

export function parseWatchPath(pathname) {
  if (!pathname.startsWith('/watch/')) return null

  const parts = pathname.split('/').filter(Boolean)
  if (parts[1] === 'movie' && parts.length === 3) {
    const tmdbId = positiveInteger(parts[2])
    return tmdbId ? { type: 'movie', tmdbId } : { type: 'invalid' }
  }
  if (parts[1] === 'tv' && parts.length === 5) {
    const tmdbId = positiveInteger(parts[2])
    const season = positiveInteger(parts[3])
    const episode = positiveInteger(parts[4])
    return tmdbId && season && episode
      ? { type: 'tv', tmdbId, season, episode }
      : { type: 'invalid' }
  }
  return { type: 'invalid' }
}

export function movieWatchPath(tmdbId) {
  return `/watch/movie/${encodeURIComponent(tmdbId)}`
}

export function tvWatchPath(tmdbId, season, episode) {
  return `/watch/tv/${encodeURIComponent(tmdbId)}/${encodeURIComponent(season)}/${encodeURIComponent(episode)}`
}

export function isValidTvWatchMetadata({ tmdbId, seasonNumber, episodeNumber, details, season }) {
  return details?.id === tmdbId
    && typeof details.name === 'string'
    && Number.isSafeInteger(season?.season_number)
    && season?.season_number === seasonNumber
    && Array.isArray(season.episodes)
    && season.episodes.some(item => Number.isSafeInteger(item.episode_number)
      && item.episode_number === episodeNumber)
}
