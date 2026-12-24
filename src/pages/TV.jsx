import React, { useState, useEffect } from 'react'
import { api } from '../lib/api.js'
import MediaGrid from '../components/MediaGrid.jsx'
import SeasonPicker from '../components/SeasonPicker.jsx'
import DiscoveryFilters from '../components/DiscoveryFilters.jsx'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import { dedupeMedia } from '../lib/catalogQuality.js'
import { getYearOptions } from '../lib/discovery.js'
import styles from './TV.module.css'

function persist(key, val) { try { sessionStorage.setItem(key, JSON.stringify(val)) } catch {} }
function hydrate(key) { try { const v = sessionStorage.getItem(key); return v ? JSON.parse(v) : null } catch { return null } }

const TV_SORT_OPTIONS = [
  { value: 'popularity.desc', label: 'Most popular' },
  { value: 'vote_average.desc', label: 'Top rated' },
  { value: 'first_air_date.desc', label: 'Newest first' },
  { value: 'first_air_date.asc', label: 'Oldest first' },
]

export default function TV({
  initialShow = null,
  initialEpisode = null,
  onInitialShowHandled,
  onWatchEpisode,
  onSignIn,
}) {
  const { isAuthenticated } = useCustomerAuth()
  const { watchlist, addToWatchlist, removeFromWatchlist } = useCustomerLibrary()
  const [libraryBusy, setLibraryBusy] = useState(false)
  const [query, setQuery] = useState(() => hydrate('tv_query') || '')
  const [submittedQuery, setSubmittedQuery] = useState(() => hydrate('tv_query') || '')
  const [results, setResults] = useState([])
  const [filters, setFilters] = useState({ genre: 'all', year: 'all', rating: 'all', sort: 'popularity.desc' })
  const [genres, setGenres] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasSearched, setHasSearched] = useState(() => Boolean(hydrate('tv_query')))
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalResults, setTotalResults] = useState(0)
  const [searchError, setSearchError] = useState('')
  const [retrySearch, setRetrySearch] = useState(0)
  const [searchRun, setSearchRun] = useState(0)
  const [selected, setSelected] = useState(() => initialShow || hydrate('tv_selected'))
  const [showPicker, setShowPicker] = useState(() => Boolean(initialShow || hydrate('tv_selected')))
  const filtersApplied = filters.genre !== 'all'
    || filters.year !== 'all'
    || filters.rating !== 'all'
    || filters.sort !== 'popularity.desc'
  const savedItems = new Set(watchlist.map(item => `${item.mediaType}:${item.tmdbId}`))

  useEffect(() => {
    let active = true
    api.tvGenres()
      .then(data => {
        if (active) setGenres(data.genres || [])
      })
      .catch(error => {
        if (active) setSearchError(error.message || 'TV genres are unavailable.')
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setSearchError('')
    const isFiltered = hasSearched
      || filters.genre !== 'all'
      || filters.year !== 'all'
      || filters.rating !== 'all'
      || filters.sort !== 'popularity.desc'
    const request = isFiltered
      ? api.discoverTV({
        page,
        genre: filters.genre === 'all' ? undefined : filters.genre,
        year: filters.year === 'all' ? undefined : filters.year,
        rating: filters.rating === 'all' ? undefined : filters.rating,
        sort: filters.sort,
        query: submittedQuery,
      }, { signal: controller.signal })
      : api.trendingTV(page, { signal: controller.signal })

    request.then(data => {
      setResults(dedupeMedia(data.results || [], 'tv'))
      setTotalPages(Math.min(data.total_pages || 1, 500))
      setTotalResults(data.total_results || 0)
    }).catch(error => {
      if (error.name !== 'AbortError') {
        setResults([])
        setTotalPages(1)
        setTotalResults(0)
        setSearchError(error.message || 'TV discovery is unavailable.')
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [filters.genre, filters.rating, filters.sort, filters.year, hasSearched, page, retrySearch, searchRun, submittedQuery])

  // If user had a show selected + episode playing on last visit, restore it
  useEffect(() => {
    if (!initialShow) return
    setSelected(initialShow)
    persist('tv_selected', initialShow)
    setShowPicker(true)
    if (initialEpisode?.season && initialEpisode?.episode) {
      handlePlay(initialEpisode.season, initialEpisode.episode, initialShow)
    }
    onInitialShowHandled?.()
  }, [initialShow])

  async function search(e) {
    e.preventDefault()
    const q = query.trim()
    if (!q) return
    setResults([])
    setHasSearched(true)
    setPage(1)
    setFilters({ genre: 'all', year: 'all', rating: 'all', sort: 'popularity.desc' })
    setSubmittedQuery(q)
    persist('tv_query', q)
    setSearchRun(run => run + 1)
  }

  function changeFilters(nextFilters) {
    setFilters(nextFilters)
    setPage(1)
  }

  function selectShow(item) {
    setSelected(item)
    persist('tv_selected', item)
    setShowPicker(true)
    setTimeout(() => {
      document.getElementById('season-picker-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
  }

  function handlePlay(season, episode, show = selected) {
    if (!show) return
    onWatchEpisode?.(show.id, season, episode, show)
  }

  async function toggleList(item) {
    if (!isAuthenticated) {
      onSignIn?.()
      return
    }
    setLibraryBusy(true)
    try {
      if (savedItems.has(`TV:${item.id}`)) {
        await removeFromWatchlist('TV', item.id)
      } else {
        await addToWatchlist({
          mediaType: 'TV',
          tmdbId: item.id,
          title: item.name,
          posterPath: item.poster_path || null,
        })
      }
    } catch {
      // The shared library context surfaces request errors in the app shell.
    } finally {
      setLibraryBusy(false)
    }
  }

  return (
    <div>
      <section className={styles.discovery}>
        <div className={styles.discoveryIntro}>
          <h1>TV Series</h1>
          <p>Explore TV series and choose a season to start watching.</p>
        </div>
        <form className={styles.searchRow} onSubmit={search}>
          <label className={styles.searchLabel} htmlFor="tv-search">Search shows</label>
          <div className={styles.searchControls}>
            <input
              id="tv-search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search by series title…"
              className={styles.input}
            />
            <button type="submit" className={styles.btn}>Search</button>
          </div>
        </form>
      </section>

      {selected && showPicker && (
        <div id="season-picker-anchor">
          <SeasonPicker
            show={selected}
            onPlay={handlePlay}
            isSaved={savedItems.has(`TV:${selected.id}`)}
            onToggleList={() => toggleList(selected)}
            libraryBusy={libraryBusy}
            onSelectRelated={selectShow}
          />
        </div>
      )}

      <section className={styles.results}>
        <div className={styles.resultsHeading}>
          <div>
            <span className={styles.eyebrow}>{hasSearched ? 'Search results' : 'Automatic discovery'}</span>
            <h2 className={styles.sectionLabel}>
              {hasSearched ? 'Shows matching your search' : filtersApplied ? 'Discover TV series' : 'Trending now'}
            </h2>
          </div>
          {!loading && (
            <span className={styles.resultsCount}>
              {totalResults.toLocaleString()} {totalResults === 1 ? 'show' : 'shows'}
            </span>
          )}
        </div>
        <DiscoveryFilters
          genres={genres}
          years={getYearOptions()}
          value={filters}
          onChange={changeFilters}
          sortOptions={TV_SORT_OPTIONS}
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
          type="tv"
          loading={loading}
          emptyMessage={searchError ? 'TV discovery is unavailable.' : 'No TV series match these filters.'}
          onSelect={selectShow}
          savedItems={savedItems}
          onToggleList={toggleList}
          libraryBusy={libraryBusy}
        />
        {!loading && !searchError && totalPages > 1 && (
          <div className={styles.pagination} aria-label="TV series pages">
            <button type="button" disabled={page <= 1} onClick={() => setPage(current => current - 1)}>Previous</button>
            <span>Page {page} of {totalPages.toLocaleString()}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage(current => current + 1)}>Next</button>
          </div>
        )}
      </section>
    </div>
  )
}
