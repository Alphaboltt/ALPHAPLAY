import React, { useEffect, useRef, useState } from 'react'
import { api, formatRating, getYear, posterUrl } from '../lib/api.js'
import { featuredCast, tvCertification } from '../lib/detailMetadata.js'
import { preferredYouTubeTrailer } from '../lib/trailers.js'
import TrailerPlayer from './TrailerPlayer.jsx'
import styles from './SeasonPicker.module.css'

const BACKDROP_BASE = 'https://image.tmdb.org/t/p/w1280'

export default function SeasonPicker({
  show,
  onPlay,
  onEpisodesChange,
  initialSeason,
  selectedSeason,
  selectedEpisode,
  isSaved,
  onToggleList,
  libraryBusy,
  onSelectRelated,
}) {
  const [detailState, setDetailState] = useState({ id: null, details: null, loading: true, error: '' })
  const [activeSeason, setActiveSeason] = useState(() => initialSeason || 1)
  const [episodes, setEpisodes] = useState([])
  const [epLoading, setEpLoading] = useState(false)
  const [episodeError, setEpisodeError] = useState('')
  const [trailerOpen, setTrailerOpen] = useState(false)
  const [spoilerProtection, setSpoilerProtection] = useState(true)
  const [revealed, setRevealed] = useState(() => new Set())
  const [related, setRelated] = useState([])
  const heroRef = useRef(null)

  useEffect(() => {
    if (!show) return undefined
    const controller = new AbortController()
    setDetailState({ id: show.id, details: null, loading: true, error: '' })
    setEpisodes([])
    setTrailerOpen(false)
    setRevealed(new Set())
    setRelated([])
    api.tvPresentationDetails(show.id, { signal: controller.signal }).then(details => {
      if (controller.signal.aborted) return
      const seasons = (details.seasons || []).filter(season => season.season_number > 0)
      const preferredSeason = seasons.find(season => season.season_number === initialSeason)?.season_number
      setActiveSeason(preferredSeason || seasons[0]?.season_number || initialSeason || 1)
      setDetailState({ id: show.id, details, loading: false, error: '' })
    }).catch(error => {
      if (controller.signal.aborted) return
      setDetailState({ id: show.id, details: null, loading: false, error: error.message || 'Series details are unavailable.' })
    })
    return () => controller.abort()
  }, [show?.id, initialSeason])

  useEffect(() => {
    if (!show?.id) return undefined
    const controller = new AbortController()
    api.tvRecommendations(show.id, { signal: controller.signal })
      .then(data => setRelated((data.results || []).filter(item => item.id !== show.id).slice(0, 10)))
      .catch(() => {})
    return () => controller.abort()
  }, [show?.id])

  const details = detailState.id === show?.id ? detailState.details : null
  const detailLoaded = detailState.id === show?.id && !detailState.loading
  const seasons = (details?.seasons || []).filter(season => season.season_number > 0)

  useEffect(() => {
    if (!show || !detailLoaded || !activeSeason) return undefined
    const controller = new AbortController()
    setEpLoading(true)
    setEpisodeError('')
    setEpisodes([])
    onEpisodesChange?.(activeSeason, [])
    api.seasonDetails(show.id, activeSeason, { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return
      const loadedEpisodes = data.episodes || []
      setEpisodes(loadedEpisodes)
      onEpisodesChange?.(activeSeason, loadedEpisodes)
    }).catch(error => {
      if (controller.signal.aborted) return
      setEpisodes([])
      setEpisodeError(error.message || 'Episodes for this season are unavailable.')
      onEpisodesChange?.(activeSeason, [])
    }).finally(() => {
      if (!controller.signal.aborted) setEpLoading(false)
    })
    return () => controller.abort()
  }, [show?.id, activeSeason, detailLoaded, onEpisodesChange])

  if (!show) return null

  const series = details || show
  const poster = posterUrl(series.poster_path, true)
  const title = series.name || show.name || 'TV series'
  const trailer = preferredYouTubeTrailer(details?.videos?.results)
  const cast = featuredCast(details?.credits)
  const certification = tvCertification(details?.content_ratings)
  const firstAirYear = getYear(series.first_air_date)
  const lastAirYear = getYear(series.last_air_date)
  const seasonEpisode = episodes[0]

  return (
    <div className={styles.wrap}>
      <section
        ref={heroRef}
        className={styles.showHero}
        style={{
          backgroundImage: series.backdrop_path
            ? `url("${BACKDROP_BASE}${series.backdrop_path}")`
            : undefined,
        }}
        aria-labelledby="selected-series-title"
      >
        <div className={styles.heroShade} />
        {trailerOpen && trailer && (
          <TrailerPlayer
            videoId={trailer.key}
            title={`${title} trailer`}
            controlsTarget={heroRef.current}
          />
        )}
        <div className={styles.heroContent}>
          <div className={styles.posterFrame}>
            {poster
              ? <img src={poster} alt={`${title} poster`} className={styles.showPoster} />
              : <div className={styles.posterFallback}>ALPHAPLAY</div>}
          </div>
          <div className={styles.showMeta}>
            <p className={styles.eyebrow}>ALPHAPLAY series</p>
            <h2 className={styles.showName} id="selected-series-title">{title}</h2>
            <div className={styles.seriesMetadata}>
              {firstAirYear && <span>{firstAirYear}{lastAirYear && lastAirYear !== firstAirYear ? `–${lastAirYear}` : ''}</span>}
              {certification && <span className={styles.certification}>{certification}</span>}
              {series.vote_average > 0 && <span className={styles.showRating}>★ {formatRating(series.vote_average)}</span>}
              {series.number_of_seasons > 0 && <span>{series.number_of_seasons} {series.number_of_seasons === 1 ? 'season' : 'seasons'}</span>}
              {series.number_of_episodes > 0 && <span>{series.number_of_episodes} episodes</span>}
            </div>
            {series.genres?.length > 0 && (
              <p className={styles.genres}>{series.genres.map(genre => genre.name).join(' · ')}</p>
            )}
            {series.overview && <p className={styles.showOverview}>{series.overview}</p>}
            {(series.status || cast.length > 0) && (
              <p className={styles.seriesExtras}>
                {series.status && <span>{series.status}</span>}
                {cast.length > 0 && <span>Starring {cast.map(person => person.name).filter(Boolean).join(', ')}</span>}
              </p>
            )}
            <div className={styles.heroActions}>
              {onToggleList && (
                <button
                  type="button"
                  className={styles.showListButton}
                  onClick={onToggleList}
                  disabled={libraryBusy}
                  aria-pressed={isSaved}
                >
                  {isSaved ? '✓ In My List' : '+ My List'}
                </button>
              )}
              {trailer && (
                <button
                  type="button"
                  className={styles.trailerButton}
                  onClick={() => setTrailerOpen(open => !open)}
                  aria-pressed={trailerOpen}
                >
                  {trailerOpen ? 'Close trailer' : '▶ Play trailer'}
                </button>
              )}
              {seasonEpisode && (
                <button
                  type="button"
                  className={styles.firstEpisodeButton}
                  onClick={() => onPlay(activeSeason, seasonEpisode.episode_number)}
                  disabled={epLoading}
                >
                  ▶ Watch season {activeSeason}
                </button>
              )}
            </div>
            {detailState.error && detailState.id === show.id && (
              <p className={styles.detailError} role="status">Some series details could not be loaded.</p>
            )}
          </div>
        </div>
      </section>

      <div className={styles.seasonHeading}>
        <div>
          <p className={styles.eyebrow}>Choose where to begin</p>
          <h3>Episodes</h3>
        </div>
        <label className={styles.spoilerToggle}>
          <input type="checkbox" checked={spoilerProtection} onChange={e => setSpoilerProtection(e.target.checked)} />
          Spoiler protection
        </label>
        {series.status && <span className={styles.statusLabel}>{series.status}</span>}
      </div>
      {seasons.length > 0 && (
        <div className={styles.seasonTabs} aria-label="Select a season">
          {seasons.map(season => (
            <button
              key={season.season_number}
              type="button"
              className={`${styles.seasonTab} ${activeSeason === season.season_number ? styles.seasonActive : ''}`}
              onClick={() => setActiveSeason(season.season_number)}
              aria-label={`Select season ${season.season_number}`}
              aria-pressed={activeSeason === season.season_number}
            >
              Season {season.season_number}
            </button>
          ))}
        </div>
      )}

      <div className={styles.episodesWrap}>
        {epLoading ? (
          <div className={styles.epGrid} role="status" aria-label="Loading episodes">
            {Array.from({ length: 6 }).map((_, index) => <div key={index} className={styles.epSkeleton} />)}
          </div>
        ) : episodes.length > 0 ? (
          <div className={styles.epGrid}>
            {episodes.map(episode => {
              const isSelected = selectedSeason === activeSeason && selectedEpisode === episode.episode_number
              const hidden = spoilerProtection && episode.episode_number > 1 && !revealed.has(episode.episode_number)
              return (
                <article
                  key={episode.id || episode.episode_number}
                  className={`${styles.epCard} ${isSelected ? styles.epSelected : ''}`}
                  aria-current={isSelected ? 'true' : undefined}
                >
                  <button
                    type="button"
                    className={styles.epThumbnailButton}
                    onClick={() => onPlay(activeSeason, episode.episode_number)}
                    aria-label={`Watch season ${activeSeason}, episode ${episode.episode_number}: ${episode.name}`}
                  >
                    <div className={styles.epThumb}>
                      {episode.still_path
                        ? <img className={hidden ? styles.blurredStill : ''} src={`https://image.tmdb.org/t/p/w300${episode.still_path}`} alt="" loading="lazy" />
                        : <div className={styles.epThumbFallback}>▶</div>}
                      <span className={styles.epPlayOverlay} aria-hidden="true">▶</span>
                    </div>
                  </button>
                  <div className={styles.epInfo}>
                    <div className={styles.epTitleLine}>
                      <span className={styles.epNum}>S{activeSeason} · E{episode.episode_number}</span>
                      {episode.runtime > 0 && <span className={styles.epRuntime}>{episode.runtime} min</span>}
                    </div>
                    <h4 className={styles.epName}>{episode.name || `Episode ${episode.episode_number}`}</h4>
                    {hidden
                      ? <button type="button" className={styles.revealButton} onClick={() => setRevealed(prev => new Set(prev).add(episode.episode_number))}>Tap to reveal episode details</button>
                      : episode.overview && <p className={styles.epOverview}>{episode.overview}</p>}
                    {episode.vote_average > 0 && <span className={styles.epRating}>★ {formatRating(episode.vote_average)}</span>}
                    <button
                      type="button"
                      className={styles.watchEpisodeButton}
                      onClick={() => onPlay(activeSeason, episode.episode_number)}
                    >
                      Watch episode
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        ) : episodeError ? (
          <p className={styles.noEps} role="alert">{episodeError}</p>
        ) : detailState.loading ? (
          <p className={styles.noEps} role="status">Loading series details…</p>
        ) : (
          <p className={styles.noEps}>No episode data available for this season.</p>
        )}
      </div>
      {related.length > 0 && onSelectRelated && (
        <section className={styles.related} aria-label="More like this">
          <h3>More like this</h3>
          <div className={styles.relatedRow}>
            {related.map(item => (
              <button key={item.id} type="button" className={styles.relatedCard} onClick={() => onSelectRelated(item)}>
                {item.backdrop_path
                  ? <img src={`https://image.tmdb.org/t/p/w780${item.backdrop_path}`} alt="" loading="lazy" />
                  : item.poster_path
                    ? <img src={posterUrl(item.poster_path)} alt="" loading="lazy" />
                    : <span className={styles.posterFallback}>ALPHAPLAY</span>}
                <span>{item.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
