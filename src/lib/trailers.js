export function preferredYouTubeTrailer(videos) {
  if (!Array.isArray(videos)) return null
  const trailers = videos.filter(video => (
    video?.site === 'YouTube'
    && video.type === 'Trailer'
    && typeof video.key === 'string'
    && /^[\w-]{11}$/.test(video.key)
  ))
  trailers.sort((a, b) => Number(Boolean(b.official)) - Number(Boolean(a.official)))
  return trailers[0] || null
}

export function canAutoplayHeroTrailer({ prefersReducedMotion = false, saveData = false } = {}) {
  return !prefersReducedMotion && !saveData
}
