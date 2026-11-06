const YOUTUBE_QUALITY_PREFERENCE = [
  'hd1080',
  'highres',
  'hd2160',
  'hd1440',
  'hd720',
  'large',
  'medium',
  'small',
  'tiny',
]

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

export function preferredYouTubePlaybackQuality(availableLevels) {
  if (!Array.isArray(availableLevels)) return null
  return YOUTUBE_QUALITY_PREFERENCE.find(level => availableLevels.includes(level)) || null
}
