import React, { useState, useEffect, useRef } from 'react'
import { api } from '../lib/api.js'
import { loadHomepageDiscovery } from '../lib/homepageDiscovery.js'
import CinematicHero from '../components/CinematicHero.jsx'
import ContentRow from '../components/ContentRow.jsx'
import Top10Row from '../components/Top10Row.jsx'
import ContinueWatchingRow from '../components/ContinueWatchingRow.jsx'
import MovieDetails from '../components/MovieDetails.jsx'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import SeasonalBanner from '../components/SeasonalBanner.jsx'
import { finishedWatchProgress } from '../lib/watchProgress.js'
import { cleanRow } from '../lib/catalogQuality.js'
import styles from './Movies.module.css'

export default function Movies({
  variant = 'home',
  onSelectTV,
  onWatchMovie,
  onSignIn,
  onContinueWatching,
  initialMovie = null,
  onInitialMovieHandled,
}) {
  const { isAuthenticated } = useCustomerAuth()
  const { watchlist, addToWatchlist, removeFromWatchlist } = useCustomerLibrary()
  const [libraryBusy, setLibraryBusy] = useState(false)
  const isHome = variant === 'home'
  const [trendingMovies, setTrendingMovies] = useState([])
  const [home, setHome] = useState({})
  const [topRatedMovies, setTopRatedMovies] = useState([])
  const [trendingTV, setTrendingTV] = useState([])
  const [genreRows, setGenreRows] = useState([])
  const [discoveryLoading, setDiscoveryLoading] = useState(true)
  const [discoveryErrors, setDiscoveryErrors] = useState({ movies: '', tvSeries: '', recentlyAdded: '' })
  const [recentlyAddedMovies, setRecentlyAddedMovies] = useState([])
  const [heroMovies, setHeroMovies] = useState([])
  const [heroIndex, setHeroIndex] = useState(0)
  const [heroDetails, setHeroDetails] = useState(null)
  const [infoMovie, setInfoMovie] = useState(null)
  const [becauseRows, setBecauseRows] = useState([])
  const presentationDetailsCache = useRef(new Map())
  const presentationDetailsRequests = useRef(new Map())
  const infoRequestId = useRef(0)
  const heroMovie = heroMovies[heroIndex]
  const savedItems = new Set(watchlist.map(item => `${item.mediaType}:${item.tmdbId}`))
  const movieTop10Ids = new Set((home.popularMovies || []).slice(0, 10).map(item => item.id))
  const tvTop10Ids = new Set((home.popularTV || []).slice(0, 10).map(item => item.id))

  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get('m')
    const match = m && m.match(/^movie:(\d+)$/)
    if (match) openMoreInfo({ id: Number(match[1]) })
    let active = true
    loadHomepage(() => active)
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!initialMovie) return
    select(initialMovie)
    onInitialMovieHandled?.()
  }, [initialMovie])

  // Because you watched: only titles finished (>=90%) on this device.
  useEffect(() => {
    if (!isHome) return undefined
    let active = true
    const seeds = finishedWatchProgress().slice(0, 3)
    if (!seeds.length) { setBecauseRows([]); return undefined }
    Promise.allSettled(seeds.map(seed => seed.mediaType === 'TV'
      ? api.tvRecommendations(seed.tmdbId)
      : api.movieRecommendations(seed.tmdbId))).then(results => {
      if (!active) return
      setBecauseRows(seeds.map((seed, i) => ({
        id: `because-${seed.mediaType}-${seed.tmdbId}`,
        label: `Because you watched ${seed.title}`,
        type: seed.mediaType === 'TV' ? 'tv' : 'movie',
        items: cleanRow(results[i]?.status === 'fulfilled' ? results[i].value.results || [] : [], seed.mediaType === 'TV' ? 'tv' : 'movie'),
      })).filter(row => row.items.length))
    })
    return () => { active = false }
  }, [isHome])

  useEffect(() => {
    if (!heroMovie) {
      setHeroDetails(null)
      return
    }
    let active = true
    setHeroDetails(presentationDetailsCache.current.get(heroMovie.id) || null)
    getMoviePresentationDetails(heroMovie.id)
      .then(details => {
        if (active) setHeroDetails(details)
      })
      .catch(error => console.error(`Unable to load details for trending movie ${heroMovie.id}:`, error))
    return () => { active = false }
  }, [heroMovie?.id])

  function getMoviePresentationDetails(id) {
    const cached = presentationDetailsCache.current.get(id)
    if (cached) return Promise.resolve(cached)

    const request = presentationDetailsRequests.current.get(id)
    if (request) return request

    const detailsRequest = api.moviePresentationDetails(id)
      .then(details => {
        presentationDetailsCache.current.set(id, details)
        presentationDetailsRequests.current.delete(id)
        return details
      })
      .catch(error => {
        presentationDetailsRequests.current.delete(id)
        throw error
      })
    presentationDetailsRequests.current.set(id, detailsRequest)
    return detailsRequest
  }

  async function loadHomepage(isActive = () => true) {
    setDiscoveryLoading(true)
    const discovery = await loadHomepageDiscovery()
    if (isActive()) {
      setHome(discovery)
      // Hero title is random per load from the trending Top 10, so the
      // #N badge is its real trending position and changes per title.
      const heroPool = (discovery.popularMovies || []).slice(0, 10)
      setHeroMovies(heroPool.length ? heroPool : discovery.heroMovies)
      setTrendingMovies(discovery.trendingMovies)
      setTopRatedMovies(discovery.topRatedMovies)
      setTrendingTV(discovery.trendingTV)
      setGenreRows(discovery.genreRows || [])
      setRecentlyAddedMovies(discovery.recentlyAdded)
      setDiscoveryErrors(discovery.errors)
      setHeroIndex(heroPool.length ? Math.floor(Math.random() * heroPool.length) : 0)
      setDiscoveryLoading(false)
    }
  }

  function select(item) {
    const isTV = item.media_type === 'tv' || (!item.title && item.name)
    if (isTV) {
      onSelectTV?.(item)
      return
    }
    openMoreInfo(item)
  }

  async function toggleList(item, type = 'movie') {
    if (!isAuthenticated) {
      onSignIn?.()
      return
    }
    const mediaType = type === 'tv' || item.media_type === 'tv' ? 'TV' : 'MOVIE'
    setLibraryBusy(true)
    try {
      if (savedItems.has(`${mediaType}:${item.id}`)) {
        await removeFromWatchlist(mediaType, item.id)
      } else {
        await addToWatchlist({
          mediaType,
          tmdbId: item.id,
          title: mediaType === 'TV' ? item.name : item.title,
          posterPath: item.poster_path || null,
        })
      }
    } catch {
      // The shared library context surfaces request errors in the app shell.
    } finally {
      setLibraryBusy(false)
    }
  }

  function chooseHero(index) {
    if (!heroMovies.length) return
    setHeroIndex((index + heroMovies.length) % heroMovies.length)
  }

  function openMoreInfo(item, knownDetails) {
    const url = new URL(window.location.href); url.searchParams.set('m', `movie:${item.id}`); window.history.replaceState(window.history.state, '', url)
    const requestId = ++infoRequestId.current
    setInfoMovie({ item, details: knownDetails || null, loading: !knownDetails })

    getMoviePresentationDetails(item.id)
      .then(details => {
        if (infoRequestId.current === requestId) {
          setInfoMovie({ item, details, loading: false })
        }
      })
      .catch(error => {
        console.error(`Unable to load presentation details for movie ${item.id}:`, error)
        if (infoRequestId.current === requestId) {
          setInfoMovie({ item, details: knownDetails || null, loading: false, error: error.message })
        }
      })
  }

  function closeMoreInfo() {
    infoRequestId.current += 1
    setInfoMovie(null)
    const url = new URL(window.location.href); url.searchParams.delete('m'); window.history.replaceState(window.history.state, '', url)
  }

  function watchFromInfo(item) {
    closeMoreInfo()
    onWatchMovie?.(item)
  }

  return (
    <div className={isHome ? styles.home : styles.moviesPage}>
      <CinematicHero
        item={heroMovie}
        details={heroDetails}
        previewEnabled={!infoMovie}
        index={heroIndex}
        total={heroMovies.length}
        onWatch={item => onWatchMovie?.(item)}
        onMoreInfo={openMoreInfo}
        onPrevious={() => chooseHero(heroIndex - 1)}
        onNext={() => chooseHero(heroIndex + 1)}
        onChoose={chooseHero}
        loading={discoveryLoading}
        error={discoveryErrors.movies}
        onRetry={() => loadHomepage()}
      />

        <div className={styles.rows}>
          {discoveryLoading && !trendingMovies.length && (
            <div className={styles.skeletonRows} role="status" aria-label="Loading titles">
              {[0,1,2].map(r => (
                <div key={r} className={styles.skeletonRow}>
                  <div className={styles.skeletonTitle} />
                  <div className={styles.skeletonCards}>{Array.from({length:8}).map((_,i)=><div key={i} className={styles.skeletonCard} />)}</div>
                </div>
              ))}
            </div>
          )}
          {discoveryErrors.movies && (
            <p className={styles.discoveryError} role="alert">
              Movies trending this week are unavailable: {discoveryErrors.movies}
              <button type="button" onClick={() => loadHomepage()}>Retry</button>
            </p>
          )}
          {discoveryErrors.tvSeries && (
            <p className={styles.discoveryError} role="alert">
              TV trending this week is unavailable: {discoveryErrors.tvSeries}
              <button type="button" onClick={() => loadHomepage()}>Retry</button>
            </p>
          )}
          {!discoveryLoading && !trendingMovies.length && !trendingTV.length && (
              <p className={styles.discoveryStatus}>No discovery titles are available right now.</p>
            )}
          {isHome && <SeasonalBanner items={[...(home.genreRows?.find(r => r.label.startsWith('Animation'))?.items || []), ...trendingMovies]} onSelect={select} onOpenAll={() => document.getElementById('row-trending-now')?.scrollIntoView({behavior:'smooth'})} />}
          <div id="row-continue-watching">
            <ContinueWatchingRow isAuthenticated={isAuthenticated} onResume={onContinueWatching} onSignIn={onSignIn} />
          </div>
          <div id="row-trending-now">
            <ContentRow title={isHome ? "Trending Now" : "Trending Movies"} items={isHome ? (home.trendingNow || trendingMovies) : trendingMovies}
              onSelect={select} onPlay={item => (item.media_type === 'tv' ? onSelectTV?.(item) : onWatchMovie?.(item))}
              savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} top10Ids={movieTop10Ids} />
          </div>
          {isHome && becauseRows.map(row => (
            <ContentRow key={row.id} title={row.label} items={row.items} type={row.type}
              onSelect={row.type === 'tv' ? (item => onSelectTV?.(item)) : select}
              onPlay={item => (row.type === 'tv' ? onSelectTV?.(item) : onWatchMovie?.(item))}
              savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} />
          ))}
          <ContentRow title="Popular Movies" items={home.popularMovies || []}
            onSelect={select} onPlay={item => onWatchMovie?.(item)} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} top10Ids={movieTop10Ids} />
          <Top10Row title="Top 10 Movies Today" items={home.popularMovies || []}
            onSelect={select} onPlay={item => onWatchMovie?.(item)} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} />
          <ContentRow title="Top Rated Movies" items={topRatedMovies}
            onSelect={select} onPlay={item => onWatchMovie?.(item)} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} />
          {isHome && <><ContentRow title="Popular TV Shows" items={home.popularTV || []} type="tv"
            onSelect={item => onSelectTV?.(item)} onPlay={item => onSelectTV?.(item)} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} top10Ids={tvTop10Ids} />
          <Top10Row title="Top 10 TV Shows Today" items={home.popularTV || []} type="tv"
            onSelect={item => onSelectTV?.(item)} onPlay={item => onSelectTV?.(item)} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} top10Ids={tvTop10Ids} />
          <ContentRow title="Top Rated TV Shows" items={home.topRatedTV || []} type="tv"
            onSelect={item => onSelectTV?.(item)} onPlay={item => onSelectTV?.(item)} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} top10Ids={tvTop10Ids} />
          </>}
          {genreRows.map(row => (
            <ContentRow key={row.id} title={row.label} items={row.items}
              onSelect={select} onPlay={item => onWatchMovie?.(item)} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} top10Ids={movieTop10Ids} />
          ))}
          {isHome && (home.tvGenreRows || []).map(row => (
            <ContentRow key={`tv-${row.id}`} title={row.label} items={row.items} type="tv"
              onSelect={item => onSelectTV?.(item)} onPlay={item => onSelectTV?.(item)} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} top10Ids={tvTop10Ids} />
          ))}
        </div>

      {infoMovie && (
        <MovieDetails
          details={infoMovie.details}
          fallback={infoMovie.item}
          loading={infoMovie.loading}
          error={infoMovie.error}
          onClose={closeMoreInfo}
          onWatch={watchFromInfo}
          onRelatedSelect={item => openMoreInfo(item)}
          isSaved={savedItems.has(`MOVIE:${infoMovie.item.id}`)}
          onToggleList={() => toggleList(infoMovie.item, 'movie')}
          listBusy={libraryBusy}
        />
      )}
    </div>
  )
}
