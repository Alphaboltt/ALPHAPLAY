import { api } from './api.js'

// Shared Netflix-style trailer helpers: picking the best playable trailer
// from a TMDB videos response, building its embed URL, and loading trailers
// lazily with a shared cache (used by the homepage hero billboard and by
// row-card hover previews).

export const HERO_TRAILER_DELAY_MS = 2800
export const HOVER_TRAILER_DELAY_MS = 700

const VIDEO_KEY_PATTERN = /^[\w-]{11}$/

function trailerRank(video) {
  // Lower is better: official trailers first, then any trailer, then
  // official teasers, then any teaser (Netflix falls back to teasers when
  // a title has no full trailer).
  if (video.type === 'Trailer') return video.official ? 0 : 1
  if (video.type === 'Teaser') return video.official ? 2 : 3
  return 4
}

export function pickBestTrailer(videos) {
  if (!Array.isArray(videos)) return null
  const candidates = videos.filter(video => (
    video?.site === 'YouTube'
    && (video.type === 'Trailer' || video.type === 'Teaser')
    && typeof video.key === 'string'
    && VIDEO_KEY_PATTERN.test(video.key)
  ))
  candidates.sort((a, b) => {
    const rankDifference = trailerRank(a) - trailerRank(b)
    if (rankDifference !== 0) return rankDifference
    const sizeDifference = (Number(b.size) || 0) - (Number(a.size) || 0)
    if (sizeDifference !== 0) return sizeDifference
    return String(b.published_at || '').localeCompare(String(a.published_at || ''))
  })
  return candidates[0] || null
}

export function buildTrailerEmbedUrl(videoKey, { autoplay = true, muted = true } = {}) {
  if (typeof videoKey !== 'string' || !VIDEO_KEY_PATTERN.test(videoKey)) return null
  const params = new URLSearchParams({
    autoplay: autoplay ? '1' : '0',
    mute: muted ? '1' : '0',
    controls: '0',
    enablejsapi: '1',
    fs: '0',
    iv_load_policy: '3',
    modestbranding: '1',
    playsinline: '1',
    rel: '0',
  })
  return `https://www.youtube-nocookie.com/embed/${videoKey}?${params.toString()}`
}

export function trailerCacheKey(mediaType, id) {
  return `${mediaType === 'tv' ? 'tv' : 'movie'}:${id}`
}

// Process-wide cache of resolved trailers. Values are the picked video
// object, or null once a title is known to have no playable trailer, so
// rows never re-request a title that already resolved.
export const sharedTrailerCache = new Map()
const inFlightTrailers = new Map()

function defaultVideosLoader(mediaType, id, options) {
  return mediaType === 'tv' ? api.tvVideos(id, options) : api.movieVideos(id, options)
}

export async function loadBestTrailer(mediaType, id, {
  signal,
  cache = sharedTrailerCache,
  videosLoader = defaultVideosLoader,
} = {}) {
  if (id === undefined || id === null || id === '') return null
  const key = trailerCacheKey(mediaType, id)
  if (cache.has(key)) return cache.get(key)
  if (inFlightTrailers.has(key)) return inFlightTrailers.get(key)

  const request = (async () => {
    try {
      const data = await videosLoader(mediaType === 'tv' ? 'tv' : 'movie', id, { signal })
      const video = pickBestTrailer(data?.results)
      cache.set(key, video)
      return video
    } catch (error) {
      if (error?.name === 'AbortError') throw error
      cache.set(key, null)
      return null
    } finally {
      inFlightTrailers.delete(key)
    }
  })()
  inFlightTrailers.set(key, request)
  return request
}

export function invalidateTrailer(mediaType, id, cache = sharedTrailerCache) {
  cache.set(trailerCacheKey(mediaType, id), null)
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
