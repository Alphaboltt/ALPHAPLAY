import React, { useEffect, useRef, useState } from 'react'
import { api, formatRating, getYear } from '../lib/api.js'
import { HERO_TRAILER_DELAY_MS, pickBestTrailer, prefersReducedMotion } from '../lib/trailer.js'
import { movieCertification, tvCertification } from '../lib/detailMetadata.js'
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
  mediaType = 'movie',
}) {
  const [trailer, setTrailer] = useState(null)
  // Studied 1Flow hero cycle: 'countdown' (static backdrop + pie filling
  // top-right for ~5s) -> 'trailer' (crossfade, sound on, synopsis
  // collapses, title shrinks) -> 'ended' (static returns, replay arrow).
  // Scrolling away stops the trailer and returns to static; scrolling
  // back restarts the countdown and the trailer from the beginning,
  // same title. No rotation timer: the title is chosen per page load.
  const [phase, setPhase] = useState('static')
  const [cycle, setCycle] = useState(0)
  const [trailerPlaying, setTrailerPlaying] = useState(false)
  const [sectionVisible, setSectionVisible] = useState(true)
  const [muted, setMuted] = useState(false)
  const [overviewOpen, setOverviewOpen] = useState(false) // sound ON by default, like 1Flow
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== 'hidden')
  const trailerCache = useRef(new Map())
  const heroRef = useRef(null)

  useEffect(() => {
    const section = heroRef.current
    if (!section || !('IntersectionObserver' in window)) return undefined
    const observer = new IntersectionObserver(([entry]) => {
      setSectionVisible(entry.isIntersecting && entry.intersectionRatio >= 0.2)
    }, { threshold: [0, 0.2, 0.5] })
    observer.observe(section)
    return () => observer.disconnect()
    // Re-run when the loaded hero replaces the loading placeholder:
    // on first mount heroRef points at the placeholder (or nothing),
    // so a mount-only observer never watched the real hero and
    // scrolling away never stopped the trailer.
  }, [item?.id])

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
    }, TRAILER_LOOKUP_TIMEOUT_MS);

    (mediaType === 'tv' ? api.tvVideos(item.id, { signal: controller.signal }) : api.movieVideos(item.id, { signal: controller.signal }))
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

  useEffect(() => {
    setTrailerPlaying(false)
    if (!item?.id || !trailerVideo || !previewEnabled || prefersReducedMotion()) {
      setPhase('static')
      return undefined
    }
    if (!sectionVisible || !pageVisible) {
      // Scrolled away (or tab hidden): trailer stops, static backdrop
      // and synopsis return. Coming back reruns this effect, so the
      // countdown pie shows again and the trailer restarts from 0.
      setPhase('static')
      return undefined
    }
    setPhase('countdown')
    const timer = window.setTimeout(() => setPhase('trailer'), HERO_TRAILER_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [item?.id, pageVisible, previewEnabled, sectionVisible, trailerVideo, cycle])

  if (!item) {
    return (
      <section className={`${styles.hero} ${styles.loading}`} aria-label="Trending now">
        <div className={styles.emptyState} role={error ? 'alert' : 'status'}>
          {loading
            ? <div className={styles.loadingMark}>ALPHAPLAY</div>
            : error
                ? <><h1>Discovery is temporarily unavailable</h1><p>{error}</p><button onClick={onRetry}>Try again</button></>
                : <><h1>Discover your next story</h1><p>Trending titles are ready to explore below.</p></>}
        </div>
      </section>
    )
  }

  const title = item.title || item.name
  const overview = item.overview || 'Discover a new story to watch on ALPHAPLAY.'
  const year = getYear(item.release_date || item.first_air_date)
  const rating = formatRating(item.vote_average)
  const genres = details?.genres?.map(genre => genre.name) || []
  const certification = (mediaType === 'tv'
    ? tvCertification(details?.content_ratings)
    : movieCertification(details?.release_dates))
    || (item.adult || details?.adult ? '18+' : null)
  const episodeCount = details?.number_of_episodes || item.number_of_episodes
  const seasonCount = details?.number_of_seasons || item.number_of_seasons
  const logos = details?.images?.logos || []
  const logo = logos.find(l => l.iso_639_1 === 'en') || logos[0]
  const logoUrl = logo?.file_path ? `https://image.tmdb.org/t/p/w500${logo.file_path}` : null
  const releaseTime = new Date(item.release_date || item.first_air_date || '').getTime()
  const daysSinceRelease = Number.isFinite(releaseTime) ? (Date.now() - releaseTime) / 86400000 : Infinity
  const isRecent = daysSinceRelease >= -30 && daysSinceRelease <= 120

  return (
    <section
      ref={heroRef}
      className={styles.hero}
      aria-label="Trending now"
    >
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
      {phase === 'trailer' && previewEnabled && trailerVideo && (
        <TrailerPlayer
          key={`${item.id}-${trailerVideo.key}-${cycle}`}
          videoId={trailerVideo.key}
          title={title}
          audibleAutoplay
          visible={sectionVisible}
          muted={muted}
          onMutedChange={setMuted}
          chrome
          className={styles.heroTrailer}
          pauseForNotice
          onPlayingChange={setTrailerPlaying}
          onEnded={() => { setTrailerPlaying(false); setPhase('ended') }}
          onUnavailable={() => {
            trailerCache.current.set(item.id, null)
            setTrailer({ movieId: item.id, video: null })
          }}
        />
      )}
      <div className={styles.shade} />
      <div className={`${styles.content}${trailerPlaying && !muted ? ` ${styles.contentPlaying}` : ''}`} key={`content-${item.id}`}>
        {logoUrl
          ? <img className={styles.titleLogo} src={logoUrl} alt={title} />
          : <h1 className={styles.title}>{title}</h1>}
        <div className={styles.metadata}>
          <span className={styles.metaItem}>{mediaType === 'tv' ? 'TV Show' : 'Movie'}</span>
          {genres.slice(0, 2).map(genre => (
            <span className={styles.metaItem} key={genre}>{genre}</span>
          ))}
          {year && <span className={styles.metaItem}>{year}</span>}
          {mediaType !== 'tv' && details?.runtime > 0 && <span className={`${styles.metaItem} ${styles.metaRuntime}`}>{details.runtime} min</span>}
          {mediaType === 'tv' && seasonCount > 0 && <span className={styles.metaItem}>{seasonCount} Season{seasonCount > 1 ? 's' : ''}</span>}
          {mediaType === 'tv' && episodeCount > 0 && <span className={styles.metaItem}>{episodeCount} Episodes</span>}
          {certification && <span className={styles.ratingPill}>{certification}</span>}
        </div>
        <p className={`${styles.overview}${overviewOpen ? ` ${styles.overviewOpen}` : ''}`}>{overview}</p>
        {overview.length > 160 && <button type="button" className={styles.readMore} onClick={() => setOverviewOpen(o => !o)} aria-expanded={overviewOpen}>{overviewOpen ? 'Read less' : 'Read more'}</button>}
        <div className={styles.actions}>
          <button className={styles.watchButton} onClick={() => onWatch(item)}>
            <span aria-hidden="true">▶</span> Play
          </button>
          <button className={styles.infoButton} onClick={() => onMoreInfo(item, details)}>
            More Info
          </button>
        </div>
      </div>

      <div className={styles.heroBadges}>
        {isRecent && <span className={styles.recentBadge}>Recently Added</span>}
        {index < 10 && (
          <span className={styles.rankBadge}>
            <span className={styles.rankMark} aria-hidden="true">TOP 10</span>
            #{index + 1} in {mediaType === 'tv' ? 'TV Shows' : 'Movies'}
          </span>
        )}
      </div>

      {phase === 'countdown' && (
        <span
          className={styles.countdownPie}
          role="progressbar"
          aria-label="Trailer audio starting"
          aria-valuemin={0}
          aria-valuemax={100}
        />
      )}

      {phase === 'ended' && (
        <button
          type="button"
          className={styles.replayButton}
          onClick={() => setCycle(value => value + 1)}
          aria-label={`Replay ${title} trailer`}
          title="Replay trailer"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 8.2A8 8 0 1 1 4 13.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" /><path d="M4.6 3.8v4.8h4.8" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      )}

    </section>
  )
}
