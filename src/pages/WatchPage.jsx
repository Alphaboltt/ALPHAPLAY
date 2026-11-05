import React, { useEffect, useMemo, useState } from 'react'
import { api, formatRating, getYear, movieEmbedUrl, tvEmbedUrl } from '../lib/api.js'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import ContentRow from '../components/ContentRow.jsx'
import Player from '../components/Player.jsx'
import { isValidTvWatchMetadata, movieWatchPath, tvWatchPath } from '../lib/watchRouting.js'
import styles from './WatchPage.module.css'

export default function WatchPage({ route, onNavigate, onBack }) {
  const { isAuthenticated } = useCustomerAuth()
  const { recordRecent } = useCustomerLibrary()
  const [media, setMedia] = useState(null)
  const [episodes, setEpisodes] = useState([])
  const [recommendations, setRecommendations] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    setMedia(null)
    setEpisodes([])
    setRecommendations([])
    setError('')
    setStatus(route?.type === 'invalid' ? 'error' : 'loading')

    if (!route || route.type === 'invalid') {
      setError('This watch link is invalid. Return to AFLIX and choose a title to watch.')
      return () => { active = false }
    }

    const { tmdbId } = route
    const load = route.type === 'movie'
      ? Promise.all([
        api.movieDetails(tmdbId, { signal: controller.signal }),
        api.movieRecommendations(tmdbId, { signal: controller.signal })
          .then(data => data.results || [])
          .catch(() => []),
      ]).then(([details, related]) => ({ details, related }))
      : Promise.all([
        api.tvDetails(tmdbId, { signal: controller.signal }),
        api.seasonDetails(tmdbId, route.season, { signal: controller.signal }),
      ]).then(([details, season]) => ({ details, season }))

    load.then(({ details, season, related = [] }) => {
      if (!active) return
      const validDetails = details?.id === tmdbId
        && (route.type === 'movie' ? typeof details.title === 'string' : typeof details.name === 'string')
      if (!validDetails) {
        setError('This title could not be found. Check the link or return to AFLIX.')
        setStatus('error')
        return
      }
      if (route.type === 'tv' && (
        season?.season_number !== route.season
        || !Array.isArray(season.episodes)
      )) {
        setError('This season is unavailable. Return to the series and choose another episode.')
        setStatus('error')
        return
      }
      if (route.type === 'tv' && !isValidTvWatchMetadata({
        tmdbId,
        seasonNumber: route.season,
        episodeNumber: route.episode,
        details,
        season,
      })) {
        setError('This episode is unavailable. Choose another episode from the series page.')
        setStatus('error')
        return
      }

      setMedia({ details, season })
      setEpisodes(season?.episodes || [])
      setRecommendations(related.filter(item => item.id !== tmdbId))
      setStatus('ready')

      if (isAuthenticated) {
        const episode = season?.episodes?.find(item => item.episode_number === route.episode)
        recordRecent({
          mediaType: route.type === 'tv' ? 'TV' : 'MOVIE',
          tmdbId,
          title: route.type === 'tv' ? details.name : details.title,
          posterPath: details.poster_path || null,
          ...(episode ? { seasonNumber: route.season, episodeNumber: route.episode } : {}),
        }).catch(() => {})
      }
    }).catch(loadError => {
      if (!active || loadError.name === 'AbortError') return
      setError(loadError.message || 'This title could not be loaded. Please try again later.')
      setStatus('error')
    })

    return () => {
      active = false
      controller.abort()
    }
  }, [route?.type, route?.tmdbId, route?.season, route?.episode, isAuthenticated, recordRecent])

  const currentEpisodeIndex = useMemo(
    () => episodes.findIndex(item => item.episode_number === route?.episode),
    [episodes, route?.episode],
  )

  if (status === 'loading') {
    return <div className={styles.page}><p className={styles.status} role="status">Loading title…</p></div>
  }

  if (status === 'error') {
    return (
      <div className={styles.page}>
        <button className={styles.backButton} type="button" onClick={onBack}>‹ Back to AFLIX</button>
        <section className={styles.message} role="alert">
          <h1>Title unavailable</h1>
          <p>{error}</p>
        </section>
      </div>
    )
  }

  const { details, season } = media
  const episode = route.type === 'tv'
    ? episodes.find(item => item.episode_number === route.episode)
    : null
  const title = episode?.name || details.title || details.name
  const overview = episode?.overview || details.overview
  const year = getYear(episode?.air_date || details.release_date || details.first_air_date)
  const rating = formatRating(episode?.vote_average || details.vote_average)
  const episodeNavigation = route.type === 'tv' ? {
    position: `Season ${route.season} · Episode ${currentEpisodeIndex + 1} of ${episodes.length}`,
    canPrevious: currentEpisodeIndex > 0,
    canNext: currentEpisodeIndex < episodes.length - 1,
    onPrevious: () => onNavigate(tvWatchPath(route.tmdbId, route.season, episodes[currentEpisodeIndex - 1].episode_number)),
    onNext: () => onNavigate(tvWatchPath(route.tmdbId, route.season, episodes[currentEpisodeIndex + 1].episode_number)),
  } : null
  const playerProps = route.type === 'movie'
    ? {
      src: movieEmbedUrl(route.tmdbId),
      title,
      year,
      rating,
      overview: overview?.slice(0, 220),
    }
    : {
      src: tvEmbedUrl(route.tmdbId, route.season, route.episode),
      title,
      year,
      rating,
      overview: overview?.slice(0, 220),
      badge: `Season ${route.season} · Episode ${route.episode}`,
      episodeNavigation,
    }

  return (
    <div className={styles.page}>
      <button className={styles.backButton} type="button" onClick={onBack}>‹ Back to AFLIX</button>
      <Player {...playerProps} watchPage />

      {route.type === 'tv' ? (
        <section className={styles.episodes} aria-label={`Season ${route.season} episodes`}>
          <div className={styles.sectionHeading}>
            <span className={styles.eyebrow}>{details.name}</span>
            <h2>Season {route.season}</h2>
          </div>
          <div className={styles.episodeList}>
            {episodes.map(item => (
              <button
                type="button"
                key={item.id || item.episode_number}
                className={`${styles.episode}${item.episode_number === route.episode ? ` ${styles.episodeActive}` : ''}`}
                onClick={() => onNavigate(tvWatchPath(route.tmdbId, route.season, item.episode_number))}
                aria-current={item.episode_number === route.episode ? 'true' : undefined}
              >
                {item.still_path
                  ? <img src={`https://image.tmdb.org/t/p/w300${item.still_path}`} alt="" loading="lazy" />
                  : <span className={styles.episodeFallback}>E{item.episode_number}</span>}
                <span className={styles.episodeCopy}>
                  <strong>{item.episode_number}. {item.name || `Episode ${item.episode_number}`}</strong>
                  <span>{item.overview || 'Episode description unavailable.'}</span>
                </span>
                {item.episode_number === route.episode && <span className={styles.nowPlaying}>Now playing</span>}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className={styles.recommendations}>
          <ContentRow
            title="Recommended movies"
            items={recommendations}
            onSelect={item => onNavigate(movieWatchPath(item.id))}
          />
          {!recommendations.length && (
            <p className={styles.status}>No movie recommendations are available right now.</p>
          )}
        </section>
      )}
    </div>
  )
}
