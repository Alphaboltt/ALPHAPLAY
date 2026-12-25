import React, { useEffect, useMemo, useState } from 'react'
import { api, formatRating, getYear } from '../lib/api.js'
import { authorisedProviders, resolvePlayback } from '../lib/playbackProviders.js'
import { preferredYouTubeTrailer } from '../lib/trailers.js'
import {
  featuredCast, movieCertification, movieDirector, productionNames, tvCertification,
} from '../lib/detailMetadata.js'
import TrailerPlayer from '../components/TrailerPlayer.jsx'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import Player from '../components/Player.jsx'
import { isValidTvWatchMetadata, movieWatchPath, tvWatchPath } from '../lib/watchRouting.js'
import styles from './WatchPage.module.css'

const img = (path, size = 'w780') => (path ? `https://image.tmdb.org/t/p/${size}${path}` : null)

function runtimeLabel(details, episode) {
  const mins = episode?.runtime || details.runtime
    || (Array.isArray(details.episode_run_time) ? details.episode_run_time[0] : null)
  if (!mins) return null
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h ? `${h}h ${m ? `${m}m` : ''}`.trim() : `${m}m`
}

export default function WatchPage({ route, onNavigate, onBack }) {
  const { isAuthenticated } = useCustomerAuth()
  const { recordRecent } = useCustomerLibrary()
  const [media, setMedia] = useState(null)
  const [episodes, setEpisodes] = useState([])
  const [recommendations, setRecommendations] = useState([])
  const [videos, setVideos] = useState([])
  const [activeTrailer, setActiveTrailer] = useState(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [vidyEnabled, setVidyEnabled] = useState(false)

  // Provider gates exactly as set: enabled flag in playbackProviders.js
  // plus the VIDY_ENABLED server gate via /api/config. Do not change.
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    api.runtimeConfig({ signal: controller.signal })
      .then(config => { if (active) setVidyEnabled(config?.vidyEnabled === true) })
      .catch(err => { if (active && err?.name !== 'AbortError') setVidyEnabled(false) })
    return () => { active = false; controller.abort() }
  }, [])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setMedia(null); setEpisodes([]); setRecommendations([])
    setVideos([]); setActiveTrailer(null); setError('')
    setStatus(route?.type === 'invalid' ? 'error' : 'loading')
    if (!route || route.type === 'invalid') {
      setError('This watch link is invalid. Return to ALPHAPLAY and choose a title to watch.')
      return () => { active = false }
    }
    const { tmdbId } = route
    const opts = { signal: controller.signal }
    const load = route.type === 'movie'
      ? Promise.all([
        api.moviePresentationDetails(tmdbId, opts),
        api.movieRecommendations(tmdbId, opts).then(d => d.results || []).catch(() => []),
      ]).then(([details, related]) => ({ details, related }))
      : Promise.all([
        api.tvPresentationDetails(tmdbId, opts),
        api.seasonDetails(tmdbId, route.season, opts),
        api.tvRecommendations(tmdbId, opts).then(d => d.results || []).catch(() => []),
      ]).then(([details, season, related]) => ({ details, season, related }))

    load.then(({ details, season, related = [] }) => {
      if (!active) return
      const valid = details?.id === tmdbId
        && (route.type === 'movie' ? typeof details.title === 'string' : typeof details.name === 'string')
      if (!valid) {
        setError('This title could not be found. Check the link or return to ALPHAPLAY.')
        setStatus('error'); return
      }
      if (route.type === 'tv' && (season?.season_number !== route.season || !Array.isArray(season.episodes))) {
        setError('This season is unavailable. Return to the series and choose another episode.')
        setStatus('error'); return
      }
      if (route.type === 'tv' && !isValidTvWatchMetadata({
        tmdbId, seasonNumber: route.season, episodeNumber: route.episode, details, season,
      })) {
        setError('This episode is unavailable. Choose another episode from the series page.')
        setStatus('error'); return
      }
      setMedia({ details, season })
      setEpisodes(season?.episodes || [])
      setRecommendations(related.filter(item => item.id !== tmdbId).slice(0, 18))
      setStatus('ready')
      const videosRequest = route.type === 'movie'
        ? api.movieVideos(tmdbId, opts) : api.tvVideos(tmdbId, opts)
      videosRequest.then(data => {
        if (!active) return
        const yt = (data.results || []).filter(v => v.site === 'YouTube' && v.key)
        setVideos(yt.slice(0, 8))
        setActiveTrailer(preferredYouTubeTrailer(data.results) || yt[0] || null)
      }).catch(() => {})
      if (isAuthenticated) {
        const ep = season?.episodes?.find(item => item.episode_number === route.episode)
        recordRecent({
          mediaType: route.type === 'tv' ? 'TV' : 'MOVIE',
          tmdbId,
          title: route.type === 'tv' ? details.name : details.title,
          posterPath: details.poster_path || null,
          ...(ep ? { seasonNumber: route.season, episodeNumber: route.episode } : {}),
        }).catch(() => {})
      }
    }).catch(loadError => {
      if (!active || loadError.name === 'AbortError') return
      setError(loadError.message || 'This title could not be loaded. Please try again later.')
      setStatus('error')
    })
    return () => { active = false; controller.abort() }
  }, [route?.type, route?.tmdbId, route?.season, route?.episode, isAuthenticated, recordRecent])

  const currentEpisodeIndex = useMemo(
    () => episodes.findIndex(item => item.episode_number === route?.episode),
    [episodes, route?.episode],
  )

  if (status === 'loading') {
    return (
      <div className={styles.page}>
        <div className={styles.skeletonPlayer} role="status" aria-label="Loading title" />
        <div className={styles.skeletonLine} /><div className={styles.skeletonLineShort} />
      </div>
    )
  }
  if (status === 'error') {
    return (
      <div className={styles.page}>
        <button className={styles.backButton} type="button" onClick={onBack}>‹ Back to ALPHAPLAY</button>
        <section className={styles.message} role="alert"><h1>Title unavailable</h1><p>{error}</p></section>
      </div>
    )
  }

  const { details } = media
  const isTv = route.type === 'tv'
  const episode = isTv ? episodes.find(item => item.episode_number === route.episode) : null
  const showTitle = details.title || details.name
  const title = episode?.name || showTitle
  const overview = episode?.overview || details.overview
  const year = getYear(details.release_date || details.first_air_date)
  const rating = formatRating(details.vote_average)
  const cert = isTv ? tvCertification(details.content_ratings) : movieCertification(details.release_dates)
  const genres = (details.genres || []).map(g => g.name).filter(Boolean)
  const cast = featuredCast(details.credits, 8)
  const director = isTv
    ? (details.created_by || []).map(p => p.name).join(', ') || null
    : movieDirector(details.credits)
  const companies = productionNames(details.production_companies).slice(0, 3)
  const backdrop = img(episode?.still_path || details.backdrop_path, 'w1280')
  const logos = details.images?.logos || []
  const logo = logos.find(l => l.iso_639_1 === 'en') || logos[0]
  const logoUrl = logo?.file_path ? img(logo.file_path, 'w500') : null
  const seasons = (details.seasons || []).filter(s => s.season_number > 0)

  const episodeNavigation = isTv ? {
    position: `Season ${route.season} · Episode ${currentEpisodeIndex + 1} of ${episodes.length}`,
    canPrevious: currentEpisodeIndex > 0,
    canNext: currentEpisodeIndex < episodes.length - 1,
    onPrevious: () => onNavigate(tvWatchPath(route.tmdbId, route.season, episodes[currentEpisodeIndex - 1].episode_number)),
    onNext: () => onNavigate(tvWatchPath(route.tmdbId, route.season, episodes[currentEpisodeIndex + 1].episode_number)),
  } : null

  const activePlaybackProviders = vidyEnabled
    ? authorisedProviders.map(provider => ({ ...provider, enabled: true }))
    : []
  const playbackSrc = resolvePlayback(
    isTv
      ? { type: 'tv', tmdbId: route.tmdbId, season: route.season, episode: route.episode }
      : { type: 'movie', tmdbId: route.tmdbId },
    activePlaybackProviders,
  )?.url || null

  async function changeSeason(seasonNumber) {
    if (seasonNumber === route.season) return
    try {
      const data = await api.seasonDetails(route.tmdbId, seasonNumber)
      const first = data.episodes?.[0]?.episode_number || 1
      onNavigate(tvWatchPath(route.tmdbId, seasonNumber, first))
    } catch { onNavigate(tvWatchPath(route.tmdbId, seasonNumber, 1)) }
  }

  const metaBits = [
    isTv ? 'Series' : 'Movie',
    year,
    runtimeLabel(details, episode),
    isTv && details.number_of_seasons ? `${details.number_of_seasons} Season${details.number_of_seasons > 1 ? 's' : ''}` : null,
  ].filter(Boolean)

  return (
    <div className={styles.page}>
      {backdrop && <div className={styles.glow} style={{ backgroundImage: `url(${backdrop})` }} aria-hidden="true" />}
      <button className={styles.backButton} type="button" onClick={onBack}>‹ Back</button>

      <div className={styles.playerShell}>
        {playbackSrc ? (
          <Player src={playbackSrc} title={title} episodeNavigation={episodeNavigation} watchPage hideMeta />
        ) : (
          <div className={styles.noProvider}>
            {backdrop && <img className={styles.noProviderArt} src={backdrop} alt="" />}
            <div className={styles.noProviderCopy}>
              <h1>{title}</h1>
              <p>Full playback is unavailable for this title right now. Watch the trailer below.</p>
            </div>
          </div>
        )}
      </div>

      <section className={styles.infoGrid}>
        <div className={styles.mainInfo}>
          {logoUrl
            ? <img className={styles.titleLogo} src={logoUrl} alt={showTitle} />
            : <h1 className={styles.titleText}>{showTitle}</h1>}
          {isTv && episode && (
            <p className={styles.episodeLine}>S{route.season} E{route.episode} · {episode.name}</p>
          )}
          <div className={styles.metaLine}>
            {rating && <span className={styles.ratingPill}>★ {rating}</span>}
            {metaBits.map(bit => <span key={bit} className={styles.metaBit}>{bit}</span>)}
            <span className={styles.hdPill}>HD</span>
            {cert && <span className={styles.certPill}>{cert}</span>}
          </div>
          {genres.length > 0 && (
            <div className={styles.genreRow}>
              {genres.map(g => <span key={g} className={styles.genreChip}>{g}</span>)}
            </div>
          )}
          {overview && <p className={styles.synopsis}>{overview}</p>}
          {details.tagline && <p className={styles.tagline}>“{details.tagline}”</p>}
        </div>

        <aside className={styles.sideInfo}>
          {cast.length > 0 && (
            <div className={styles.sideBlock}>
              <h3>Cast</h3>
              <ul className={styles.castList}>
                {cast.map(person => (
                  <li key={person.id || person.name}>
                    {person.profile_path
                      ? <img src={img(person.profile_path, 'w185')} alt="" loading="lazy" />
                      : <span className={styles.castFallback}>{(person.name || '?')[0]}</span>}
                    <span className={styles.castCopy}>
                      <strong>{person.name}</strong>
                      {person.character && <small>{person.character}</small>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {director && (
            <div className={styles.sideBlock}>
              <h3>{isTv ? 'Created by' : 'Director'}</h3><p>{director}</p>
            </div>
          )}
          {genres.length > 0 && (
            <div className={styles.sideBlock}><h3>Genres</h3><p>{genres.join(', ')}</p></div>
          )}
          {companies.length > 0 && (
            <div className={styles.sideBlock}><h3>Studio</h3><p>{companies.join(', ')}</p></div>
          )}
        </aside>
      </section>

      {isTv && (
        <section className={styles.section} aria-label="Episodes">
          <div className={styles.sectionHead}>
            <h2>Episodes</h2>
            {seasons.length > 1 && (
              <label className={styles.seasonSelect}>
                <span className={styles.srOnly}>Season</span>
                <select value={route.season} onChange={e => changeSeason(Number(e.target.value))}>
                  {seasons.map(s => (
                    <option key={s.id || s.season_number} value={s.season_number}>
                      Season {s.season_number}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className={styles.episodeList}>
            {episodes.map(item => (
              <button
                type="button" key={item.id || item.episode_number}
                className={`${styles.episode}${item.episode_number === route.episode ? ` ${styles.episodeActive}` : ''}`}
                onClick={() => onNavigate(tvWatchPath(route.tmdbId, route.season, item.episode_number))}
                aria-current={item.episode_number === route.episode ? 'true' : undefined}
              >
                <span className={styles.episodeThumb}>
                  {item.still_path
                    ? <img src={img(item.still_path, 'w300')} alt="" loading="lazy" />
                    : <span className={styles.episodeFallback}>E{item.episode_number}</span>}
                  <span className={styles.episodePlay} aria-hidden="true">▶</span>
                </span>
                <span className={styles.episodeCopy}>
                  <strong>{item.episode_number}. {item.name || `Episode ${item.episode_number}`}</strong>
                  <span>{item.overview || 'Episode description unavailable.'}</span>
                  <small>
                    {[item.runtime ? `${item.runtime}m` : null, getYear(item.air_date)]
                      .filter(Boolean).join(' · ')}
                  </small>
                </span>
                {item.episode_number === route.episode && <span className={styles.nowPlaying}>Now playing</span>}
              </button>
            ))}
          </div>
        </section>
      )}

      {videos.length > 0 && (
        <section className={styles.section} aria-label="Trailers">
          <div className={styles.sectionHead}><h2>Trailers &amp; More</h2></div>
          {activeTrailer && (
            <div className={styles.trailerStage}>
              <TrailerPlayer videoId={activeTrailer.key} title={`${showTitle} trailer`} />
            </div>
          )}
          <div className={styles.trailerRow}>
            {videos.map(video => (
              <button
                type="button" key={video.id || video.key}
                className={`${styles.trailerCard}${activeTrailer?.key === video.key ? ` ${styles.trailerActive}` : ''}`}
                onClick={() => setActiveTrailer(video)}
              >
                <img src={`https://i.ytimg.com/vi/${video.key}/hqdefault.jpg`} alt="" loading="lazy" />
                <span className={styles.trailerPlay} aria-hidden="true">▶</span>
                <span className={styles.trailerName}>{video.name || 'Trailer'}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {recommendations.length > 0 && (
        <section className={styles.section} aria-label="More Like This">
          <div className={styles.sectionHead}><h2>More Like This</h2></div>
          <div className={styles.moreGrid}>
            {recommendations.map(item => (
              <button
                type="button" key={item.id} className={styles.moreCard}
                onClick={() => onNavigate(isTv ? tvWatchPath(item.id, 1, 1) : movieWatchPath(item.id))}
              >
                {item.poster_path
                  ? <img src={img(item.poster_path, 'w342')} alt="" loading="lazy" />
                  : <span className={styles.moreFallback}>{item.title || item.name}</span>}
                <span className={styles.moreMeta}>
                  <strong>{item.title || item.name}</strong>
                  <small>
                    {[getYear(item.release_date || item.first_air_date),
                      item.vote_average ? `★ ${formatRating(item.vote_average)}` : null]
                      .filter(Boolean).join(' · ')}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
