// Provider-independent playback for ALPHAPLAY.
//
export const authorisedProviders = [{
  id: 'vidy',
  label: 'Vidy',
  kind: 'iframe',
  movieUrl: id => `https://vidy.st/movie/${encodeURIComponent(id)}`,
  tvUrl: (id, season, episode) =>
    `https://vidy.st/tv/${encodeURIComponent(id)}/${encodeURIComponent(season)}/${encodeURIComponent(episode)}`,
}]

export function resolvePlayback({ type, tmdbId, season, episode }, providers = authorisedProviders) {
  for (const provider of providers) {
    const url = type === 'tv'
      ? provider.tvUrl?.(tmdbId, season, episode)
      : provider.movieUrl?.(tmdbId)
    if (url) return { providerId: provider.id, label: provider.label, kind: provider.kind || 'iframe', url }
  }
  return null
}
