import { useCallback, useEffect, useRef, useState } from 'react'
import { AdminApiError, adminApi } from '../lib/adminApi.js'

const STATUSES = ['DRAFT', 'PUBLISHED', 'HIDDEN', 'ARCHIVED']
const GENRES = [
  [10759, 'Action & Adventure'], [16, 'Animation'], [35, 'Comedy'], [80, 'Crime'],
  [99, 'Documentary'], [18, 'Drama'], [10751, 'Family'], [10762, 'Kids'],
  [9648, 'Mystery'], [10763, 'News'], [10764, 'Reality'], [10749, 'Romance'],
  [10765, 'Sci-fi & Fantasy'], [10766, 'Soap'], [10767, 'Talk'],
  [10768, 'War & Politics'],
]
const GENRE_NAMES = new Map(GENRES)
const PAGE_SIZE = 10
const AUDIT_ACTION_LABELS = {
  TV_SERIES_IMPORTED: 'Imported',
  TV_SETTINGS_UPDATED: 'Settings updated',
  TV_SERIES_PUBLISHED: 'Published',
  TV_SERIES_HIDDEN: 'Hidden',
  TV_SERIES_FEATURED: 'Featured',
  TV_SERIES_UNFEATURED: 'Unfeatured',
  TV_SERIES_ARCHIVED: 'Archived',
}

function posterUrl(path) {
  return path ? `https://image.tmdb.org/t/p/w300${path}` : null
}

function backdropUrl(path) {
  return path ? `https://image.tmdb.org/t/p/w780${path}` : null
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
    if (error.status === 400 || error.status === 404) return error.message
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
        aria-labelledby="tv-dialog-title"
      >
        <div className="movie-dialog-heading">
          <div>
            <span className="eyebrow">ALPHAPLAY CATALOGUE</span>
            <h2 id="tv-dialog-title">{title}</h2>
          </div>
          <button className="movie-icon-button" type="button" aria-label="Close dialog" onClick={onClose}>×</button>
        </div>
        {children}
      </section>
    </div>
  )
}

function TVSkeleton() {
  return (
    <div className="tv-table-wrap" aria-label="Loading TV series">
      <table className="tv-table">
        <thead><tr><th>TV series</th><th>First aired</th><th>Status</th><th>Featured</th><th>Priority</th><th>Updated</th><th /></tr></thead>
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

function TVPreview({ series }) {
  const poster = posterUrl(series.posterPath)
  const backdrop = backdropUrl(series.backdropPath)
  return (
    <div className="tv-preview">
      {backdrop && (
        <div
          className="tv-preview-backdrop"
          style={{ backgroundImage: `linear-gradient(90deg, #111 0%, rgba(17,17,17,.67) 65%, rgba(17,17,17,.35)), url("${backdrop}")` }}
        />
      )}
      <div className="tv-preview-body">
        <div className="tv-preview-poster">
          {poster ? <img src={poster} alt={`${series.name} poster`} /> : <span>NO POSTER</span>}
        </div>
        <div className="tv-preview-info">
          <span className={`movie-status movie-status-${series.status.toLowerCase()}`}>{series.status}</span>
          <h3>{series.name}</h3>
          <p className="movie-preview-meta">TMDB {series.tmdbId} <span>·</span> First aired {formatDate(series.firstAirDate)}</p>
          <GenreList ids={series.genreIds} />
          <p className="movie-preview-overview">{series.overview || 'No overview is available.'}</p>
          <div className="movie-preview-settings">
            <span>Featured <strong>{series.isFeatured ? 'Yes' : 'No'}</strong></span>
            <span>Display priority <strong>{series.displayOrder ?? 'Default'}</strong></span>
          </div>
          <small className="movie-preview-sync">TMDB metadata last synced {formatDate(series.metadataLastSyncedAt)}</small>
        </div>
      </div>
    </div>
  )
}

export default function TVSeriesPage() {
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
  const [importError, setImportError] = useState('')
  const [importing, setImporting] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const requestId = useRef(0)
  const searchTimer = useRef(null)
  const importInFlight = useRef(false)

  const loadSeries = useCallback(async (nextPage = page) => {
    const currentRequest = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listTVSeries({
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
    searchTimer.current = setTimeout(() => loadSeries(page), search ? 250 : 0)
    return () => clearTimeout(searchTimer.current)
  }, [search, status, genre, featured, sortBy, sortOrder, page, loadSeries])

  useEffect(() => () => clearTimeout(searchTimer.current), [])

  async function refreshDetails(seriesId) {
    if (dialog?.type !== 'details' || dialog.series?.id !== seriesId) return
    try {
      const result = await adminApi.getTVSeries(seriesId)
      setDialog({ type: 'details', series: result.item, auditLogs: result.auditLogs })
    } catch (requestError) {
      setDetailError(getErrorMessage(requestError))
    }
  }

  async function openDetails(series) {
    setDialog({ type: 'details', series: null, auditLogs: [] })
    setDetailLoading(true)
    setDetailError('')
    try {
      const result = await adminApi.getTVSeries(series.id)
      setDialog({ type: 'details', series: result.item, auditLogs: result.auditLogs })
    } catch (requestError) {
      setDetailError(getErrorMessage(requestError))
    } finally {
      setDetailLoading(false)
    }
  }

  async function importSeries(event) {
    event.preventDefault()
    if (importInFlight.current) return
    const tmdbId = Number(importId)
    if (!Number.isSafeInteger(tmdbId) || tmdbId <= 0) {
      setImportError('Enter a valid positive integer TMDB TV series ID.')
      return
    }

    importInFlight.current = true
    setImporting(true)
    setImportError('')
    setError('')
    setNotice('')
    try {
      const result = await adminApi.importTVSeries(tmdbId)
      setDialog({ type: 'import-result', series: result.entry, restored: result.restored })
      setImportId('')
      setPage(1)
      setNotice(result.restored
        ? `${result.entry.name} was restored as a draft.`
        : `${result.entry.name} was imported as a draft.`)
      await loadSeries(1)
    } catch (requestError) {
      setImportError(getErrorMessage(requestError))
    } finally {
      importInFlight.current = false
      setImporting(false)
    }
  }

  async function updateSeries(series, changes, successMessage) {
    setBusyId(series.id)
    setError('')
    setNotice('')
    setActiveActionId(null)
    try {
      await adminApi.updateTVSeries(series.id, changes)
      setNotice(successMessage)
      await loadSeries(page)
      await refreshDetails(series.id)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setBusyId(null)
    }
  }

  async function archiveSeries(series) {
    setBusyId(series.id)
    setError('')
    setNotice('')
    try {
      const result = await adminApi.archiveTVSeries(series.id)
      setDialog(null)
      setNotice(`${result.item.name} was archived.`)
      await loadSeries(page)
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
      setSortOrder(field === 'name' ? 'asc' : 'desc')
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

  const hasFilters = Boolean(search || status || genre || featured)
  const totalPages = pagination.totalPages

  return (
    <section className="tv-series-page page-enter">
      <div className="page-heading movies-heading">
        <div>
          <div className="eyebrow">CATALOG MANAGEMENT</div>
          <h1>TV Series</h1>
          <p>Manage ALPHAPLAY series visibility and featured selections.</p>
        </div>
        <button className="admin-primary-button" type="button" onClick={() => {
          setError('')
          setNotice('')
          setImportError('')
          setImportId('')
          setDialog({ type: 'import' })
        }}>
          <span aria-hidden="true">＋</span> Import TV series
        </button>
      </div>

      <div className="movies-summary-row">
        <div className="movies-total-card">
          <span className="movies-total-mark" aria-hidden="true">TV</span>
          <span><strong>{loading && pagination.total === 0 ? '—' : pagination.total.toLocaleString()}</strong><small>catalogue series</small></span>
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
            onChange={event => { setSearch(event.target.value); setPage(1) }}
            placeholder="Search title or TMDB ID"
            aria-label="Search TV series by title or TMDB ID"
          />
          {search && <button type="button" aria-label="Clear search" onClick={() => { setSearch(''); setPage(1) }}>×</button>}
        </label>
        <label className="movies-select-wrap">
          <span>Status</span>
          <select aria-label="Filter by status" value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}>
            <option value="">All statuses</option>
            {STATUSES.map(value => <option key={value} value={value}>{value[0] + value.slice(1).toLowerCase()}</option>)}
          </select>
        </label>
        <label className="movies-select-wrap">
          <span>Genre</span>
          <select aria-label="Filter by genre" value={genre} onChange={event => { setGenre(event.target.value); setPage(1) }}>
            <option value="">All genres</option>
            {GENRES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="movies-select-wrap">
          <span>Featured</span>
          <select aria-label="Filter by featured status" value={featured} onChange={event => { setFeatured(event.target.value); setPage(1) }}>
            <option value="">All</option>
            <option value="true">Featured</option>
            <option value="false">Not featured</option>
          </select>
        </label>
        <label className="movies-select-wrap movies-sort-select">
          <span>Sort by</span>
          <select aria-label="Sort TV series" value={`${sortBy}:${sortOrder}`} onChange={event => {
            const [field, order] = event.target.value.split(':')
            setSortBy(field)
            setSortOrder(order)
            setPage(1)
          }}>
            <option value="updatedAt:desc">Recently updated</option>
            <option value="name:asc">Name A–Z</option>
            <option value="name:desc">Name Z–A</option>
            <option value="tmdbId:asc">TMDB ID low to high</option>
            <option value="tmdbId:desc">TMDB ID high to low</option>
            <option value="createdAt:desc">Recently added</option>
            <option value="displayOrder:asc">Display priority</option>
          </select>
        </label>
        <button className="movies-reset-button" type="button" onClick={clearFilters}>Reset</button>
      </div>

      <div className="movies-results-line">
        <span>{loading ? 'Loading catalogue…' : `${pagination.total.toLocaleString()} TV series`}</span>
        <button className="movies-refresh-button" type="button" onClick={() => loadSeries(page)} disabled={loading}>↻ Refresh</button>
      </div>

      {loading ? <TVSkeleton /> : items.length === 0 ? (
        <div className="movies-empty-state">
          <span className="movies-empty-mark" aria-hidden="true">TV</span>
          <h2>{error ? 'Catalogue unavailable' : (hasFilters ? 'No matching TV series' : 'Your TV catalogue is ready')}</h2>
          <p>{error
            ? 'The catalogue could not be loaded. Check your administrator session and try again.'
            : (hasFilters
              ? 'Try adjusting your search or filters.'
              : 'Import a TV series from TMDB to create its ALPHAPLAY catalogue entry.')}</p>
          {!error && hasFilters
            ? <button className="admin-secondary-button" type="button" onClick={clearFilters}>Clear filters</button>
            : !error && <button className="admin-primary-button" type="button" onClick={() => setDialog({ type: 'import' })}>＋ Import TV series</button>}
        </div>
      ) : (
        <>
          <div className="tv-table-wrap">
            <table className="tv-table">
              <thead>
                <tr>
                  <th><button type="button" onClick={() => changeSort('name')}>TV series <span>{sortBy === 'name' ? (sortOrder === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>
                  <th>First aired</th>
                  <th>Status</th>
                  <th>Featured</th>
                  <th>Priority</th>
                  <th><button type="button" onClick={() => changeSort('updatedAt')}>Last updated <span>{sortBy === 'updatedAt' ? (sortOrder === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map(series => {
                  const archived = series.status === 'ARCHIVED'
                  const poster = posterUrl(series.posterPath)
                  return (
                    <tr key={series.id}>
                      <td>
                        <div className="movie-title-cell">
                          <span className="movie-poster">
                            {poster
                              ? <img src={poster} alt="" loading="lazy" />
                              : <span aria-hidden="true">{series.name.slice(0, 2).toUpperCase()}</span>}
                          </span>
                          <span className="movie-title-copy">
                            <strong title={series.name}>{series.name}</strong>
                            <small>TMDB ID {series.tmdbId}</small>
                          </span>
                        </div>
                      </td>
                      <td className="movie-secondary-cell">{formatDate(series.firstAirDate, { year: 'numeric' })}</td>
                      <td><span className={`movie-status movie-status-${series.status.toLowerCase()}`}>{series.status}</span></td>
                      <td>
                        <span className={`movie-featured${series.isFeatured ? ' movie-featured-active' : ''}`}>
                          <span /> {series.isFeatured ? 'Featured' : 'No'}
                        </span>
                      </td>
                      <td className="movie-secondary-cell">{series.displayOrder ?? '—'}</td>
                      <td className="movie-secondary-cell">{formatDate(series.updatedAt)}</td>
                      <td className="movie-action-cell">
                        <button
                          className="movie-action-trigger"
                          type="button"
                          aria-label={`Actions for ${series.name}`}
                          aria-expanded={activeActionId === series.id}
                          onClick={() => {
                            setActiveActionId(value => value === series.id ? null : series.id)
                            setPriorityDraft(series.displayOrder === null ? '' : String(series.displayOrder))
                          }}
                        >•••</button>
                        {activeActionId === series.id && (
                          <div className="movie-action-menu">
                            <button type="button" onClick={() => {
                              setActiveActionId(null)
                              openDetails(series)
                            }}>View details</button>
                            {!archived && series.status === 'DRAFT' && (
                              <button type="button" disabled={busyId === series.id} onClick={() => updateSeries(series, { status: 'PUBLISHED' }, `${series.name} was published.`)}>Publish</button>
                            )}
                            {!archived && series.status === 'PUBLISHED' && (
                              <button type="button" disabled={busyId === series.id} onClick={() => updateSeries(series, { status: 'HIDDEN' }, `${series.name} was hidden.`)}>Hide</button>
                            )}
                            {!archived && series.status === 'HIDDEN' && (
                              <button type="button" disabled={busyId === series.id} onClick={() => updateSeries(series, { status: 'PUBLISHED' }, `${series.name} was republished.`)}>Republish</button>
                            )}
                            {!archived && series.status === 'PUBLISHED' && (
                              <button type="button" disabled={busyId === series.id} onClick={() => updateSeries(series, { isFeatured: !series.isFeatured }, `${series.name} was ${series.isFeatured ? 'unfeatured' : 'featured'}.`)}>
                                {series.isFeatured ? 'Unfeature' : 'Feature'}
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
                                updateSeries(series, { displayOrder: value }, 'Display priority updated.')
                              }}>
                                <label>
                                  Display priority
                                  <input
                                    type="number"
                                    min="0"
                                    step="1"
                                    aria-label={`Display priority for ${series.name}`}
                                    value={priorityDraft}
                                    onChange={event => setPriorityDraft(event.target.value)}
                                  />
                                </label>
                                <button type="submit" disabled={busyId === series.id}>Save priority</button>
                              </form>
                            )}
                            {!archived && <button className="movie-action-danger" type="button" onClick={() => {
                              setActiveActionId(null)
                              setDialog({ type: 'archive', series })
                            }}>Archive TV series</button>}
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
        <Dialog title="Import a TV series" onClose={() => !importing && setDialog(null)}>
          <form className="movie-import-form" onSubmit={importSeries}>
            <div className="movie-inline-notice">
              <strong>Import creates the catalogue entry immediately.</strong>
              <span>TV metadata is fetched by the server, and the series is added as a DRAFT. You can publish it from the catalogue after import.</span>
            </div>
            <label htmlFor="tmdb-tv-id">TMDB TV series ID</label>
            <input
              id="tmdb-tv-id"
              type="number"
              min="1"
              step="1"
              required
              value={importId}
              onChange={event => { setImportId(event.target.value); setImportError('') }}
              placeholder="e.g. 1399"
              autoFocus
            />
            {importError && <p className="movie-dialog-error" role="alert">{importError}</p>}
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
        <Dialog title={dialog.restored ? 'TV series restored as draft' : 'TV series imported as draft'} onClose={() => setDialog(null)} wide>
          <TVPreview series={dialog.series} />
          <div className="movie-dialog-actions">
            <button className="admin-primary-button" type="button" onClick={() => setDialog(null)}>Done</button>
          </div>
        </Dialog>
      )}

      {dialog?.type === 'details' && (
        <Dialog title="TV series details" onClose={() => setDialog(null)} wide>
          {detailError && <div className="admin-feedback admin-feedback-error" role="alert">{detailError}</div>}
          {detailLoading || !dialog.series
            ? <div className="movie-detail-loading"><span className="admin-spinner" /> Loading TV series details…</div>
            : <>
              <TVPreview series={dialog.series} />
              <section className="tv-audit-section" aria-label="Recent audit history">
                <div className="tv-audit-heading">
                  <h3>Recent audit history</h3>
                  <span>{dialog.auditLogs.length} recent {dialog.auditLogs.length === 1 ? 'event' : 'events'}</span>
                </div>
                {dialog.auditLogs.length === 0 ? (
                  <p className="tv-audit-empty">No audit activity is recorded for this series yet.</p>
                ) : (
                  <ol className="tv-audit-list">
                    {dialog.auditLogs.map(log => (
                      <li key={log.id}>
                        <span className="tv-audit-mark" aria-hidden="true" />
                        <div className="tv-audit-copy">
                          <strong>{AUDIT_ACTION_LABELS[log.action] || log.action.replaceAll('_', ' ')}</strong>
                          <span>{log.administratorEmailSnapshot}</span>
                        </div>
                        <time dateTime={log.createdAt}>{formatDate(log.createdAt)}</time>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>}
          {dialog.series && (
            <div className="movie-dialog-actions">
              <button className="admin-primary-button" type="button" onClick={() => setDialog(null)}>Done</button>
            </div>
          )}
        </Dialog>
      )}

      {dialog?.type === 'archive' && (
        <Dialog title="Archive TV series?" onClose={() => busyId === null && setDialog(null)}>
          <div className="movie-archive-copy">
            <p><strong>{dialog.series.name}</strong> will be removed from the active catalogue by setting its status to ARCHIVED.</p>
            <p>The catalogue record and audit history are retained. The series can later be restored by importing its TMDB ID again.</p>
          </div>
          <div className="movie-dialog-actions">
            <button className="admin-secondary-button" type="button" disabled={busyId === dialog.series.id} onClick={() => setDialog(null)}>Cancel</button>
            <button className="admin-danger-button" type="button" disabled={busyId === dialog.series.id} onClick={() => archiveSeries(dialog.series)}>
              {busyId === dialog.series.id ? 'Archiving…' : 'Archive TV series'}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
