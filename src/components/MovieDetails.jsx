import React, { useEffect, useRef, useState } from 'react'
import { api, formatRating, getYear, posterUrl } from '../lib/api.js'
import { featuredCast, movieCertification, movieDirector, productionNames } from '../lib/detailMetadata.js'
import { pickBestTrailer } from '../lib/trailer.js'
import { scheduleTrailerPreview } from '../lib/trailerPreview.js'
import TrailerPlayer from './TrailerPlayer.jsx'
import styles from './MovieDetails.module.css'

const BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280'

export default function MovieDetails({
  details,
  fallback,
  loading,
  error,
  onClose,
  onWatch,
  onRelatedSelect,
  isSaved,
  onToggleList,
  listBusy,
}) {
  const [recommendations, setRecommendations] = useState([])
  const [recommendationsError, setRecommendationsError] = useState(false)
  const [trailerState, setTrailerState] = useState(null)
  const [trailers, setTrailers] = useState([])
  const [previewReady, setPreviewReady] = useState(false)
  const [detailVisible, setDetailVisible] = useState(true)
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== 'hidden')
  const heroRef = useRef(null)

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const movie = details || fallback

  useEffect(() => {
    if (!movie?.id) return undefined
    const controller = new AbortController()
    setDetailVisible(true)
    setRecommendations([])
    setRecommendationsError(false)
    setTrailerState(null)
    setTrailers([])
    setPreviewReady(false)

    Promise.allSettled([
      api.movieRecommendations(movie.id, { signal: controller.signal }),
      api.movieVideos(movie.id, { signal: controller.signal }),
    ]).then(([recommendationResult, videosResult]) => {
      if (controller.signal.aborted) return
      if (recommendationResult.status === 'fulfilled') {
        setRecommendations((recommendationResult.value.results || []).filter(item => item.id !== movie.id))
      } else {
        setRecommendationsError(true)
      }
      if (videosResult.status === 'fulfilled') {
        setTrailerState({
          movieId: movie.id,
          video: pickBestTrailer(videosResult.value.results),
        })
        setTrailers((videosResult.value.results || [])
          .filter(v => v.site === 'YouTube' && /^[A-Za-z0-9_-]{6,}$/.test(v.key || ''))
          .slice(0, 8))
      }
    })

    return () => controller.abort()
  }, [movie?.id])

  useEffect(() => {
    const dialog = heroRef.current?.closest('[role="dialog"]')
    if (!dialog || !('IntersectionObserver' in window)) return undefined
    const observer = new IntersectionObserver(([entry]) => setDetailVisible(entry.isIntersecting))
    observer.observe(dialog)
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
    setPreviewReady(false)
    if (!movie?.id || !detailVisible || !pageVisible) return undefined
    return scheduleTrailerPreview(
      () => setPreviewReady(true),
      { onActivity: () => setPreviewReady(false) },
    )
  }, [detailVisible, movie?.id, pageVisible])

  if (!movie) return null
  const year = getYear(movie.release_date)
  const genres = movie.genres?.map(genre => genre.name) || []
  const rating = formatRating(movie.vote_average)
  const poster = posterUrl(movie.poster_path, true)
  const director = movieDirector(movie.credits)
  const cast = featuredCast(movie.credits)
  const production = productionNames(movie.production_companies)
  const certification = movieCertification(movie.release_dates)
  const title = movie.title || movie.name || fallback?.title || 'Movie details'
  const trailer = trailerState && trailerState.movieId === movie.id ? trailerState.video : null
  const logos = movie.images?.logos || []
  const logo = logos.find(l => l.iso_639_1 === 'en') || logos[0]
  const logoUrl = logo?.file_path ? `https://image.tmdb.org/t/p/w500${logo.file_path}` : null
  const [reaction, setReaction] = useState(null)

  return (
    <div className={styles.backdrop} onMouseDown={event => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="movie-details-title"
      >
        <button className={styles.close} onClick={onClose} aria-label="Close movie details">×</button>
        <div
          ref={heroRef}
          className={styles.art}
          style={{
            backgroundImage: movie.backdrop_path
              ? `url("${BACKDROP_BASE}${movie.backdrop_path}")`
              : undefined,
          }}
        >
          <div className={styles.heroShade} />
          {previewReady && trailer && (
            <TrailerPlayer
              videoId={trailer.key}
              title={`${title} trailer`}
              chrome
              onEnded={() => setPreviewReady(false)}
            />
          )}
          <div className={styles.heroContent}>
            <div className={styles.heroText}>
              {logoUrl ? <img className={styles.titleLogo} src={logoUrl} alt={title} /> : <h2 id="movie-details-title">{title}</h2>}
              <div className={styles.metadata}>
                <span className={styles.metaItem}>Movie</span>
                {genres.slice(0, 2).map(genre => (
                  <span className={styles.metaItem} key={genre}>{genre}</span>
                ))}
                {year && <span className={styles.metaItem}>{year}</span>}
                {movie.runtime > 0 && <span className={styles.metaItem}>{movie.runtime} min</span>}
                {certification && <span className={styles.certification}>{certification}</span>}
                {movie.vote_average>0 && <span className={styles.match}>{Math.round(movie.vote_average*10)}% Match</span>}{rating && <span className={styles.rating}>★ {rating}</span>}<span className={styles.hdBadge}>HD</span>
              </div>
              <div className={styles.actions}>
                <button className={styles.watchButton} onClick={() => onWatch(fallback || movie)}>
                  <span aria-hidden="true">▶</span> Play
                </button>
                {onToggleList && (
                  <button type="button" className={styles.circleBtn} onClick={onToggleList} disabled={listBusy} aria-pressed={isSaved} aria-label={`${isSaved ? 'Remove from' : 'Add to'} My List`}>{isSaved ? '✓' : '+'}</button>
                )}
                <button type="button" className={`${styles.circleBtn} ${reaction==='like'?styles.reacted:''}`} onClick={() => setReaction(r=>r==='like'?null:'like')} aria-label="I like this" aria-pressed={reaction==='like'}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M7 22V11M3 13v8a1 1 0 0 0 1 1h3V11H4a1 1 0 0 0-1 1Zm4-2 4.2-7.2c1.6 0 2.8 1.2 2.8 2.8L13.4 11H20a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 18.8 21H7"/></svg></button>
                <button type="button" className={`${styles.circleBtn} ${reaction==='dislike'?styles.reacted:''}`} onClick={() => setReaction(r=>r==='dislike'?null:'dislike')} aria-label="Not for me" aria-pressed={reaction==='dislike'}><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" style={{transform:'rotate(180deg)'}} aria-hidden="true"><path d="M7 22V11M3 13v8a1 1 0 0 0 1 1h3V11H4a1 1 0 0 0-1 1Zm4-2 4.2-7.2c1.6 0 2.8 1.2 2.8 2.8L13.4 11H20a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 18.8 21H7"/></svg></button>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.body}>
          {loading && <p className={styles.loading} role="status">Loading movie details…</p>}
          {error && !loading && <p className={styles.detailError} role="status">Some movie details could not be loaded.</p>}
          <section aria-label="Movie overview">
            <h3 className={styles.sectionTitle}>Overview</h3>
            <p className={styles.overview}>{movie.overview || 'No overview is available for this title.'}</p>
          </section>
          {(director || cast.length > 0 || production.length > 0) && (
            <section className={styles.credits} aria-label="Movie credits and production">
              {director && <p><span>Director</span>{director}</p>}
              {cast.length > 0 && <p><span>Cast</span>{cast.map(person => person.name).filter(Boolean).join(', ')}</p>}
              {production.length > 0 && <p><span>Production</span>{production.join(', ')}</p>}
            </section>
          )}
          {movie.belongs_to_collection?.name && (
            <section aria-label="Collection">
              <h3 className={styles.sectionTitle}>Part of {movie.belongs_to_collection.name}</h3>
              {movie.belongs_to_collection.backdrop_path && (
                <img className={styles.collectionArt} src={`https://image.tmdb.org/t/p/w780${movie.belongs_to_collection.backdrop_path}`} alt="" loading="lazy" />
              )}
            </section>
          )}
          {trailers.length > 0 && (
            <section aria-label="Trailers and more">
              <h3 className={styles.sectionTitle}>Trailers &amp; More</h3>
              <div className={styles.recommendationRow}>
                {trailers.map(video => (
                  <a key={video.key} className={styles.recommendation} href={`https://www.youtube.com/watch?v=${video.key}`} target="_blank" rel="noreferrer">
                    <img src={`https://img.youtube.com/vi/${video.key}/hqdefault.jpg`} alt="" loading="lazy" />
                    <span>{video.name || video.type || 'Trailer'}</span>
                  </a>
                ))}
              </div>
            </section>
          )}
          <section className={styles.recommendations} aria-label="Recommended movies">
            <h3 className={styles.sectionTitle}>More like this</h3>
            {recommendationsError ? (
              <p className={styles.detailError} role="status">Movie recommendations are unavailable right now.</p>
            ) : recommendations.length > 0 ? (
              <div className={styles.recommendationRow}>
                {recommendations.slice(0, 10).map(item => (
                  <button
                    className={styles.recommendation}
                    key={item.id}
                    type="button"
                    onClick={() => onRelatedSelect?.(item)}
                  >
                    {item.backdrop_path
                      ? <img src={`https://image.tmdb.org/t/p/w780${item.backdrop_path}`} alt="" loading="lazy" />
                      : item.poster_path
                        ? <img src={posterUrl(item.poster_path)} alt="" loading="lazy" />
                        : <span className={styles.posterFallback}>ALPHAPLAY</span>}
                    <span>{item.title || item.name}</span>
                  </button>
                ))}
              </div>
            ) : !loading && <p className={styles.muted}>No recommendations are available.</p>}
          </section>
        </div>
      </section>
    </div>
  )
}
