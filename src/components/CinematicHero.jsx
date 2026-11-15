import React, { useEffect, useRef, useState } from 'react'
import { api, formatRating, getYear } from '../lib/api.js'
import { HERO_TRAILER_DELAY_MS, pickBestTrailer, prefersReducedMotion } from '../lib/trailer.js'
import TrailerPlayer from './TrailerPlayer.jsx'
import styles from './CinematicHero.module.css'

const BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280'
const TRAILER_LOOKUP_TIMEOUT_MS = 12000

export default function CinematicHero({
  item,
  details,
  index,
  total,
  onWatch,
  onMoreInfo,
  onPrevious,
  onNext,
  onChoose,
  loading = false,
  error = '',
  onRetry,
  previewEnabled = true,
}) {
  const [trailer, setTrailer] = useState(null)
  const [previewReady, setPreviewReady] = useState(false)
  const [trailerPlaying, setTrailerPlaying] = useState(false)
  const [sectionVisible, setSectionVisible] = useState(true)
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== 'hidden')
  const trailerCache = useRef(new Map())
  const heroRef = useRef(null)

  useEffect(() => {
    const section = heroRef.current
    if (!section || !('IntersectionObserver' in window)) return undefined
    const observer = new IntersectionObserver(([entry]) => {
      setSectionVisible(entry.isIntersecting)
    })
    observer.observe(section)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const updateVisibility = () => setPageVisible(document.visibilityState !== 'hidden')
    const handlePageHide = () => setPageVisible(false)
    document.addEventListener('visibilitychange', updateVisibility)
    window.addEventListener('pagehide', handlePageHide)
    window.addEventListener('pageshow', updateVisibility)
    return () => {
      document.removeEventListener('visibilitychange', updateVisibility)
      window.removeEventListener('pagehide', handlePageHide)
      window.removeEventListener('pageshow', updateVisibility)
    }
  }, [])

  useEffect(() => {
    setTrailer(null)
    if (!item?.id) return undefined

    if (trailerCache.current.has(item.id)) {
      setTrailer({ movieId: item.id, video: trailerCache.current.get(item.id) })
      return undefined
    }

    const controller = new AbortController()
    let active = true
    const lookupTimeout = window.setTimeout(() => {
      if (!active) return
      controller.abort()
      trailerCache.current.set(item.id, null)
      setTrailer({ movieId: item.id, video: null })
    }, TRAILER_LOOKUP_TIMEOUT_MS)

    api.movieVideos(item.id, { signal: controller.signal })
      .then(data => {
        if (active && !controller.signal.aborted) {
          window.clearTimeout(lookupTimeout)
          const video = pickBestTrailer(data.results)
          trailerCache.current.set(item.id, video)
          setTrailer({ movieId: item.id, video })
        }
      })
      .catch(() => {
        if (active && !controller.signal.aborted) {
          window.clearTimeout(lookupTimeout)
          trailerCache.current.set(item.id, null)
          setTrailer({ movieId: item.id, video: null })
        }
      })
    return () => {
      active = false
      window.clearTimeout(lookupTimeout)
      controller.abort()
    }
  }, [item?.id])

  // Guard the state object itself, not just its movieId: while the
  // homepage is loading both `trailer` and `item` are null, and
  // `undefined === undefined` would otherwise dereference trailer.video.
  const trailerVideo = trailer && trailer.movieId === item?.id ? trailer.video : null

  // Netflix billboard cycle: show the backdrop first, then after a short
  // delay crossfade into the muted trailer. The cycle resets for every
  // featured title and only runs while the hero is on screen, the tab is
  // visible, and the viewer has not asked for reduced motion.
  useEffect(() => {
    setPreviewReady(false)
    setTrailerPlaying(false)
    if (!item?.id || !trailerVideo || !previewEnabled) return undefined
    if (!sectionVisible || !pageVisible) return undefined
    if (prefersReducedMotion()) return undefined
    const timer = window.setTimeout(() => setPreviewReady(true), HERO_TRAILER_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [item?.id, pageVisible, previewEnabled, sectionVisible, trailerVideo])

  if (!item) {
    return (
      <section className={`${styles.hero} ${styles.loading}`} aria-label="Trending now">
        <div className={styles.emptyState} role={error ? 'alert' : 'status'}>
          {loading
            ? <div className={styles.loadingMark}>AFLIX</div>
            : error
                ? <><h1>Discovery is temporarily unavailable</h1><p>{error}</p><button onClick={onRetry}>Try again</button></>
                : <><h1>Discover your next story</h1><p>Trending titles are ready to explore below.</p></>}
        </div>
      </section>
    )
  }

  const title = item.title || item.name
  const overview = item.overview || 'Discover a new story to watch on AFLIX.'
  const year = getYear(item.release_date || item.first_air_date)
  const rating = formatRating(item.vote_average)
  const genres = details?.genres?.map(genre => genre.name) || []

  return (
    <section ref={heroRef} className={styles.hero} aria-label="Trending now">
      <div
        key={item.id}
        className={styles.backdrop}
        style={{
          backgroundImage: item.backdrop_path
            ? `url("${BACKDROP_BASE}${item.backdrop_path}")`
            : undefined,
        }}
        role="img"
        aria-label={item.backdrop_path ? `${title} backdrop` : ''}
      />
      {previewReady && previewEnabled && sectionVisible && pageVisible && trailerVideo && (
        <TrailerPlayer
          key={`${item.id}-${trailerVideo.key}`}
          videoId={trailerVideo.key}
          title={title}
          mutedAutoplay
          chrome
          className={styles.heroTrailer}
          pauseForNotice
          onPlayingChange={setTrailerPlaying}
          onUnavailable={() => {
            trailerCache.current.set(item.id, null)
            setTrailer({ movieId: item.id, video: null })
          }}
        />
      )}
      <div className={styles.shade} />
      <div className={`${styles.content}${trailerPlaying ? ` ${styles.contentPlaying}` : ''}`} key={`content-${item.id}`}>
        <p className={styles.eyebrow}>
          <span /> Trending Now
        </p>
        <h1 className={styles.title}>{title}</h1>
        <div className={styles.metadata}>
          <span className={styles.metaItem}>Movie</span>
          {genres.slice(0, 2).map(genre => (
            <span className={styles.metaItem} key={genre}>{genre}</span>
          ))}
          {year && <span className={styles.metaItem}>{year}</span>}
          {details?.runtime > 0 && <span className={styles.metaItem}>{details.runtime} min</span>}
          {rating && <span className={styles.ratingPill}>★ {rating}</span>}
        </div>
        <p className={styles.overview}>{overview}</p>
        <div className={styles.actions}>
          <button className={styles.watchButton} onClick={() => onWatch(item)}>
            <span aria-hidden="true">▶</span> Play
          </button>
          <button className={styles.infoButton} onClick={() => onMoreInfo(item, details)}>
            More info
          </button>
        </div>
      </div>

      <div className={styles.heroBadges} aria-hidden="true">
        <span>Trending Now</span>
        <span>TOP 10 #{index + 1} in Movies</span>
      </div>

      {total > 1 && (
        <div className={styles.navigation} aria-label="Trending movies">
          <button onClick={onPrevious} aria-label="Previous featured movie">‹</button>
          <div className={styles.indicators}>
            {Array.from({ length: total }).map((_, dotIndex) => (
              <button
                key={dotIndex}
                className={dotIndex === index ? styles.indicatorActive : ''}
                onClick={() => onChoose(dotIndex)}
                aria-label={`Show trending movie ${dotIndex + 1}`}
                aria-current={dotIndex === index ? 'true' : undefined}
              />
            ))}
          </div>
          <button onClick={onNext} aria-label="Next featured movie">›</button>
        </div>
      )}
    </section>
  )
}
