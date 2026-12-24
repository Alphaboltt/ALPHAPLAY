import { useCallback, useEffect, useRef, useState } from 'react'
import { AdminApiError, adminApi } from '../lib/adminApi.js'

const STATUSES = ['DRAFT', 'PUBLISHED', 'HIDDEN', 'ARCHIVED']
const GENRES = [
  [28, 'Action'], [12, 'Adventure'], [16, 'Animation'], [35, 'Comedy'],
  [80, 'Crime'], [99, 'Documentary'], [18, 'Drama'], [10751, 'Family'],
  [14, 'Fantasy'], [36, 'History'], [27, 'Horror'], [10402, 'Music'],
  [9648, 'Mystery'], [10749, 'Romance'], [878, 'Science Fiction'],
  [53, 'Thriller'], [10752, 'War'], [37, 'Western'],
]
const GENRE_NAMES = new Map(GENRES)
const PAGE_SIZE = 10

function posterUrl(path) {
  return path ? `https://image.tmdb.org/t/p/w300${path}` : null
}

function formatDate(value, options = { year: 'numeric', month: 'short', day: 'numeric' }) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, options).format(date)
}

function getErrorMessage(error) {
  if (error instanceof AdminApiError) {
    if (error.status === 401) return 'Your administrator session has expired. Sign in again to continue.'
    if (error.status === 403) return 'This action is not permitted. Check your administrator access and try again.'
    if (error.status === 409) return error.message
    if (error.status === 400) return error.message
    return error.message
  }
  return 'The request could not be completed. Please try again.'
}

function Dialog({ title, children, onClose, wide = false }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="movie-dialog-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section
        className={`movie-dialog${wide ? ' movie-dialog-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="movie-dialog-title"
      >
        <div className="movie-dialog-heading">
          <div>
            <span className="eyebrow">ALPHAPLAY CATALOGUE</span>
            <h2 id="movie-dialog-title">{title}</h2>
          </div>
          <button className="movie-icon-button" type="button" aria-label="Close dialog" onClick={onClose}>×</button>
        </div>
        {children}
      </section>
    </div>
  )
}

function MovieSkeleton() {
  return (
    <div className="movie-table-wrap" aria-label="Loading movies">
      <table className="movie-table">
        <thead><tr><th>Movie</th><th>Release</th><th>Genres</th><th>Status</th><th>Featured</th><th>Updated</th><th /></tr></thead>
        <tbody>
          {Array.from({ length: 5 }, (_, index) => (
            <tr key={index} className="movie-skeleton-row">
              <td colSpan="7"><span /><span /><span /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function GenreList({ ids }) {
  if (!Array.isArray(ids) || ids.length === 0) return <span className="movie-muted">—</span>
  return (
    <span className="movie-genre-list">
      {ids.slice(0, 3).map(id => GENRE_NAMES.get(id) || `Genre ${id}`).join(', ')}
      {ids.length > 3 ? ` +${ids.length - 3}` : ''}
    </span>
  )
}

export default function MoviesPage() {
  const [items, setItems] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 })
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [genre, setGenre] = useState('')
  const [featured, setFeatured] = useState('')
  const [sortBy, setSortBy] = useState('updatedAt')
  const [sortOrder, setSortOrder] = useState('desc')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [activeActionId, setActiveActionId] = useState(null)
  const [priorityDraft, setPriorityDraft] = useState('')
  const [dialog, setDialog] = useState(null)
  const [importId, setImportId] = useState('')
  const [importing, setImporting] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const requestId = useRef(0)
  const searchTimer = useRef(null)

  const loadMovies = useCallback(async (nextPage = page) => {
    const currentRequest = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listMovies({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
        search,
        status,
        genre,
        featured,
        sortBy,
        sortOrder,
      })
      if (currentRequest !== requestId.current) return
      setItems(result.items)
      setPagination(result.pagination)
    } catch (requestError) {
      if (currentRequest === requestId.current) {
        setItems([])
        setError(getErrorMessage(requestError))
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }, [featured, genre, page, search, sortBy, sortOrder, status])

  useEffect(() => {
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => {
      loadMovies(page)
    }, search ? 250 : 0)
    return () => clearTimeout(searchTimer.current)
  }, [search, status, genre, featured, sortBy, sortOrder, page, loadMovies])

  useEffect(() => () => clearTimeout(searchTimer.current), [])

  async function refresh() {
    await loadMovies(page)
  }

  async function openDetails(movie) {
    setDialog({ type: 'details', movie: null })
    setDetailLoading(true)
    setError('')
    try {
      const result = await adminApi.getMovie(movie.id)
      setDialog({ type: 'details', movie: result.item })
    } catch (requestError) {
      setDialog(null)
      setError(getErrorMessage(requestError))
    } finally {
      setDetailLoading(false)
    }
  }

  async function importMovie(event) {
    event.preventDefault()
    const tmdbId = Number(importId)
    if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) {
      setError('Enter a valid positive integer TMDB movie ID.')
      return
    }

    setImporting(true)
    setError('')
    setNotice('')
    try {
      const result = await adminApi.importMovie(tmdbId)
      setDialog({ type: 'import-result', movie: result.entry, restored: result.restored })
      setImportId('')
      setPage(1)
      await loadMovies(1)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setImporting(false)
    }
  }

  async function updateMovie(movie, changes, successMessage) {
    setBusyId(movie.id)
    setError('')
    setNotice('')
    setActiveActionId(null)
    try {
      await adminApi.updateMovie(movie.id, changes)
      setNotice(successMessage)
      await loadMovies(page)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setBusyId(null)
    }
  }

  async function archiveMovie(movie) {
    setBusyId(movie.id)
    setError('')
    setNotice('')
    try {
      const result = await adminApi.archiveMovie(movie.id)
      setDialog(null)
      setNotice(`${result.item.title} was archived.`)
      await loadMovies(page)
    } catch (requestError) {
      setDialog(null)
      setError(getErrorMessage(requestError))
    } finally {
      setBusyId(null)
    }
  }

  function changeSort(field) {
    if (field === sortBy) {
      setSortOrder(value => value === 'asc' ? 'desc' : 'asc')
    } else {
      setSortBy(field)
      setSortOrder(field === 'title' ? 'asc' : 'desc')
    }
    setPage(1)
  }

  function clearFilters() {
    setSearch('')
    setStatus('')
    setGenre('')
    setFeatured('')
    setPage(1)
  }

  const totalPages = pagination.totalPages

  return (
    <section className="movies-page page-enter">
      <div className="page-heading movies-heading">
        <div>
          <div className="eyebrow">CATALOG MANAGEMENT</div>
          <h1>Movies</h1>
          <p>Manage ALPHAPLAY catalogue visibility and featured selections.</p>
        </div>
        <button className="admin-primary-button" type="button" onClick={() => {
          setError('')
          setNotice('')
          setImportId('')
          setDialog({ type: 'import' })
        }}>
          <span aria-hidden="true">＋</span> Import movie
        </button>
      </div>

      <div className="movies-summary-row">
        <div className="movies-total-card">
          <span className="movies-total-mark" aria-hidden="true">MV</span>
          <span><strong>{loading && pagination.total === 0 ? '—' : pagination.total.toLocaleString()}</strong><small>catalogue titles</small></span>
        </div>
        <span className="movies-source-note"><span /> TMDB metadata · ALPHAPLAY-managed settings</span>
      </div>

      {error && <div className="admin-feedback admin-feedback-error" role="alert">{error}</div>}
      {notice && <div className="admin-feedback admin-feedback-success" role="status">{notice}</div>}

      <div className="movies-toolbar">
        <label className="movies-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search title or TMDB ID"
            aria-label="Search by movie title or TMDB ID"
          />
          {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}>×</button>}
        </label>
        <label className="movies-select-wrap">
          <span>Status</span>
          <select value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}>
            <option value="">All statuses</option>
            {STATUSES.map(value => <option key={value} value={value}>{value[0] + value.slice(1).toLowerCase()}</option>)}
          </select>
        </label>
        <label className="movies-select-wrap">
          <span>Genre</span>
          <select value={genre} onChange={event => { setGenre(event.target.value); setPage(1) }}>
            <option value="">All genres</option>
            {GENRES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="movies-select-wrap">
          <span>Featured</span>
          <select value={featured} onChange={event => { setFeatured(event.target.value); setPage(1) }}>
            <option value="">All</option>
            <option value="true">Featured</option>
            <option value="false">Not featured</option>
          </select>
        </label>
        <label className="movies-select-wrap movies-sort-select">
          <span>Sort by</span>
          <select value={`${sortBy}:${sortOrder}`} onChange={event => {
            const [field, order] = event.target.value.split(':')
            setSortBy(field)
            setSortOrder(order)
            setPage(1)
          }}>
            <option value="updatedAt:desc">Recently updated</option>
            <option value="title:asc">Title A–Z</option>
            <option value="title:desc">Title Z–A</option>
            <option value="tmdbId:asc">TMDB ID low to high</option>
            <option value="tmdbId:desc">TMDB ID high to low</option>
            <option value="createdAt:desc">Recently added</option>
            <option value="displayOrder:asc">Display priority</option>
          </select>
        </label>
        <button className="movies-reset-button" type="button" onClick={clearFilters}>Reset</button>
      </div>

      <div className="movies-results-line">
        <span>{loading ? 'Loading catalogue…' : `${pagination.total.toLocaleString()} ${pagination.total === 1 ? 'movie' : 'movies'}`}</span>
        <button className="movies-refresh-button" type="button" onClick={refresh} disabled={loading}>↻ Refresh</button>
      </div>

      {loading ? <MovieSkeleton /> : items.length === 0 ? (
        <div className="movies-empty-state">
          <span className="movies-empty-mark" aria-hidden="true">MV</span>
          <h2>{error ? 'Catalogue unavailable' : (search || status || genre || featured ? 'No matching movies' : 'Your catalogue is ready')}</h2>
          <p>{error
            ? 'The catalogue could not be loaded. Check your administrator session and try again.'
            : (search || status || genre || featured
              ? 'Try adjusting your search or filters.'
              : 'Import a movie from TMDB to create its ALPHAPLAY catalogue entry.')}</p>
          {!error && (search || status || genre || featured)
            ? <button className="admin-secondary-button" type="button" onClick={clearFilters}>Clear filters</button>
            : !error && <button className="admin-primary-button" type="button" onClick={() => setDialog({ type: 'import' })}>＋ Import movie</button>}
        </div>
      ) : (
        <>
          <div className="movie-table-wrap">
            <table className="movie-table">
              <thead>
                <tr>
                  <th><button type="button" onClick={() => changeSort('title')}>Movie <span>{sortBy === 'title' ? (sortOrder === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>
                  <th>Release</th>
                  <th>Genres</th>
                  <th>Status</th>
                  <th>Featured</th>
                  <th><button type="button" onClick={() => changeSort('updatedAt')}>Last updated <span>{sortBy === 'updatedAt' ? (sortOrder === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map(movie => {
                  const archived = movie.status === 'ARCHIVED'
                  const poster = posterUrl(movie.posterPath)
                  return (
                    <tr key={movie.id}>
                      <td>
                        <div className="movie-title-cell">
                          <span className="movie-poster">
                            {poster
                              ? <img src={poster} alt="" loading="lazy" />
                              : <span aria-hidden="true">{movie.title.slice(0, 2).toUpperCase()}</span>}
                          </span>
                          <span className="movie-title-copy">
                            <strong title={movie.title}>{movie.title}</strong>
                            <small>TMDB ID {movie.tmdbId}</small>
                          </span>
                        </div>
                      </td>
                      <td className="movie-secondary-cell">{formatDate(movie.releaseDate, { year: 'numeric' })}</td>
                      <td><GenreList ids={movie.genreIds} /></td>
                      <td><span className={`movie-status movie-status-${movie.status.toLowerCase()}`}>{movie.status}</span></td>
                      <td>
                        <span className={`movie-featured${movie.isFeatured ? ' movie-featured-active' : ''}`}>
                          <span /> {movie.isFeatured ? 'Featured' : 'No'}
                        </span>
                      </td>
                      <td className="movie-secondary-cell">{formatDate(movie.updatedAt)}</td>
                      <td className="movie-action-cell">
                        <button
                          className="movie-action-trigger"
                          type="button"
                          aria-label={`Actions for ${movie.title}`}
                          aria-expanded={activeActionId === movie.id}
                          onClick={() => {
                            setActiveActionId(value => value === movie.id ? null : movie.id)
                            setPriorityDraft(movie.displayOrder === null ? '' : String(movie.displayOrder))
                          }}
                        >•••</button>
                        {activeActionId === movie.id && (
                          <div className="movie-action-menu">
                            <button type="button" onClick={() => {
                              setActiveActionId(null)
                              openDetails(movie)
                            }}>View details</button>
                            {!archived && movie.status === 'DRAFT' && (
                              <button type="button" disabled={busyId === movie.id} onClick={() => updateMovie(movie, { status: 'PUBLISHED' }, `${movie.title} was published.`)}>Publish</button>
                            )}
                            {!archived && movie.status === 'PUBLISHED' && (
                              <button type="button" disabled={busyId === movie.id} onClick={() => updateMovie(movie, { status: 'HIDDEN' }, `${movie.title} was hidden.`)}>Hide</button>
                            )}
                            {!archived && movie.status === 'HIDDEN' && (
                              <button type="button" disabled={busyId === movie.id} onClick={() => updateMovie(movie, { status: 'PUBLISHED' }, `${movie.title} was republished.`)}>Republish</button>
                            )}
                            {!archived && movie.status === 'PUBLISHED' && (
                              <button type="button" disabled={busyId === movie.id} onClick={() => updateMovie(movie, { isFeatured: !movie.isFeatured }, `${movie.title} was ${movie.isFeatured ? 'unfeatured' : 'featured'}.`)}>
                                {movie.isFeatured ? 'Unfeature' : 'Feature'}
                              </button>
                            )}
                            {!archived && (
                              <form className="movie-priority-form" onSubmit={event => {
                                event.preventDefault()
                                const value = priorityDraft.trim() === '' ? null : Number(priorityDraft)
                                if (value !== null && (!Number.isSafeInteger(value) || value < 0)) {
                                  setError('Display priority must be a non-negative integer.')
                                  return
                                }
                                updateMovie(movie, { displayOrder: value }, 'Display priority updated.')
                              }}>
                                <label>
                                  Display priority
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    value={priorityDraft}
                                    onChange={event => setPriorityDraft(event.target.value)}
                                  />
                                </label>
                                <button type="submit" disabled={busyId === movie.id}>Save priority</button>
                              </form>
                            )}
                            {!archived && <button className="movie-action-danger" type="button" onClick={() => {
                              setActiveActionId(null)
                              setDialog({ type: 'archive', movie })
                            }}>Archive movie</button>}
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="movies-pagination">
            <span>Showing {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, pagination.total)} of {pagination.total}</span>
            <div>
              <button type="button" onClick={() => setPage(value => value - 1)} disabled={page <= 1 || loading}>Previous</button>
              <span>Page {page} of {Math.max(totalPages, 1)}</span>
              <button type="button" onClick={() => setPage(value => value + 1)} disabled={page >= totalPages || loading}>Next</button>
            </div>
          </div>
        </>
      )}

      {dialog?.type === 'import' && (
        <Dialog title="Import a movie" onClose={() => !importing && setDialog(null)}>
          <form className="movie-import-form" onSubmit={importMovie}>
            <div className="movie-inline-notice">
              <strong>Import creates the catalogue entry immediately.</strong>
              <span>TMDB metadata is fetched by the server, and the movie is added as a DRAFT. A preview is shown after the import succeeds.</span>
            </div>
            <label htmlFor="tmdb-movie-id">TMDB movie ID</label>
            <input
              id="tmdb-movie-id"
              type="number"
              min="1"
              step="1"
              required
              value={importId}
              onChange={event => setImportId(event.target.value)}
              placeholder="e.g. 550"
              autoFocus
            />
            {error && <p className="movie-dialog-error" role="alert">{error}</p>}
            <div className="movie-dialog-actions">
              <button className="admin-secondary-button" type="button" disabled={importing} onClick={() => setDialog(null)}>Cancel</button>
              <button className="admin-primary-button" type="submit" disabled={importing}>
                {importing ? 'Importing…' : 'Import as draft'}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {dialog?.type === 'import-result' && (
        <Dialog title={dialog.restored ? 'Movie restored as draft' : 'Movie imported as draft'} onClose={() => setDialog(null)} wide>
          <MoviePreview movie={dialog.movie} />
          <div className="movie-dialog-actions">
            <button className="admin-primary-button" type="button" onClick={() => setDialog(null)}>Done</button>
          </div>
        </Dialog>
      )}

      {dialog?.type === 'details' && (
        <Dialog title="Movie details" onClose={() => setDialog(null)} wide>
          {detailLoading || !dialog.movie
            ? <div className="movie-detail-loading"><span className="admin-spinner" /> Loading movie details…</div>
            : <MoviePreview movie={dialog.movie} />}
          {dialog.movie && (
            <div className="movie-dialog-actions">
              <button className="admin-primary-button" type="button" onClick={() => setDialog(null)}>Done</button>
            </div>
          )}
        </Dialog>
      )}

      {dialog?.type === 'archive' && (
        <Dialog title="Archive movie?" onClose={() => busyId === null && setDialog(null)}>
          <div className="movie-archive-copy">
            <p><strong>{dialog.movie.title}</strong> will be removed from the active catalogue by setting its status to ARCHIVED.</p>
            <p>The catalogue record and audit history are retained. The movie can later be restored by importing its TMDB ID again.</p>
          </div>
          <div className="movie-dialog-actions">
            <button className="admin-secondary-button" type="button" disabled={busyId === dialog.movie.id} onClick={() => setDialog(null)}>Cancel</button>
            <button className="admin-danger-button" type="button" disabled={busyId === dialog.movie.id} onClick={() => archiveMovie(dialog.movie)}>
              {busyId === dialog.movie.id ? 'Archiving…' : 'Archive movie'}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}

function MoviePreview({ movie }) {
  const poster = posterUrl(movie.posterPath)
  const backdrop = movie.backdropPath ? `https://image.tmdb.org/t/p/w780${movie.backdropPath}` : null
  return (
    <div className="movie-preview">
      {backdrop && <div className="movie-preview-backdrop" style={{ backgroundImage: `linear-gradient(90deg, #111 0%, rgba(17,17,17,.6) 65%, rgba(17,17,17,.35)), url("${backdrop}")` }} />}
      <div className="movie-preview-body">
        <div className="movie-preview-poster">
          {poster ? <img src={poster} alt={`${movie.title} poster`} /> : <span>NO POSTER</span>}
        </div>
        <div className="movie-preview-info">
          <span className={`movie-status movie-status-${movie.status.toLowerCase()}`}>{movie.status}</span>
          <h3>{movie.title}</h3>
          <p className="movie-preview-meta">TMDB {movie.tmdbId} <span>·</span> {formatDate(movie.releaseDate)}</p>
          <GenreList ids={movie.genreIds} />
          <p className="movie-preview-overview">{movie.overview || 'No overview is available.'}</p>
          <div className="movie-preview-settings">
            <span>Featured <strong>{movie.isFeatured ? 'Yes' : 'No'}</strong></span>
            <span>Display priority <strong>{movie.displayOrder ?? 'Default'}</strong></span>
          </div>
          <small className="movie-preview-sync">TMDB metadata last synced {formatDate(movie.metadataLastSyncedAt)}</small>
        </div>
      </div>
    </div>
  )
}
