import React, { useState, useEffect, useRef } from 'react'
import { api } from '../lib/api.js'
import { loadHomepageDiscovery } from '../lib/homepageDiscovery.js'
import MediaGrid from '../components/MediaGrid.jsx'
import CinematicHero from '../components/CinematicHero.jsx'
import ContentRow from '../components/ContentRow.jsx'
import Top10Row from '../components/Top10Row.jsx'
import ContinueWatchingRow from '../components/ContinueWatchingRow.jsx'
import RecentlyAddedRow from '../components/RecentlyAddedRow.jsx'
import MovieDetails from '../components/MovieDetails.jsx'
import DiscoveryFilters from '../components/DiscoveryFilters.jsx'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import { getYearOptions } from '../lib/discovery.js'
import styles from './Movies.module.css'

function persist(key, val) {
  try { sessionStorage.setItem(key, JSON.stringify(val)) } catch {}
}
function hydrate(key) {
  try { const v = sessionStorage.getItem(key); return v ? JSON.parse(v) : null } catch { return null }
}

const MOVIE_SORT_OPTIONS = [
  { value: 'popularity.desc', label: 'Most popular' },
  { value: 'vote_average.desc', label: 'Top rated' },
  { value: 'primary_release_date.desc', label: 'Newest first' },
  { value: 'primary_release_date.asc', label: 'Oldest first' },
]

export default function Movies({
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
  const [query, setQuery] = useState(() => hydrate('mv_query') || '')
  const [submittedQuery, setSubmittedQuery] = useState(() => hydrate('mv_query') || '')
  const [results, setResults] = useState([])
  const [filters, setFilters] = useState({ genre: 'all', year: 'all', rating: 'all', sort: 'popularity.desc' })
  const [movieGenres, setMovieGenres] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasSearched, setHasSearched] = useState(() => Boolean(hydrate('mv_query')))
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalResults, setTotalResults] = useState(0)
  const [retrySearch, setRetrySearch] = useState(0)
  const [searchRun, setSearchRun] = useState(0)
  const [trendingMovies, setTrendingMovies] = useState([])
  const [topRatedMovies, setTopRatedMovies] = useState([])
  const [trendingTV, setTrendingTV] = useState([])
  const [discoveryLoading, setDiscoveryLoading] = useState(true)
  const [discoveryErrors, setDiscoveryErrors] = useState({ movies: '', tvSeries: '', recentlyAdded: '' })
  const [recentlyAddedMovies, setRecentlyAddedMovies] = useState([])
  const [searchError, setSearchError] = useState('')
  const [heroMovies, setHeroMovies] = useState([])
  const [heroIndex, setHeroIndex] = useState(0)
  const [heroDetails, setHeroDetails] = useState(null)
  const [infoMovie, setInfoMovie] = useState(null)
  const movieDetailsCache = useRef(new Map())
  const detailsRequests = useRef(new Map())
  const presentationDetailsCache = useRef(new Map())
  const presentationDetailsRequests = useRef(new Map())
  const infoRequestId = useRef(0)
  const heroMovie = heroMovies[heroIndex]
  const savedItems = new Set(watchlist.map(item => `${item.mediaType}:${item.tmdbId}`))

  useEffect(() => {
    let active = true
    loadHomepage(() => active)
    api.movieGenres()
      .then(data => {
        if (active) setMovieGenres(data.genres || [])
      })
      .catch(error => {
        if (active) setSearchError(error.message || 'Movie genres are unavailable.')
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!hasSearched) return undefined
    const controller = new AbortController()
    setLoading(true)
    setSearchError('')
    api.discoverMovies({
      page,
      genre: filters.genre === 'all' ? undefined : filters.genre,
      year: filters.year === 'all' ? undefined : filters.year,
      rating: filters.rating === 'all' ? undefined : filters.rating,
      sort: filters.sort,
      query: submittedQuery,
    }, { signal: controller.signal })
      .then(data => {
        setResults(data.results || [])
        setTotalPages(Math.min(data.total_pages || 1, 500))
        setTotalResults(data.total_results || 0)
      })
      .catch(error => {
        if (error.name !== 'AbortError') {
          setResults([])
          setTotalPages(1)
          setTotalResults(0)
          setSearchError(error.message || 'Movie discovery is unavailable.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [filters.genre, filters.rating, filters.sort, filters.year, hasSearched, page, retrySearch, searchRun, submittedQuery])

  useEffect(() => {
    if (!initialMovie) return
    select(initialMovie)
    onInitialMovieHandled?.()
  }, [initialMovie])

  useEffect(() => {
    if (!heroMovie) {
      setHeroDetails(null)
      return
    }
    let active = true
    setHeroDetails(movieDetailsCache.current.get(heroMovie.id) || null)
    getMovieDetails(heroMovie.id)
      .then(details => {
        if (active) setHeroDetails(details)
      })
      .catch(error => console.error(`Unable to load details for trending movie ${heroMovie.id}:`, error))
    return () => { active = false }
  }, [heroMovie?.id])

  function getMovieDetails(id) {
    const cached = movieDetailsCache.current.get(id)
    if (cached) return Promise.resolve(cached)

    const request = detailsRequests.current.get(id)
    if (request) return request

    const detailsRequest = api.movieDetails(id)
      .then(details => {
        movieDetailsCache.current.set(id, details)
        detailsRequests.current.delete(id)
        return details
      })
      .catch(error => {
        detailsRequests.current.delete(id)
        throw error
      })
    detailsRequests.current.set(id, detailsRequest)
    return detailsRequest
  }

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

  async function search(e) {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    setHasSearched(true)
    setResults([])
    setPage(1)
    setTotalPages(1)
    setTotalResults(0)
    setSearchError('')
    setFilters({ genre: 'all', year: 'all', rating: 'all', sort: 'popularity.desc' })
    setSubmittedQuery(q)
    persist('mv_query', q)
    setSearchRun(run => run + 1)
  }

  async function loadHomepage(isActive = () => true) {
    setDiscoveryLoading(true)
    const discovery = await loadHomepageDiscovery()
    if (isActive()) {
      setHeroMovies(discovery.heroMovies)
      setTrendingMovies(discovery.trendingMovies)
      setTopRatedMovies(discovery.topRatedMovies)
      setTrendingTV(discovery.trendingTV)
      setRecentlyAddedMovies(discovery.recentlyAdded)
      setDiscoveryErrors(discovery.errors)
      setHeroIndex(0)
      setDiscoveryLoading(false)
    }
  }

  function changeFilters(nextFilters) {
    setFilters(nextFilters)
    setPage(1)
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

  function scrollToRow(id) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const exploreTiles = [
    { label: 'Movies', hint: 'Trending this week', target: 'row-trending-movies' },
    { label: 'TV Shows', hint: 'Series everyone is watching', target: 'row-trending-tv' },
    { label: 'Top 10 Movies', hint: "Today's biggest titles", target: 'row-top10-movies' },
    { label: 'Top 10 TV', hint: 'The series chart', target: 'row-top10-tv' },
    { label: 'Top Rated', hint: 'Highest rated on AFLIX', target: 'row-top-rated' },
    { label: 'Recently Added', hint: 'Fresh in the catalogue', target: 'row-recently-added' },
  ]

  function openMoreInfo(item, knownDetails) {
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
  }

  function watchFromInfo(item) {
    closeMoreInfo()
    onWatchMovie?.(item)
  }

  return (
    <div className={styles.home}>
      <CinematicHero
        item={heroMovie}
        details={heroDetails}
        previewEnabled={!infoMovie && !hasSearched}
        index={heroIndex}
        total={heroMovies.length}
        onWatch={openMoreInfo}
        onMoreInfo={openMoreInfo}
        onPrevious={() => chooseHero(heroIndex - 1)}
        onNext={() => chooseHero(heroIndex + 1)}
        onChoose={chooseHero}
        loading={discoveryLoading}
        error={discoveryErrors.movies}
        onRetry={() => loadHomepage()}
      />

      <form className={styles.searchRow} onSubmit={search}>
        <div className={styles.searchHeading}>
          <span className={styles.searchEyebrow}>Find your next story</span>
          <label htmlFor="movie-search">Search movies</label>
        </div>
        <div className={styles.searchControls}>
          <input
            id="movie-search"
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search by movie title…"
            className={styles.input}
          />
          <button type="submit" className={styles.btn}>Search</button>
        </div>
      </form>

      {hasSearched ? (
        <section className={styles.searchResults}>
          <div className={styles.resultsHeading}>
            <div>
              <span className={styles.searchEyebrow}>Your next favorite</span>
              <h2 className={styles.sectionLabel}>Search results</h2>
            </div>
            {!loading && (
              <span className={styles.resultsCount}>
                {totalResults.toLocaleString()} {totalResults === 1 ? 'title' : 'titles'}
              </span>
            )}
          </div>
          <DiscoveryFilters
              genres={movieGenres}
              years={getYearOptions()}
              value={filters}
              onChange={changeFilters}
              sortOptions={MOVIE_SORT_OPTIONS}
              onReset={() => changeFilters({ genre: 'all', year: 'all', rating: 'all', sort: 'popularity.desc' })}
            />
          {searchError && (
            <p className={styles.discoveryError} role="alert">
              {searchError}
              <button type="button" onClick={() => setRetrySearch(value => value + 1)}>Retry</button>
            </p>
          )}
          <MediaGrid
            items={results}
            type="movie"
            loading={loading}
            emptyMessage={searchError ? 'Movie discovery is unavailable.' : 'No movies match your search and filters.'}
            onSelect={select}
            savedItems={savedItems}
            onToggleList={toggleList}
            libraryBusy={libraryBusy}
          />
          {!loading && !searchError && totalPages > 1 && (
            <div className={styles.pagination} aria-label="Movie search pages">
              <button type="button" disabled={page <= 1} onClick={() => setPage(current => current - 1)}>Previous</button>
              <span>Page {page} of {totalPages.toLocaleString()}</span>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage(current => current + 1)}>Next</button>
            </div>
          )}
        </section>
      ) : (
        <div className={styles.rows}>
          {discoveryLoading && (
            <p className={styles.discoveryStatus} role="status">Loading trending titles…</p>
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
          <div id="row-continue-watching">
            <ContinueWatchingRow
              isAuthenticated={isAuthenticated}
              onResume={onContinueWatching}
              onSignIn={onSignIn}
            />
          </div>
          <div id="row-recently-added">
            <RecentlyAddedRow
              items={recentlyAddedMovies}
              loading={discoveryLoading}
              error={discoveryErrors.recentlyAdded}
              onRetry={() => loadHomepage()}
              onSelect={select}
              savedItems={savedItems}
              onToggleList={toggleList}
              libraryBusy={libraryBusy}
            />
          </div>
          <div id="row-trending-movies">
            <ContentRow
              title="Movies Trending This Week"
              items={trendingMovies}
              onSelect={select}
              savedItems={savedItems}
              onToggleList={toggleList}
              libraryBusy={libraryBusy}
            />
          </div>
          <div id="row-top10-movies">
            <Top10Row
              title="Top 10 Movies Today"
              items={topRatedMovies}
              onSelect={select}
              savedItems={savedItems}
              onToggleList={toggleList}
              libraryBusy={libraryBusy}
            />
          </div>
          <div id="row-trending-tv">
            <ContentRow
              title="TV Trending This Week"
              items={trendingTV}
              type="tv"
              onSelect={item => onSelectTV?.(item)}
              savedItems={savedItems}
              onToggleList={toggleList}
              libraryBusy={libraryBusy}
            />
          </div>
          <div id="row-top10-tv">
            <Top10Row
              title="Top 10 TV Shows Today"
              items={[...trendingTV].sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0))}
              type="tv"
              onSelect={item => onSelectTV?.(item)}
              savedItems={savedItems}
              onToggleList={toggleList}
              libraryBusy={libraryBusy}
            />
          </div>
          <div id="row-top-rated">
            <ContentRow
              title="Top Rated"
              items={topRatedMovies}
              onSelect={select}
              savedItems={savedItems}
              onToggleList={toggleList}
              libraryBusy={libraryBusy}
            />
          </div>
          <section className={styles.explore} aria-label="Explore more">
            <h2 className={styles.exploreTitle}>Explore More</h2>
            <div className={styles.exploreGrid}>
              {exploreTiles.map(tile => (
                <button
                  key={tile.label}
                  type="button"
                  className={styles.exploreTile}
                  onClick={() => scrollToRow(tile.target)}
                >
                  <span className={styles.exploreTileLabel}>{tile.label}</span>
                  <span className={styles.exploreTileHint}>{tile.hint}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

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
