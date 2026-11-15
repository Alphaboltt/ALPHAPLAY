import { useEffect, useRef, useState } from 'react'
import { HOVER_TRAILER_DELAY_MS, invalidateTrailer, loadBestTrailer, prefersReducedMotion } from '../lib/trailer.js'

// Netflix-style card hover preview: after a short dwell the card's trailer
// is fetched lazily (shared cache, so each title is only requested once)
// and played muted over the backdrop. Leaving the card stops it instantly.
export function useHoverTrailerPreview({ mediaType, id, enabled = true }) {
  const [previewVideo, setPreviewVideo] = useState(null)
  const hoverRef = useRef(false)
  const timerRef = useRef(null)

  useEffect(() => {
    hoverRef.current = false
    setPreviewVideo(null)
    if (timerRef.current) window.clearTimeout(timerRef.current)
    return () => {
      hoverRef.current = false
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [mediaType, id])

  function handleMouseEnter() {
    if (!enabled || id === undefined || id === null) return
    if (typeof window === 'undefined') return
    if (window.matchMedia?.('(hover: none)').matches) return
    if (prefersReducedMotion()) return
    hoverRef.current = true
    timerRef.current = window.setTimeout(() => {
      loadBestTrailer(mediaType, id)
        .then(video => {
          if (hoverRef.current && video?.key) setPreviewVideo(video)
        })
        .catch(() => {})
    }, HOVER_TRAILER_DELAY_MS)
  }

  function handleMouseLeave() {
    hoverRef.current = false
    if (timerRef.current) window.clearTimeout(timerRef.current)
    setPreviewVideo(null)
  }

  function handlePreviewUnavailable() {
    invalidateTrailer(mediaType, id)
    setPreviewVideo(null)
  }

  return {
    previewVideo,
    onMouseEnter: handleMouseEnter,
    onMouseLeave: handleMouseLeave,
    onPreviewUnavailable: handlePreviewUnavailable,
  }
}
