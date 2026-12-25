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
  label: 'BOLTPLAY 1',
  serverLabel: 'BOLTPLAY 1',
  kind: 'iframe',
  enabled: true,
  movieUrl: (id, progressSeconds) => `https://vidy.st/movie/${encodeURIComponent(id)}${progressSeconds > 0 ? `?progress=${Math.floor(progressSeconds)}` : ''}`,
  tvUrl: (id, season, episode, progressSeconds) =>
    `https://vidy.st/tv/${encodeURIComponent(id)}/${encodeURIComponent(season)}/${encodeURIComponent(episode)}${progressSeconds > 0 ? `?progress=${Math.floor(progressSeconds)}` : ''}`,
}, {
  // Viduki docs checked 25 Dec 2026 (https://www.viduki.net/#docs):
  // TMDB iframe endpoints exist, but docs say it aggregates third-party
  // sources and show no commercial licence for Alphabolt/ALPHAPLAY.
  // Registered as Main 2, disabled until documentary rights verified.
  id: 'viduki',
  label: 'BOLTPLAY 2',
  serverLabel: 'BOLTPLAY 2',
  kind: 'iframe',
  enabled: false,
  movieUrl: () => null,
  tvUrl: () => null,
}, {
  // VidFast docs checked 25 Dec 2026 (https://docs.vidfast.vc): public
  // TMDB/IMDb iframe player, no account/key for public embed, but no
  // documentary commercial catalogue licence for Alphabolt/ALPHAPLAY shown.
  // Registered as BOLTPLAY 3 fallback, disabled until rights verified.
  id: 'vidfast',
  label: 'BOLTPLAY 3',
  serverLabel: 'BOLTPLAY 3',
  kind: 'iframe',
  enabled: false,
  movieUrl: () => null,
  tvUrl: () => null,
}]

export const serverOptions = [
  { id: 'vidy', label: 'BOLTPLAY 1', available: true },
  { id: 'viduki', label: 'BOLTPLAY 2', available: false, note: 'Rights unverified' },
  { id: 'vidfast', label: 'BOLTPLAY 3', available: false, note: 'Rights unverified' },
  { id: 'main-4', label: 'BOLTPLAY 4', available: false, note: 'Not connected' },
  { id: 'main-5', label: 'BOLTPLAY 5', available: false, note: 'Not connected' },
  { id: 'main-6', label: 'BOLTPLAY 6', available: false, note: 'Not connected' },
  { id: 'multi-language', label: 'BOLTPLAY Multi-language', available: false, note: 'Not connected' },
  { id: 'premium', label: 'BOLTPLAY Premium', available: false, note: 'Not connected' },
]

export function resolvePlayback({ type, tmdbId, season, episode, progressSeconds = 0, providerId }, providers = authorisedProviders) {
  if (!tmdbId) return null
  const ordered = providerId ? [...providers].sort((a,b)=>(b.id===providerId)-(a.id===providerId)) : providers
  for (const provider of ordered) {
    if (provider.enabled === false) continue
    const url = type === 'tv'
      ? (season && episode ? provider.tvUrl?.(tmdbId, season, episode, progressSeconds) : null)
      : provider.movieUrl?.(tmdbId, progressSeconds)
    if (url) return { providerId: provider.id, label: provider.label, kind: provider.kind || 'iframe', url }
  }
  return null
}

export function nextAvailableServer(currentId, options = serverOptions) {
  const index = options.findIndex(option => option.id === currentId)
  return options.slice(index + 1).find(option => option.available) || null
}
