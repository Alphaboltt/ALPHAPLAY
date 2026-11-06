import React, { useEffect, useRef, useState } from 'react'
import { api, formatRating, getYear } from '../lib/api.js'
import { canAutoplayHeroTrailer, preferredYouTubeTrailer } from '../lib/trailers.js'
import TrailerPlayer from './TrailerPlayer.jsx'
import styles from './CinematicHero.module.css'

const BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280'
const TRAILER_FALLBACK_DURATION_MS = 9500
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
}) {
  const [trailer, setTrailer] = useState(null)
  const trailerCache = useRef(new Map())
  const fallbackTimerRef = useRef(null)
  const onNextRef = useRef(onNext)
  onNextRef.current = onNext
  const [motionAllowed, setMotionAllowed] = useState(() => {
    if (typeof window === 'undefined') return false
    return canAutoplayHeroTrailer({
      prefersReducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      saveData: navigator.connection?.saveData === true,
    })
  })

  useEffect(() => {
    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const connection = navigator.connection
    const updatePreference = () => setMotionAllowed(canAutoplayHeroTrailer({
      prefersReducedMotion: motionPreference.matches,
      saveData: connection?.saveData === true,
    }))
    motionPreference.addEventListener?.('change', updatePreference)
    connection?.addEventListener?.('change', updatePreference)
    return () => {
      motionPreference.removeEventListener?.('change', updatePreference)
      connection?.removeEventListener?.('change', updatePreference)
    }
  }, [])

  useEffect(() => {
    setTrailer(null)
    if (!item?.id || !motionAllowed) return undefined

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
          const video = preferredYouTubeTrailer(data.results)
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
  }, [item?.id, motionAllowed])

  useEffect(() => {
    window.clearTimeout(fallbackTimerRef.current)
    if (!item?.id) return undefined
    if (motionAllowed && trailer?.movieId !== item.id) return undefined
    if (motionAllowed && trailer?.video) return undefined

    fallbackTimerRef.current = window.setTimeout(
      () => onNextRef.current?.(),
      TRAILER_FALLBACK_DURATION_MS,
    )
    return () => window.clearTimeout(fallbackTimerRef.current)
  }, [item?.id, motionAllowed, trailer?.movieId, trailer?.video])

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
  const trailerVideo = trailer?.movieId === item.id ? trailer.video : null

  return (
    <section className={styles.hero} aria-label="Trending now">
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
      {motionAllowed && trailerVideo && (
        <TrailerPlayer
          key={`${item.id}-${trailerVideo.key}`}
          videoId={trailerVideo.key}
          title={title}
          onEnded={() => onNextRef.current?.()}
          onUnavailable={() => {
            trailerCache.current.set(item.id, null)
            setTrailer({ movieId: item.id, video: null })
          }}
        />
      )}
      <div className={styles.shade} />
      <div className={styles.content} key={`content-${item.id}`}>
        <p className={styles.eyebrow}>
          <span /> Trending Now
        </p>
        <h1 className={styles.title}>{title}</h1>
        <div className={styles.metadata}>
          {year && <span>{year}</span>}
          {rating && <span className={styles.rating}>★ {rating}</span>}
          {details?.runtime > 0 && <span>{details.runtime} min</span>}
          {genres.slice(0, 3).map(genre => (
            <span className={styles.genre} key={genre}>{genre}</span>
          ))}
        </div>
        <p className={styles.overview}>{overview}</p>
        <div className={styles.actions}>
          <button className={styles.watchButton} onClick={() => onWatch(item)}>
            <span aria-hidden="true">▶</span> Watch now
          </button>
          <button className={styles.infoButton} onClick={() => onMoreInfo(item, details)}>
            More info
          </button>
        </div>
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
