// Provider-independent playback for ALPHAPLAY.
//
// Vidy integration (added 25 Dec 2026, commit 1f0edfb) is kept in the
// registry but DISABLED for public activation until commercial embedding
// rights are verified with documentary authorisation naming Alphabolt /
// ALPHAPLAY, catalogue covered, territory and term. Flip `enabled` to
// true only after that verification. While disabled, playback falls
// back to trailers plus the honest no-provider state.
export const authorisedProviders = [{
  id: 'vidy',
  label: 'Vidy',
  kind: 'iframe',
  enabled: true,
  movieUrl: (id, progressSeconds) => `https://vidy.st/movie/${encodeURIComponent(id)}${progressSeconds > 0 ? `?progress=${Math.floor(progressSeconds)}` : ''}`,
  tvUrl: (id, season, episode, progressSeconds) =>
    `https://vidy.st/tv/${encodeURIComponent(id)}/${encodeURIComponent(season)}/${encodeURIComponent(episode)}${progressSeconds > 0 ? `?progress=${Math.floor(progressSeconds)}` : ''}`,
}]

export function resolvePlayback({ type, tmdbId, season, episode, progressSeconds = 0 }, providers = authorisedProviders) {
  if (!tmdbId) return null
  for (const provider of providers) {
    if (provider.enabled === false) continue
    const url = type === 'tv'
      ? (season && episode ? provider.tvUrl?.(tmdbId, season, episode, progressSeconds) : null)
      : provider.movieUrl?.(tmdbId, progressSeconds)
    if (url) return { providerId: provider.id, label: provider.label, kind: provider.kind || 'iframe', url }
  }
  return null
}
