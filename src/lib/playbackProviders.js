// Provider-independent playback for ALPHAPLAY.
//
// Only providers Alphabolt is authorised to use belong in this registry.
// Add one by supplying its documentation, supported URL format and
// authorisation, e.g.:
//   { id: 'my-provider', label: 'My Provider', kind: 'iframe',
//     movieUrl: id => `https://provider.example/movie/${id}`,
//     tvUrl: (id, season, episode) => `https://provider.example/tv/${id}/${season}/${episode}` }
// Self-hosted sources use kind: 'file' with the same URL builders.
// No unverified provider is preconfigured, so playback falls back to
// trailers plus an honest no-provider state.
export const authorisedProviders = []

export function resolvePlayback({ type, tmdbId, season, episode }, providers = authorisedProviders) {
  for (const provider of providers) {
    const url = type === 'tv'
      ? provider.tvUrl?.(tmdbId, season, episode)
      : provider.movieUrl?.(tmdbId)
    if (url) return { providerId: provider.id, label: provider.label, kind: provider.kind || 'iframe', url }
  }
  return null
}
