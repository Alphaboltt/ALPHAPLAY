import React, { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { dedupeMedia } from '../lib/catalogQuality.js'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import MediaGrid from '../components/MediaGrid.jsx'
import styles from './BrowseByLanguage.module.css'

export const LANGUAGES = [
  ['en', 'English'], ['yo', 'Yoruba'], ['ha', 'Hausa'], ['ig', 'Igbo'],
  ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'],
  ['ja', 'Japanese'], ['ko', 'Korean'], ['zh', 'Chinese'], ['it', 'Italian'],
  ['pt', 'Portuguese'], ['ru', 'Russian'], ['ar', 'Arabic'], ['tr', 'Turkish'],
  ['th', 'Thai'], ['id', 'Indonesian'], ['vi', 'Vietnamese'], ['pl', 'Polish'],
  ['nl', 'Dutch'], ['sv', 'Swedish'], ['da', 'Danish'],
]

const SORTS = {
  movie: [
    ['popularity.desc', 'Most popular'],
    ['primary_release_date.desc', 'Newest first'],
    ['primary_release_date.asc', 'Oldest first'],
    ['original_title.asc', 'Title A-Z'],
    ['original_title.desc', 'Title Z-A'],
    ['vote_average.desc', 'Highest rated'],
  ],
  tv: [
    ['popularity.desc', 'Most popular'],
    ['first_air_date.desc', 'Newest first'],
    ['first_air_date.asc', 'Oldest first'],
    ['name.asc', 'Title A-Z'],
    ['name.desc', 'Title Z-A'],
    ['vote_average.desc', 'Highest rated'],
  ],
}

export default function BrowseByLanguage({ onSelectTV, onWatchMovie, onSignIn }) {
  const { isAuthenticated } = useCustomerAuth()
  const { watchlist, addToWatchlist, removeFromWatchlist } = useCustomerLibrary()
  const [type, setType] = useState('movie')
  const [language, setLanguage] = useState('en')
  const [sort, setSort] = useState('popularity.desc')
  const [page, setPage] = useState(1)
  const [items, setItems] = useState([])
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [libraryBusy, setLibraryBusy] = useState(false)
  const savedItems = useMemo(
    () => new Set(watchlist.map(item => `${item.mediaType}:${item.tmdbId}`)),
    [watchlist],
  )

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const request = type === 'movie'
      ? api.discoverMovies({ page, language, sort }, { signal: controller.signal })
      : api.discoverTV({ page, language, sort }, { signal: controller.signal })
    request.then(data => {
      setItems(dedupeMedia(data.results || [], type))
      setTotalPages(Math.min(data.total_pages || 1, 500))
    }).catch(err => {
      if (err.name !== 'AbortError') {
        setItems([])
        setError(err.message || 'Browse by language is unavailable right now.')
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [type, language, sort, page])

  function changeType(next) {
    setType(next)
    setSort('popularity.desc')
    setPage(1)
  }

  async function toggleList(item) {
    if (!isAuthenticated) { onSignIn?.(); return }
    const mediaType = type === 'tv' ? 'TV' : 'MOVIE'
    setLibraryBusy(true)
    try {
      if (savedItems.has(`${mediaType}:${item.id}`)) await removeFromWatchlist(mediaType, item.id)
      else await addToWatchlist({
        mediaType,
        tmdbId: item.id,
        title: type === 'tv' ? item.name : item.title,
        posterPath: item.poster_path || null,
      })
    } catch { /* library context surfaces errors */ } finally { setLibraryBusy(false) }
  }

  return (
    <section className={styles.page}>
      <p className={styles.eyebrow}>Every story. One destination.</p>
      <h1>Browse by Language</h1>
      <p className={styles.intro}>Original-language movies and series from the TMDB catalogue, labelled and deduped.</p>
      <div className={styles.controls}>
        <div className={styles.typeToggle} role="group" aria-label="Content type">
          <button type="button" aria-pressed={type === 'movie'} className={type === 'movie' ? styles.active : ''} onClick={() => changeType('movie')}>Movies</button>
          <button type="button" aria-pressed={type === 'tv'} className={type === 'tv' ? styles.active : ''} onClick={() => changeType('tv')}>TV Shows</button>
        </div>
        <label>
          Language
          <select value={language} onChange={e => { setLanguage(e.target.value); setPage(1) }}>
            {LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
        <label>
          Sort by
          <select value={sort} onChange={e => { setSort(e.target.value); setPage(1) }}>
            {SORTS[type].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <MediaGrid
        items={items}
        type={type}
        loading={loading}
        emptyMessage={error ? 'Titles are unavailable right now.' : 'No titles found for this language yet.'}
        onSelect={item => (type === 'tv' ? onSelectTV?.(item) : onWatchMovie?.(item))}
        savedItems={savedItems}
        onToggleList={toggleList}
        libraryBusy={libraryBusy}
      />
      {!loading && !error && totalPages > 1 && (
        <div className={styles.pagination} aria-label="Browse by language pages">
          <button type="button" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
          <span>Page {page} of {totalPages.toLocaleString()}</span>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>Next</button>
        </div>
      )}
    </section>
  )
}
