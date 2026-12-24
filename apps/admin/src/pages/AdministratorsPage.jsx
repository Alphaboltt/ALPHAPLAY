import { useCallback, useEffect, useRef, useState } from 'react'
import { AdminApiError, adminApi } from '../lib/adminApi.js'
import { useAdminAuth } from '../components/AdminAuthContext.jsx'

const PAGE_SIZE = 10
const PICKER_PAGE_SIZE = 5

function formatDate(value, options = { year: 'numeric', month: 'short', day: 'numeric' }) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, options).format(date)
}

function formatDateTime(value) {
  if (!value) return 'Never'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Never'
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function getErrorMessage(error) {
  if (error instanceof AdminApiError) {
    if (error.status === 401) return 'Your administrator session has expired. Sign in again to continue.'
    if (error.status === 403) return 'This action is not permitted. Check your administrator access and try again.'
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
        aria-labelledby="admin-dialog-title"
      >
        <div className="movie-dialog-heading">
          <div>
            <span className="eyebrow">ALPHAPLAY ACCESS CONTROL</span>
            <h2 id="admin-dialog-title">{title}</h2>
          </div>
          <button className="movie-icon-button" type="button" aria-label="Close dialog" onClick={onClose}>×</button>
        </div>
        {children}
      </section>
    </div>
  )
}

function AdminSkeleton() {
  return (
    <div className="user-table-wrap" aria-label="Loading administrators">
      <table className="user-table">
        <thead><tr><th>Administrator</th><th>Joined</th><th>Catalogue actions</th><th>Last active</th><th /></tr></thead>
        <tbody>
          {Array.from({ length: 3 }, (_, index) => (
            <tr key={index} className="movie-skeleton-row">
              <td colSpan="5"><span /><span /><span /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function UserAvatar({ user }) {
  const initial = (user.profile?.displayName || user.email || '?').trim().slice(0, 1).toUpperCase()
  return (
    <span className="user-avatar" aria-hidden="true">
      {user.profile?.avatarUrl
        ? <img src={user.profile.avatarUrl} alt="" />
        : initial}
    </span>
  )
}

export default function AdministratorsPage() {
  const { user: currentUser } = useAdminAuth()
  const [items, setItems] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 })
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [activeActionId, setActiveActionId] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [pickerSearch, setPickerSearch] = useState('')
  const [pickerResults, setPickerResults] = useState([])
  const [pickerLoading, setPickerLoading] = useState(false)
  const [pickerSearched, setPickerSearched] = useState(false)
  const requestId = useRef(0)
  const pickerRequestId = useRef(0)
  const pickerTimer = useRef(null)

  const loadAdmins = useCallback(async (nextPage = page) => {
    const currentRequest = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listUsers({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
        role: 'ADMIN',
        sortBy: 'createdAt',
        sortOrder: 'asc',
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
  }, [page])

  useEffect(() => {
    loadAdmins(page)
  }, [page, loadAdmins])

  const searchMembers = useCallback(async (term) => {
    const currentRequest = ++pickerRequestId.current
    if (!term.trim()) {
      setPickerResults([])
      setPickerSearched(false)
      setPickerLoading(false)
      return
    }
    setPickerLoading(true)
    try {
      const result = await adminApi.listUsers({
        page: '1',
        pageSize: String(PICKER_PAGE_SIZE),
        search: term.trim(),
        role: 'USER',
        sortBy: 'email',
        sortOrder: 'asc',
      })
      if (currentRequest !== pickerRequestId.current) return
      setPickerResults(result.items)
      setPickerSearched(true)
    } catch (requestError) {
      if (currentRequest === pickerRequestId.current) {
        setPickerResults([])
        setPickerSearched(true)
        setError(getErrorMessage(requestError))
      }
    } finally {
      if (currentRequest === pickerRequestId.current) setPickerLoading(false)
    }
  }, [])

  useEffect(() => {
    clearTimeout(pickerTimer.current)
    pickerTimer.current = setTimeout(() => {
      searchMembers(pickerSearch)
    }, pickerSearch ? 250 : 0)
    return () => clearTimeout(pickerTimer.current)
  }, [pickerSearch, searchMembers])

  useEffect(() => () => clearTimeout(pickerTimer.current), [])

  async function openDetails(user) {
    setActiveActionId(null)
    setDialog({ type: 'details', user: null })
    setDetailLoading(true)
    setError('')
    try {
      const result = await adminApi.getUser(user.id)
      setDialog({ type: 'details', user: result.item })
    } catch (requestError) {
      setDialog(null)
      setError(getErrorMessage(requestError))
    } finally {
      setDetailLoading(false)
    }
  }

  async function changeRole(user, role, successMessage) {
    setBusyId(user.id)
    setError('')
    setNotice('')
    try {
      await adminApi.updateUserRole(user.id, role)
      setDialog(null)
      setNotice(successMessage)
      await loadAdmins(page)
      await searchMembers(pickerSearch)
    } catch (requestError) {
      setDialog(null)
      setError(getErrorMessage(requestError))
    } finally {
      setBusyId(null)
    }
  }

  const totalPages = pagination.totalPages
  const onlyOneAdmin = pagination.total <= 1

  return (
    <section className="users-page page-enter">
      <div className="page-heading movies-heading">
        <div>
          <div className="eyebrow">ACCESS CONTROL</div>
          <h1>Administrators</h1>
          <p>Console access, roles, and accountability.</p>
        </div>
      </div>

      <div className="movies-summary-row">
        <div className="movies-total-card">
          <span className="movies-total-mark" aria-hidden="true">AD</span>
          <span><strong>{loading && pagination.total === 0 ? '—' : pagination.total.toLocaleString()}</strong><small>{pagination.total === 1 ? 'administrator' : 'administrators'}</small></span>
        </div>
        <span className="movies-source-note"><span /> Full console access · Promote with care</span>
      </div>

      {error && <div className="admin-feedback admin-feedback-error" role="alert">{error}</div>}
      {notice && <div className="admin-feedback admin-feedback-success" role="status">{notice}</div>}

      {!loading && onlyOneAdmin && items.length === 1 && (
        <div className="movie-inline-notice user-solo-note">
          <strong>{items[0].id === currentUser?.id ? 'You are the only administrator.' : 'There is only one administrator.'}</strong>
          <span>The last administrator cannot be demoted or deleted. Promote a trusted member below to share console access.</span>
        </div>
      )}

      <div className="movies-results-line">
        <span>{loading ? 'Loading administrators…' : `${pagination.total.toLocaleString()} ${pagination.total === 1 ? 'administrator' : 'administrators'}`}</span>
        <button className="movies-refresh-button" type="button" onClick={() => loadAdmins(page)} disabled={loading}>↻ Refresh</button>
      </div>

      {loading ? <AdminSkeleton /> : items.length === 0 ? (
        <div className="movies-empty-state">
          <span className="movies-empty-mark" aria-hidden="true">AD</span>
          <h2>{error ? 'Administrators unavailable' : 'No administrators found'}</h2>
          <p>{error
            ? 'The administrator list could not be loaded. Check your administrator session and try again.'
            : 'No ALPHAPLAY account currently holds the administrator role.'}</p>
        </div>
      ) : (
        <>
          <div className="user-table-wrap">
            <table className="user-table">
              <thead>
                <tr>
                  <th>Administrator</th>
                  <th>Joined</th>
                  <th>Catalogue actions</th>
                  <th>Last active</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map(user => {
                  const isSelf = currentUser?.id === user.id
                  const demoteBlocked = isSelf || onlyOneAdmin
                  return (
                    <tr key={user.id}>
                      <td>
                        <div className="user-identity">
                          <UserAvatar user={user} />
                          <span className="user-email-copy">
                            <strong title={user.email}>{user.email}</strong>
                            <small>
                              {user.profile?.displayName || 'No profile name'}
                              {isSelf && <span className="user-you">YOU</span>}
                            </small>
                          </span>
                        </div>
                      </td>
                      <td className="movie-secondary-cell">{formatDate(user.createdAt)}</td>
                      <td className="movie-secondary-cell">{user.catalogActionCount}</td>
                      <td className="movie-secondary-cell">{formatDateTime(user.lastActiveAt)}</td>
                      <td className="movie-action-cell">
                        <button
                          className="movie-action-trigger"
                          type="button"
                          aria-label={`Actions for ${user.email}`}
                          aria-expanded={activeActionId === user.id}
                          onClick={() => setActiveActionId(value => value === user.id ? null : user.id)}
                        >•••</button>
                        {activeActionId === user.id && (
                          <div className="movie-action-menu">
                            <button type="button" onClick={() => openDetails(user)}>View details</button>
                            {isSelf && <span className="user-self-note">That&rsquo;s you — you cannot demote your own account.</span>}
                            {!isSelf && onlyOneAdmin && <span className="user-self-note">The only administrator cannot be demoted.</span>}
                            <button
                              type="button"
                              disabled={demoteBlocked || busyId === user.id}
                              onClick={() => {
                                setActiveActionId(null)
                                setDialog({ type: 'demote', user })
                              }}
                            >
                              Demote to user
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="movies-pagination">
              <span>Showing {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, pagination.total)} of {pagination.total}</span>
              <div>
                <button type="button" onClick={() => setPage(value => value - 1)} disabled={page <= 1 || loading}>Previous</button>
                <span>Page {page} of {Math.max(totalPages, 1)}</span>
                <button type="button" onClick={() => setPage(value => value + 1)} disabled={page >= totalPages || loading}>Next</button>
              </div>
            </div>
          )}
        </>
      )}

      <div className="user-picker">
        <div className="user-picker-heading">
          <h2>Promote a member</h2>
          <p>Search existing ALPHAPLAY accounts by email and grant administrator access.</p>
        </div>
        <label className="movies-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={pickerSearch}
            onChange={event => setPickerSearch(event.target.value)}
            placeholder="Search members by email"
            aria-label="Search members by email"
          />
          {pickerSearch && <button type="button" aria-label="Clear search" onClick={() => setPickerSearch('')}>×</button>}
        </label>
        {pickerLoading ? (
          <p className="user-picker-empty">Searching members…</p>
        ) : pickerSearched && pickerResults.length === 0 ? (
          <p className="user-picker-empty">No matching members. Only existing ALPHAPLAY accounts can be promoted.</p>
        ) : pickerResults.length > 0 ? (
          <div className="user-picker-results">
            {pickerResults.map(member => (
              <div className="user-picker-row" key={member.id}>
                <div className="user-identity">
                  <UserAvatar user={member} />
                  <span className="user-email-copy">
                    <strong title={member.email}>{member.email}</strong>
                    <small>Joined {formatDate(member.createdAt)}</small>
                  </span>
                </div>
                <button
                  className="admin-secondary-button"
                  type="button"
                  disabled={busyId === member.id}
                  onClick={() => setDialog({ type: 'promote', user: member })}
                >
                  Promote
                </button>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {dialog?.type === 'details' && (
        <Dialog title="Administrator details" onClose={() => setDialog(null)} wide>
          {detailLoading || !dialog.user
            ? <div className="movie-detail-loading"><span className="admin-spinner" /> Loading administrator details…</div>
            : (
              <div className="user-detail">
                <div className="user-detail-head">
                  <span className="user-avatar user-avatar-large" aria-hidden="true">
                    {dialog.user.profile?.avatarUrl
                      ? <img src={dialog.user.profile.avatarUrl} alt="" />
                      : (dialog.user.profile?.displayName || dialog.user.email).trim().slice(0, 1).toUpperCase()}
                  </span>
                  <div className="user-detail-title">
                    <strong>{dialog.user.email}</strong>
                    <span>
                      <span className="user-role user-role-admin">ADMIN</span>
                      <span className="user-detail-joined">Joined {formatDate(dialog.user.createdAt)}</span>
                    </span>
                  </div>
                </div>
                <div className="user-stats">
                  <div className="user-stat"><span>PROFILE</span><strong>{dialog.user.profile?.displayName || 'No profile'}</strong></div>
                  <div className="user-stat"><span>MOVIE CATALOGUE ACTIONS</span><strong>{dialog.user.catalogAuditActivity.movies}</strong></div>
                  <div className="user-stat"><span>TV CATALOGUE ACTIONS</span><strong>{dialog.user.catalogAuditActivity.tvSeries}</strong></div>
                  <div className="user-stat"><span>ACTIVE SESSIONS</span><strong>{dialog.user.activeSessionCount}</strong></div>
                  <div className="user-stat"><span>TITLES OPENED</span><strong>{dialog.user.activityCount}</strong></div>
                  <div className="user-stat"><span>LAST ACTIVE</span><strong>{formatDateTime(dialog.user.lastActiveAt)}</strong></div>
                </div>
              </div>
            )}
          {dialog.user && (
            <div className="movie-dialog-actions">
              <button className="admin-primary-button" type="button" onClick={() => setDialog(null)}>Done</button>
            </div>
          )}
        </Dialog>
      )}

      {dialog?.type === 'demote' && (
        <Dialog title="Demote to user?" onClose={() => busyId === null && setDialog(null)}>
          <div className="movie-archive-copy">
            <p><strong>{dialog.user.email}</strong> will lose administrator access to this console immediately.</p>
            <p>Their ALPHAPLAY account, profile, watchlist, and activity are kept. They can be promoted again at any time.</p>
          </div>
          <div className="movie-dialog-actions">
            <button className="admin-secondary-button" type="button" disabled={busyId === dialog.user.id} onClick={() => setDialog(null)}>Cancel</button>
            <button
              className="admin-danger-button"
              type="button"
              disabled={busyId === dialog.user.id}
              onClick={() => changeRole(
                dialog.user,
                'USER',
                `${dialog.user.email} is no longer an administrator.`,
              )}
            >
              {busyId === dialog.user.id ? 'Demoting…' : 'Demote to user'}
            </button>
          </div>
        </Dialog>
      )}

      {dialog?.type === 'promote' && (
        <Dialog title="Promote to administrator?" onClose={() => busyId === null && setDialog(null)}>
          <div className="movie-archive-copy">
            <p><strong>{dialog.user.email}</strong> will gain full administrator access to this console.</p>
            <p>Administrators can manage the catalogue and every ALPHAPLAY account. Only promote people you trust.</p>
          </div>
          <div className="movie-dialog-actions">
            <button className="admin-secondary-button" type="button" disabled={busyId === dialog.user.id} onClick={() => setDialog(null)}>Cancel</button>
            <button
              className="admin-primary-button"
              type="button"
              disabled={busyId === dialog.user.id}
              onClick={() => changeRole(
                dialog.user,
                'ADMIN',
                `${dialog.user.email} is now an administrator.`,
              )}
            >
              {busyId === dialog.user.id ? 'Promoting…' : 'Promote to administrator'}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
