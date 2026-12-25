import React, { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'
import { dedupeMedia } from '../lib/catalogQuality.js'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import MediaGrid from '../components/MediaGrid.jsx'
import ContentRow from '../components/ContentRow.jsx'
import MovieDetails from '../components/MovieDetails.jsx'
import styles from './AnimePage.module.css'

// Real anime catalogue from TMDB: Animation genre (16) with Japanese as
// the original language, for both series and films.
const ANIMATION_GENRE_ID = 16
const ANIME_LANGUAGE = 'ja'

const SORT_OPTIONS = {
  tv: [
    { value: 'popularity.desc', label: 'Most popular' },
    { value: 'vote_average.desc', label: 'Top rated' },
    { value: 'first_air_date.desc', label: 'Newest first' },
  ],
  movie: [
    { value: 'popularity.desc', label: 'Most popular' },
    { value: 'vote_average.desc', label: 'Top rated' },
    { value: 'primary_release_date.desc', label: 'Newest first' },
  ],
}

export default function AnimePage({ onSelectTV, onWatchMovie, onSignIn }) {
  const { isAuthenticated } = useCustomerAuth()
  const { watchlist, addToWatchlist, removeFromWatchlist } = useCustomerLibrary()
  const [mediaType, setMediaType] = useState('tv')
  const [sort, setSort] = useState('popularity.desc')
  const [items, setItems] = useState([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalResults, setTotalResults] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [libraryBusy, setLibraryBusy] = useState(false)
  const [infoMovie, setInfoMovie] = useState(null)
  const infoRequestId = useRef(0)
  const savedItems = new Set(watchlist.map(item => `${item.mediaType}:${item.tmdbId}`))

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const params = {
      page,
      genre: ANIMATION_GENRE_ID,
      language: ANIME_LANGUAGE,
      sort,
    }
    const request = mediaType === 'tv'
      ? api.discoverTV(params, { signal: controller.signal })
      : api.discoverMovies(params, { signal: controller.signal })
    request
      .then(data => {
        setItems(dedupeMedia(data.results || []))
        setTotalPages(Math.min(data.total_pages || 1, 500))
        setTotalResults(data.total_results || 0)
      })
      .catch(requestError => {
        if (requestError.name !== 'AbortError') {
          setItems([])
          setTotalPages(1)
          setTotalResults(0)
          setError(requestError.message || 'Anime discovery is unavailable.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [mediaType, page, retry, sort])

  function changeMediaType(next) {
    setMediaType(next)
    setSort('popularity.desc')
    setPage(1)
    setItems([])
  }

  function openMoreInfo(item) {
    const requestId = ++infoRequestId.current
    setInfoMovie({ item, details: null, loading: true })
    api.moviePresentationDetails(item.id)
      .then(details => {
        if (infoRequestId.current === requestId) {
          setInfoMovie({ item, details, loading: false })
        }
      })
      .catch(requestError => {
        if (infoRequestId.current === requestId) {
          setInfoMovie({ item, details: null, loading: false, error: requestError.message })
        }
      })
  }

  function select(item) {
    if (mediaType === 'tv') onSelectTV?.(item)
    else openMoreInfo(item)
  }

  async function toggleList(item) {
    if (!isAuthenticated) {
      onSignIn?.()
      return
    }
    const libraryType = mediaType === 'tv' ? 'TV' : 'MOVIE'
    setLibraryBusy(true)
    try {
      if (savedItems.has(`${libraryType}:${item.id}`)) {
        await removeFromWatchlist(libraryType, item.id)
      } else {
        await addToWatchlist({
          mediaType: libraryType,
          tmdbId: item.id,
          title: mediaType === 'tv' ? item.name : item.title,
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
    <div className={styles.page}>
      <section className={styles.intro}>
        <p className={styles.eyebrow}>Japanese animation</p>
        <h1>Anime</h1>
        <p className={styles.introText}>
          Series and films from Japan, powered by TMDB. Pick a title for details,
          trailers and My List.
        </p>
        <div className={styles.controls}>
          <div className={styles.segmented} role="group" aria-label="Anime type">
            <button
              type="button"
              className={mediaType === 'tv' ? styles.segmentActive : ''}
              aria-pressed={mediaType === 'tv'}
              onClick={() => changeMediaType('tv')}
            >
              Series
            </button>
            <button
              type="button"
              className={mediaType === 'movie' ? styles.segmentActive : ''}
              aria-pressed={mediaType === 'movie'}
              onClick={() => changeMediaType('movie')}
            >
              Movies
            </button>
          </div>
          <label className={styles.sortControl}>
            <span>Sort</span>
            <select
              value={sort}
              onChange={event => {
                setSort(event.target.value)
                setPage(1)
              }}
            >
              {SORT_OPTIONS[mediaType].map(option => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          {!loading && !error && (
            <span className={styles.count}>
              {totalResults.toLocaleString()} {totalResults === 1 ? 'title' : 'titles'}
            </span>
          )}
        </div>
      </section>

      {error && (
        <p className={styles.error} role="alert">
          {error}
          <button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button>
        </p>
      )}

      {items[0]?.backdrop_path && (
        <section className={styles.hero}>
          <img src={`https://image.tmdb.org/t/p/w1280${items[0].backdrop_path}`} alt="" />
          <div className={styles.heroShade} />
          <div className={styles.heroCopy}>
            <h2>{items[0].name || items[0].title}</h2>
            <p>{items[0].overview}</p>
            <div className={styles.heroActions}>
              <button type="button" className={styles.heroPlay} onClick={() => select(items[0])}>▶ Play</button>
              <button type="button" className={styles.heroInfo} onClick={() => select(items[0])}>More Info</button>
            </div>
          </div>
        </section>
      )}
      <ContentRow title={mediaType === 'tv' ? 'Popular Anime Series' : 'Popular Anime Movies'} items={items} type={mediaType} onSelect={select} onPlay={select} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} />
      <ContentRow title="Top Rated Anime" items={[...items].sort((a,b)=>(b.vote_average||0)-(a.vote_average||0))} type={mediaType} onSelect={select} onPlay={select} savedItems={savedItems} onToggleList={toggleList} libraryBusy={libraryBusy} />
      <MediaGrid
        items={items}
        type={mediaType}
        loading={loading}
        emptyMessage={error ? 'Anime discovery is unavailable.' : 'No anime titles are available right now.'}
        onSelect={select}
        savedItems={savedItems}
        onToggleList={toggleList}
        libraryBusy={libraryBusy}
      />

      {!loading && !error && totalPages > 1 && (
        <div className={styles.pagination} aria-label="Anime pages">
          <button type="button" disabled={page <= 1} onClick={() => setPage(current => current - 1)}>
            Previous
          </button>
          <span>Page {page} of {totalPages.toLocaleString()}</span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage(current => current + 1)}>
            Next
          </button>
        </div>
      )}

      {infoMovie && (
        <MovieDetails
          details={infoMovie.details}
          fallback={infoMovie.item}
          loading={infoMovie.loading}
          error={infoMovie.error}
          onClose={() => {
            infoRequestId.current += 1
            setInfoMovie(null)
          }}
          onWatch={item => {
            setInfoMovie(null)
            onWatchMovie?.(item)
          }}
          onRelatedSelect={item => openMoreInfo(item)}
          isSaved={savedItems.has(`MOVIE:${infoMovie.item.id}`)}
          onToggleList={() => toggleList(infoMovie.item)}
          listBusy={libraryBusy}
        />
      )}
    </div>
  )
}
