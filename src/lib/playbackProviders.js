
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

  id: 'viduki',
  label: 'BOLTPLAY 2',
  serverLabel: 'BOLTPLAY 2',
  kind: 'iframe',
  enabled: true,
  movieUrl: (id) => `https://www.viduki.net/1/movie/${encodeURIComponent(id)}`,
   tvUrl: (id, season, episode, progressSeconds) =>
    `https://www.viduki.net/1/tv/${encodeURIComponent(id)}/${encodeURIComponent(season)}/${encodeURIComponent(episode)}`,
}, {
 
  id: 'vidfast',
  label: 'BOLTPLAY 3',
  serverLabel: 'BOLTPLAY 3',
  kind: 'iframe',
  enabled: true,
  movieUrl: (id) => `https://player.vidfast.vc/movie/${encodeURIComponent(id)}`,
   tvUrl: (id, season, episode, progressSeconds) =>
    `https://player.vidfast.vc/tv/${encodeURIComponent(id)}/${encodeURIComponent(season)}/${encodeURIComponent(episode)}`,
},]

export const serverOptions = [
  { id: 'vidy', label: 'BOLTPLAY 1', available: true },
  { id: 'viduki', label: 'BOLTPLAY 2', available: true },
  { id: 'vidfast', label: 'BOLTPLAY 3', available: true },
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
