import React, { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { combineMediaPages, DISCOVERY_CATEGORIES, normalizeSearchQuery } from '../lib/discoverySearch.js'
import { getYearOptions } from '../lib/discovery.js'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import { buildDiscoverSearch, DISCOVER_DEFAULT_FILTERS, parseDiscoverUrl } from '../lib/discoverUrl.js'
import DiscoveryFilters from '../components/DiscoveryFilters.jsx'
import MediaCard from '../components/MediaCard.jsx'
import MovieDetails from '../components/MovieDetails.jsx'
import styles from './Discover.module.css'

const INITIAL_FILTERS = { ...DISCOVER_DEFAULT_FILTERS }
const SORT_OPTIONS = [
  { value: 'popularity.desc', label: 'Most popular' },
  { value: 'vote_average.desc', label: 'Top rated' },
  { value: 'primary_release_date.desc', label: 'Latest releases' },
  { value: 'primary_release_date.asc', label: 'Oldest releases' },
]

function readUrlState() {
  try {
    return parseDiscoverUrl(window.location.search)
  } catch {
    return parseDiscoverUrl('')
  }
}

function readStoredQuery() {
  try {
    return sessionStorage.getItem('discover_query') || ''
  } catch {
    return ''
  }
}

function categoryRequest(category, page, type = 'all', options) {
  switch (category) {
    case 'trending':
      return type === 'tv' ? api.trendingTV(page, options) : type === 'movie' ? api.trendingMovies(page, options) : Promise.all([
        api.trendingMovies(page, options),
        api.trendingTV(page, options),
      ])
    case 'popular-movies': return api.popularMovies(page, options)
    case 'popular-tv': return api.popularTV(page, options)
    case 'top-rated-movies': return api.topRatedMovies(page, options)
    case 'top-rated-tv': return api.topRatedTV(page, options)
    case 'upcoming-movies': return api.upcomingMovies(page, options)
    case 'recently-released': return api.recentlyReleasedMovies(page, options)
    default: return Promise.all([api.trendingMovies(page), api.trendingTV(page)])
  }
}

function categoryMediaType(category) {
  return DISCOVERY_CATEGORIES.find(item => item.id === category)?.type || 'all'
}

// onSignIn is accepted for compatibility; guests now save to My List on
// this device instead of being sent to sign in.
export default function Discover({ onSelectTV, onWatchMovie, onSignIn, initialQuery }) {
  const { watchlist, addToWatchlist, removeFromWatchlist } = useCustomerLibrary()
  // Initialise from the URL (?q=&type=&genre=&year=&rating=&sort=&lang=).
  // A fresh header search (initialQuery) wins over a stale URL query.
  const [initialUrlState] = useState(readUrlState)
  const initialQueryValue = normalizeSearchQuery(initialQuery || '')
    ? initialQuery
    : initialUrlState.query || (initialQuery !== undefined ? '' : readStoredQuery())
  const [queryInput, setQueryInput] = useState(initialQueryValue)
  const [submittedQuery, setSubmittedQuery] = useState(() => normalizeSearchQuery(initialQueryValue))
  const [mediaType, setMediaType] = useState(initialUrlState.type)
  const [category, setCategory] = useState('trending')
  const [filters, setFilters] = useState(initialUrlState.filters)
  const [genres, setGenres] = useState([])
  const [items, setItems] = useState([])
  const [totalResults, setTotalResults] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [searchRun, setSearchRun] = useState(0)
  const [suggestions, setSuggestions] = useState([])
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [suggestionsLoading, setSuggestionsLoading] = useState(false)
  const [suggestionsError, setSuggestionsError] = useState(false)
  const [activeSuggestion, setActiveSuggestion] = useState(-1)
  const [libraryBusy, setLibraryBusy] = useState(false)
  const [movieDetails, setMovieDetails] = useState(null)
  const [movieDetailsLoading, setMovieDetailsLoading] = useState(false)
  const [movieDetailsError, setMovieDetailsError] = useState('')
  const suggestionRequest = useRef(0)
  const isSearching = Boolean(submittedQuery)
  const savedItems = useMemo(
    () => new Set(watchlist.map(item => `${item.mediaType}:${item.tmdbId}`)),
    [watchlist],
  )

  // Persist search + type + filters in the URL so a reload or shared link
  // restores this exact view. Defaults are omitted; unrelated params stay.
  useEffect(() => {
    try {
      const nextSearch = buildDiscoverSearch(window.location.search, {
        query: submittedQuery,
        type: mediaType,
        filters,
      })
      if (nextSearch !== window.location.search) {
        window.history.replaceState(
          window.history.state,
          '',
          `${window.location.pathname}${nextSearch}${window.location.hash}`,
        )
      }
    } catch {
      // URL persistence is best-effort.
    }
  }, [submittedQuery, mediaType, filters])

  useEffect(() => {
    let active = true
    const requests = mediaType === 'all'
      ? [api.movieGenres(), api.tvGenres()]
      : [mediaType === 'movie' ? api.movieGenres() : api.tvGenres()]
    Promise.allSettled(requests).then(results => {
      if (!active) return
      const loaded = results.flatMap(result => (
        result.status === 'fulfilled' ? result.value.genres || [] : []
      ))
      const uniqueGenres = new Map(loaded.map(genre => [genre.id, genre]))
      setGenres([...uniqueGenres.values()].sort((a, b) => a.name.localeCompare(b.name)))
    })
    return () => { active = false }
  }, [mediaType])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')

    async function loadResults() {
      try {
        if (isSearching) {
          const params = {
            page,
            genre: filters.genre === 'all' ? undefined : filters.genre,
            year: filters.year === 'all' ? undefined : filters.year,
            rating: filters.rating === 'all' ? undefined : filters.rating,
            language: !filters.language || filters.language === 'all' ? undefined : filters.language,
            sort: filters.sort,
            query: submittedQuery,
          }
          const requests = mediaType === 'all'
            ? [
              { type: 'movie', request: api.discoverMovies(params, { signal: controller.signal }) },
              { type: 'tv', request: api.discoverTV(params, { signal: controller.signal }) },
            ]
            : [{
              type: mediaType,
              request: (mediaType === 'movie' ? api.discoverMovies : api.discoverTV)(
                params,
                { signal: controller.signal },
              ),
            }]
          const responses = await Promise.allSettled(requests.map(entry => entry.request))
          if (controller.signal.aborted) return
          const successful = responses.flatMap((response, index) => (
            response.status === 'fulfilled'
              ? [{ type: requests[index].type, data: response.value }]
              : []
          ))
          if (!successful.length) {
            throw responses.find(response => response.status === 'rejected')?.reason
              || new Error('Search results are unavailable.')
          }
          const combined = combineMediaPages(successful, filters.sort)
          setItems(combined.results)
          setTotalResults(combined.totalResults)
          setTotalPages(combined.totalPages)
          if (successful.length !== requests.length) {
            setError('Some results could not be loaded. Showing the available results.')
          }
          return
        }

        if (category === 'trending' && mediaType === 'all') {
          const responses = await Promise.allSettled([
            api.trendingMovies(page, { signal: controller.signal }),
            api.trendingTV(page, { signal: controller.signal }),
          ])
          if (controller.signal.aborted) return
          const successful = responses.flatMap((response, index) => (
            response.status === 'fulfilled'
              ? [{ type: index === 0 ? 'movie' : 'tv', data: response.value }]
              : []
          ))
          if (!successful.length) {
            throw responses[0].reason || responses[1].reason || new Error('Trending titles are unavailable.')
          }
          const combined = combineMediaPages(successful)
          setItems(combined.results)
          setTotalResults(combined.totalResults)
          setTotalPages(combined.totalPages)
          if (successful.length !== responses.length) {
            setError('Some trending titles could not be loaded. Showing the available titles.')
          }
          return
        }

        const categoryType = categoryMediaType(category) === 'all' ? mediaType : categoryMediaType(category)
        const response = await categoryRequest(category, page, categoryType, { signal: controller.signal })
        if (controller.signal.aborted) return
        if (Array.isArray(response)) {
          const combined = combineMediaPages([
            { type: 'movie', data: response[0] },
            { type: 'tv', data: response[1] },
          ])
          setItems(combined.results)
          setTotalResults(combined.totalResults)
          setTotalPages(combined.totalPages)
          return
        }
        if (controller.signal.aborted) return
        const type = categoryType === 'all' ? 'movie' : categoryType
        const combined = combineMediaPages([{ type, data: response }])
        setItems(combined.results)
        setTotalResults(combined.totalResults)
        setTotalPages(combined.totalPages)
      } catch (requestError) {
        if (controller.signal.aborted) return
        setItems([])
        setTotalResults(0)
        setTotalPages(1)
        setError(requestError?.message || 'Discovery results are unavailable.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadResults()
    return () => controller.abort()
  }, [category, filters, isSearching, mediaType, page, retry, searchRun, submittedQuery])

  useEffect(() => {
    const query = normalizeSearchQuery(queryInput)
    if (!suggestionsOpen || query.length < 2) {
      setSuggestions([])
      setSuggestionsLoading(false)
      setSuggestionsError(false)
      return undefined
    }

    const requestId = ++suggestionRequest.current
    const controller = new AbortController()
    setSuggestionsLoading(true)
    setSuggestionsError(false)
    const timer = window.setTimeout(async () => {
      const requests = mediaType === 'all'
        ? [
          { type: 'movie', request: api.searchMovies(query, 1, { signal: controller.signal }) },
          { type: 'tv', request: api.searchTV(query, 1, { signal: controller.signal }) },
        ]
        : [{
          type: mediaType,
          request: (mediaType === 'movie' ? api.searchMovies : api.searchTV)(
            query,
            1,
            { signal: controller.signal },
          ),
        }]
      const responses = await Promise.allSettled(requests.map(entry => entry.request))
      if (controller.signal.aborted || suggestionRequest.current !== requestId) return
      const succeeded = responses.some(response => response.status === 'fulfilled')
      setSuggestions(responses.flatMap((response, index) => (
        response.status === 'fulfilled'
          ? (response.value.results || []).slice(0, 5).map(item => ({
            ...item,
            media_type: requests[index].type,
          }))
          : []
      )))
      setSuggestionsError(!succeeded)
      setSuggestionsLoading(false)
    }, 250)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [mediaType, queryInput, suggestionsOpen])

  useEffect(() => {
    if (!movieDetails) return undefined
    const controller = new AbortController()
    setMovieDetailsLoading(true)
    setMovieDetailsError('')
    api.moviePresentationDetails(movieDetails.id, { signal: controller.signal })
      .then(details => {
        if (!controller.signal.aborted) setMovieDetails(current => current?.id === details.id
          ? { ...current, details }
          : current)
      })
      .catch(requestError => {
        if (!controller.signal.aborted) setMovieDetailsError(requestError.message || 'Movie details are unavailable.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setMovieDetailsLoading(false)
      })
    return () => controller.abort()
  }, [movieDetails?.id])

  function runSearch(event) {
    event.preventDefault()
    const query = normalizeSearchQuery(queryInput)
    setSuggestionsOpen(false)
    setActiveSuggestion(-1)
    if (!query) {
      resetSearch()
      return
    }
    setCategory('trending')
    setSubmittedQuery(query)
    setPage(1)
    setError('')
    try { sessionStorage.setItem('discover_query', query) } catch {}
    setSearchRun(value => value + 1)
  }

  function resetSearch() {
    setQueryInput('')
    setSubmittedQuery('')
    setCategory('trending')
    setMediaType('all')
    setFilters(INITIAL_FILTERS)
    setPage(1)
    setSuggestions([])
    setSuggestionsError(false)
    setSuggestionsOpen(false)
    setError('')
    try { sessionStorage.removeItem('discover_query') } catch {}
  }

  function selectCategory(nextCategory) {
    const type = categoryMediaType(nextCategory)
    setCategory(nextCategory)
    setSubmittedQuery('')
    setQueryInput('')
    if (type !== 'all') setMediaType(type)
    setFilters(INITIAL_FILTERS)
    setPage(1)
    try { sessionStorage.removeItem('discover_query') } catch {}
  }

  function selectItem(item) {
    setSuggestionsOpen(false)
    if (item.media_type === 'tv') {
      onSelectTV?.(item)
    } else {
      setMovieDetails({ ...item, details: null })
    }
  }

  function chooseSuggestion(item) {
    setQueryInput(item.title || item.name || '')
    selectItem(item)
  }

  function handleSearchKeyDown(event) {
    if (event.key === 'Escape') {
      setSuggestionsOpen(false)
      setActiveSuggestion(-1)
    } else if (event.key === 'ArrowDown' && suggestions.length) {
      event.preventDefault()
      setActiveSuggestion(index => Math.min(index + 1, suggestions.length - 1))
    } else if (event.key === 'ArrowUp' && suggestions.length) {
      event.preventDefault()
      setActiveSuggestion(index => Math.max(index - 1, 0))
    } else if (event.key === 'Enter' && activeSuggestion >= 0 && suggestions[activeSuggestion]) {
      event.preventDefault()
      chooseSuggestion(suggestions[activeSuggestion])
    }
  }

  async function toggleList(item, type) {
    const mediaTypeKey = type === 'tv' ? 'TV' : 'MOVIE'
    setLibraryBusy(true)
    try {
      if (savedItems.has(`${mediaTypeKey}:${item.id}`)) {
        await removeFromWatchlist(mediaTypeKey, item.id)
      } else {
        await addToWatchlist({
          mediaType: mediaTypeKey,
          tmdbId: item.id,
          title: type === 'tv' ? item.name : item.title,
          posterPath: item.poster_path || null,
        })
      }
    } catch {
      // The shared library context surfaces request errors in the app shell.
    } finally {
      setLibraryBusy(false)
    }
  }

  const activeCategory = DISCOVERY_CATEGORIES.find(item => item.id === category)
  const title = isSearching
    ? `Results for “${submittedQuery}”`
    : activeCategory?.label || 'Trending'

  return (
    <div className={styles.page}>
      <section className={styles.intro}>
        <p className={styles.eyebrow}>Find your next story</p>
        <h1>Search & Discover</h1>
        <p className={styles.introText}>Explore movies and series across ALPHAPLAY, or search for a title you have in mind.</p>
        <form className={styles.searchForm} role="search" onSubmit={runSearch}>
          <label className={styles.srOnly} htmlFor="discover-search">Search movies and TV series</label>
          <div className={styles.searchBox}>
            <span className={styles.searchIcon} aria-hidden="true">⌕</span>
            <input
              id="discover-search"
              type="search"
              value={queryInput}
              onChange={event => {
                setQueryInput(event.target.value)
                setSuggestionsOpen(true)
                setActiveSuggestion(-1)
              }}
              onFocus={() => setSuggestionsOpen(true)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search movies and TV series"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={suggestionsOpen && suggestions.length > 0}
              aria-controls="discover-suggestions"
              aria-activedescendant={activeSuggestion >= 0 ? `discover-suggestion-${activeSuggestion}` : undefined}
              autoComplete="off"
            />
            {queryInput && (
              <button
                type="button"
                className={styles.clearInput}
                onClick={() => {
                  setQueryInput('')
                  setSuggestions([])
                  setSuggestionsOpen(false)
                }}
                aria-label="Clear search text"
              >
                ×
              </button>
            )}
            <button type="submit" className={styles.searchButton}>Search</button>
            {suggestionsOpen && normalizeSearchQuery(queryInput).length >= 2 && (
              <div className={styles.suggestions} id="discover-suggestions" role="listbox" aria-label="Search suggestions">
                {suggestionsLoading ? (
                  <p className={styles.suggestionStatus} role="status">Finding titles…</p>
                ) : suggestions.length > 0 ? suggestions.map((item, index) => (
                  <button
                    type="button"
                    id={`discover-suggestion-${index}`}
                    key={`${item.media_type}:${item.id}`}
                    className={`${styles.suggestion}${activeSuggestion === index ? ` ${styles.suggestionActive}` : ''}`}
                    role="option"
                    aria-selected={activeSuggestion === index}
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => chooseSuggestion(item)}
                  >
                    {item.poster_path
                      ? <img src={`https://image.tmdb.org/t/p/w92${item.poster_path}`} alt="" loading="lazy" />
                      : <span className={styles.suggestionPosterFallback}>A</span>}
                    <span className={styles.suggestionText}>
                      <strong>{item.title || item.name || 'Untitled'}</strong>
                      <span>{item.media_type === 'tv' ? 'TV Series' : 'Movie'}{(item.release_date || item.first_air_date) ? ` · ${(item.release_date || item.first_air_date).slice(0, 4)}` : ''}</span>
                    </span>
                  </button>
                )) : (
                  <p className={styles.suggestionStatus}>
                    {suggestionsError ? 'Suggestions are temporarily unavailable.' : 'No matching suggestions.'}
                  </p>
                )}
              </div>
            )}
          </div>
          {isSearching && (
            <button type="button" className={styles.resetSearch} onClick={resetSearch}>
              Clear search
            </button>
          )}
        </form>
      </section>

      <section className={styles.categories} aria-label="Discovery categories">
        <div className={styles.categoryHeader}>
          <div>
            <p className={styles.eyebrow}>Browse by category</p>
            <h2>Explore ALPHAPLAY</h2>
          </div>
          <label className={styles.mediaTypeControl}>
            <span>Media type</span>
            <select
              value={mediaType}
              onChange={event => {
                setMediaType(event.target.value)
                setCategory('trending')
                setPage(1)
              }}
              aria-label="Media type"
            >
              <option value="all">Movies & TV</option>
              <option value="movie">Movies</option>
              <option value="tv">TV Series</option>
            </select>
          </label>
        </div>
        <div className={styles.categoryList} role="group" aria-label="Discovery categories">
          {DISCOVERY_CATEGORIES
            .filter(item => mediaType === 'all' || item.type === 'all' || item.type === mediaType)
            .map(item => (
              <button
                key={item.id}
                type="button"
                className={`${styles.categoryButton}${category === item.id && !isSearching ? ` ${styles.categoryActive}` : ''}`}
                onClick={() => selectCategory(item.id)}
                aria-pressed={category === item.id && !isSearching}
              >
                {item.label}
              </button>
            ))}
        </div>
      </section>

      {isSearching && (
        <DiscoveryFilters
          genres={genres}
          years={getYearOptions()}
          value={filters}
          onChange={next => {
            setFilters(next)
            setPage(1)
          }}
          sortOptions={SORT_OPTIONS}
          onReset={() => setFilters(INITIAL_FILTERS)}
        />
      )}

      <section className={styles.results} aria-label="Discovery results">
        <div className={styles.resultsHeader}>
          <div>
            <p className={styles.eyebrow}>{isSearching ? 'Search results' : 'Curated from TMDB'}</p>
            <h2>{title}</h2>
          </div>
          {!loading && (
            <span className={styles.resultCount}>
              {totalResults.toLocaleString()} {totalResults === 1 ? 'title' : 'titles'}
            </span>
          )}
        </div>
        {error && (
          <p className={styles.error} role={items.length ? 'status' : 'alert'}>
            {error}
            {!items.length && (
              <button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>
            )}
          </p>
        )}
        {loading ? (
          <div className={styles.grid} role="status" aria-label="Loading titles">
            {Array.from({ length: 12 }).map((_, index) => <div key={index} className={styles.skeleton} />)}
          </div>
        ) : items.length ? (
          <div className={styles.grid}>
            {items.map(item => (
              <MediaCard
                key={`${item.media_type}:${item.id}`}
                item={item}
                type={item.media_type}
                onClick={selectItem}
                isSaved={savedItems.has(`${item.media_type === 'tv' ? 'TV' : 'MOVIE'}:${item.id}`)}
                onToggleList={toggleList}
                libraryBusy={libraryBusy}
                showMediaTypeBadge
              />
            ))}
          </div>
        ) : !error ? (
          <div className={styles.empty}>
            <span aria-hidden="true">⌕</span>
            <h3>{isSearching ? 'No titles found' : 'No titles available right now'}</h3>
            <p>{isSearching ? 'Try another title or adjust your filters.' : 'Choose another category to keep exploring.'}</p>
            {isSearching && <button type="button" onClick={resetSearch}>Clear search</button>}
          </div>
        ) : null}
        {!loading && !error && totalPages > 1 && (
          <nav className={styles.pagination} aria-label="Search result pages">
            <button type="button" disabled={page <= 1} onClick={() => setPage(current => current - 1)}>Previous</button>
            <span>Page {page} of {totalPages.toLocaleString()}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage(current => current + 1)}>Next</button>
          </nav>
        )}
      </section>

      {movieDetails && (
        <MovieDetails
          details={movieDetails.details}
          fallback={movieDetails}
          loading={movieDetailsLoading}
          error={movieDetailsError}
          onClose={() => setMovieDetails(null)}
          onWatch={onWatchMovie}
          onRelatedSelect={item => setMovieDetails({ ...item, details: null })}
          isSaved={savedItems.has(`MOVIE:${movieDetails.id}`)}
          onToggleList={() => toggleList(movieDetails, 'movie')}
          listBusy={libraryBusy}
        />
      )}
    </div>
  )
}
