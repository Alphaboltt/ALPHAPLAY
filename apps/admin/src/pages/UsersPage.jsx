import { useCallback, useEffect, useRef, useState } from 'react'
import { AdminApiError, adminApi } from '../lib/adminApi.js'
import { useAdminAuth } from '../components/AdminAuthContext.jsx'

const PAGE_SIZE = 10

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
        aria-labelledby="user-dialog-title"
      >
        <div className="movie-dialog-heading">
          <div>
            <span className="eyebrow">AFLIX ACCOUNTS</span>
            <h2 id="user-dialog-title">{title}</h2>
          </div>
          <button className="movie-icon-button" type="button" aria-label="Close dialog" onClick={onClose}>×</button>
        </div>
        {children}
      </section>
    </div>
  )
}

function UserSkeleton() {
  return (
    <div className="user-table-wrap" aria-label="Loading users">
      <table className="user-table">
        <thead><tr><th>User</th><th>Role</th><th>Joined</th><th>Profiles</th><th>Watchlist</th><th>Activity</th><th>Last active</th><th /></tr></thead>
        <tbody>
          {Array.from({ length: 5 }, (_, index) => (
            <tr key={index} className="movie-skeleton-row">
              <td colSpan="8"><span /><span /><span /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function RoleBadge({ role }) {
  return <span className={`user-role user-role-${role.toLowerCase()}`}>{role}</span>
}

function UserAvatar({ user, large = false }) {
  const initial = (user.profile?.displayName || user.email || '?').trim().slice(0, 1).toUpperCase()
  return (
    <span className={`user-avatar${large ? ' user-avatar-large' : ''}`} aria-hidden="true">
      {user.profile?.avatarUrl
        ? <img src={user.profile.avatarUrl} alt="" />
        : initial}
    </span>
  )
}

export default function UsersPage() {
  const { user: currentUser } = useAdminAuth()
  const [items, setItems] = useState([])
  const [pagination, setPagination] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 })
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [sortBy, setSortBy] = useState('createdAt')
  const [sortOrder, setSortOrder] = useState('desc')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [activeActionId, setActiveActionId] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [deleteConfirmed, setDeleteConfirmed] = useState(false)
  const requestId = useRef(0)
  const searchTimer = useRef(null)

  const loadUsers = useCallback(async (nextPage = page) => {
    const currentRequest = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const result = await adminApi.listUsers({
        page: String(nextPage),
        pageSize: String(PAGE_SIZE),
        search,
        role,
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
  }, [page, role, search, sortBy, sortOrder])

  useEffect(() => {
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => {
      loadUsers(page)
    }, search ? 250 : 0)
    return () => clearTimeout(searchTimer.current)
  }, [search, role, sortBy, sortOrder, page, loadUsers])

  useEffect(() => () => clearTimeout(searchTimer.current), [])

  async function refresh() {
    await loadUsers(page)
  }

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

  async function runAction(user, action, successMessage) {
    setBusyId(user.id)
    setError('')
    setNotice('')
    try {
      await action()
      setDialog(null)
      setNotice(successMessage)
      await loadUsers(page)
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
      setSortOrder(field === 'email' ? 'asc' : 'desc')
    }
    setPage(1)
  }

  function clearFilters() {
    setSearch('')
    setRole('')
    setPage(1)
  }

  const totalPages = pagination.totalPages
  const hasFilters = Boolean(search || role)

  return (
    <section className="users-page page-enter">
      <div className="page-heading movies-heading">
        <div>
          <div className="eyebrow">ACCOUNTS</div>
          <h1>Users</h1>
          <p>Audience accounts, membership, and activity.</p>
        </div>
      </div>

      <div className="movies-summary-row">
        <div className="movies-total-card">
          <span className="movies-total-mark" aria-hidden="true">US</span>
          <span><strong>{loading && pagination.total === 0 ? '—' : pagination.total.toLocaleString()}</strong><small>registered users</small></span>
        </div>
        <span className="movies-source-note"><span /> AFLIX accounts · Roles managed by administrators</span>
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
            placeholder="Search by email"
            aria-label="Search by email"
          />
          {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')}>×</button>}
        </label>
        <label className="movies-select-wrap">
          <span>Role</span>
          <select value={role} onChange={event => { setRole(event.target.value); setPage(1) }}>
            <option value="">All roles</option>
            <option value="USER">Users</option>
            <option value="ADMIN">Administrators</option>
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
            <option value="createdAt:desc">Recently joined</option>
            <option value="createdAt:asc">Oldest first</option>
            <option value="email:asc">Email A–Z</option>
            <option value="email:desc">Email Z–A</option>
            <option value="updatedAt:desc">Recently updated</option>
          </select>
        </label>
        <button className="movies-reset-button" type="button" onClick={clearFilters}>Reset</button>
      </div>

      <div className="movies-results-line">
        <span>{loading ? 'Loading users…' : `${pagination.total.toLocaleString()} ${pagination.total === 1 ? 'user' : 'users'}`}</span>
        <button className="movies-refresh-button" type="button" onClick={refresh} disabled={loading}>↻ Refresh</button>
      </div>

      {loading ? <UserSkeleton /> : items.length === 0 ? (
        <div className="movies-empty-state">
          <span className="movies-empty-mark" aria-hidden="true">US</span>
          <h2>{error ? 'Users unavailable' : (hasFilters ? 'No matching users' : 'No users yet')}</h2>
          <p>{error
            ? 'The user list could not be loaded. Check your administrator session and try again.'
            : (hasFilters
              ? 'Try adjusting your search or filters.'
              : 'Registered AFLIX accounts will appear here.')}</p>
          {!error && hasFilters && (
            <button className="admin-secondary-button" type="button" onClick={clearFilters}>Clear filters</button>
          )}
        </div>
      ) : (
        <>
          <div className="user-table-wrap">
            <table className="user-table">
              <thead>
                <tr>
                  <th><button type="button" onClick={() => changeSort('email')}>User <span>{sortBy === 'email' ? (sortOrder === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>
                  <th>Role</th>
                  <th><button type="button" onClick={() => changeSort('createdAt')}>Joined <span>{sortBy === 'createdAt' ? (sortOrder === 'asc' ? '↑' : '↓') : '↕'}</span></button></th>
                  <th>Profiles</th>
                  <th>Watchlist</th>
                  <th>Activity</th>
                  <th>Last active</th>
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map(user => {
                  const isSelf = currentUser?.id === user.id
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
                      <td><RoleBadge role={user.role} /></td>
                      <td className="movie-secondary-cell">{formatDate(user.createdAt)}</td>
                      <td className="movie-secondary-cell">{user.profileCount}</td>
                      <td className="movie-secondary-cell">{user.watchlistCount}</td>
                      <td className="movie-secondary-cell">{user.activityCount}</td>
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
                            {isSelf && <span className="user-self-note">That&rsquo;s you — role, session, and delete actions are disabled for your own account.</span>}
                            <button
                              type="button"
                              disabled={isSelf || busyId === user.id}
                              onClick={() => {
                                setActiveActionId(null)
                                setDialog({ type: 'role', user })
                              }}
                            >
                              {user.role === 'ADMIN' ? 'Demote to user' : 'Promote to administrator'}
                            </button>
                            <button
                              type="button"
                              disabled={isSelf || busyId === user.id}
                              onClick={() => {
                                setActiveActionId(null)
                                setDialog({ type: 'reset', user })
                              }}
                            >
                              Send password reset
                            </button>
                            <button
                              type="button"
                              disabled={isSelf || busyId === user.id}
                              onClick={() => {
                                setActiveActionId(null)
                                setDialog({ type: 'revoke', user })
                              }}
                            >
                              Revoke sessions
                            </button>
                            <button
                              className="movie-action-danger"
                              type="button"
                              disabled={isSelf || busyId === user.id}
                              onClick={() => {
                                setActiveActionId(null)
                                setDeleteConfirmed(false)
                                setDialog({ type: 'delete', user })
                              }}
                            >
                              Delete user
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

      {dialog?.type === 'details' && (
        <Dialog title="User details" onClose={() => setDialog(null)} wide>
          {detailLoading || !dialog.user
            ? <div className="movie-detail-loading"><span className="admin-spinner" /> Loading user details…</div>
            : <UserDetail user={dialog.user} />}
          {dialog.user && (
            <div className="movie-dialog-actions">
              <button className="admin-primary-button" type="button" onClick={() => setDialog(null)}>Done</button>
            </div>
          )}
        </Dialog>
      )}

      {dialog?.type === 'role' && (
        <Dialog
          title={dialog.user.role === 'ADMIN' ? 'Demote to user?' : 'Promote to administrator?'}
          onClose={() => busyId === null && setDialog(null)}
        >
          <div className="movie-archive-copy">
            {dialog.user.role === 'ADMIN' ? (
              <>
                <p><strong>{dialog.user.email}</strong> will lose administrator access to this console immediately.</p>
                <p>Their AFLIX account, profile, watchlist, and activity are kept. They can be promoted again at any time.</p>
              </>
            ) : (
              <>
                <p><strong>{dialog.user.email}</strong> will gain full administrator access to this console.</p>
                <p>Administrators can manage the catalogue and every AFLIX account. Only promote people you trust.</p>
              </>
            )}
          </div>
          <div className="movie-dialog-actions">
            <button className="admin-secondary-button" type="button" disabled={busyId === dialog.user.id} onClick={() => setDialog(null)}>Cancel</button>
            {dialog.user.role === 'ADMIN' ? (
              <button
                className="admin-danger-button"
                type="button"
                disabled={busyId === dialog.user.id}
                onClick={() => runAction(
                  dialog.user,
                  () => adminApi.updateUserRole(dialog.user.id, 'USER'),
                  `${dialog.user.email} is no longer an administrator.`,
                )}
              >
                {busyId === dialog.user.id ? 'Demoting…' : 'Demote to user'}
              </button>
            ) : (
              <button
                className="admin-primary-button"
                type="button"
                disabled={busyId === dialog.user.id}
                onClick={() => runAction(
                  dialog.user,
                  () => adminApi.updateUserRole(dialog.user.id, 'ADMIN'),
                  `${dialog.user.email} is now an administrator.`,
                )}
              >
                {busyId === dialog.user.id ? 'Promoting…' : 'Promote to administrator'}
              </button>
            )}
          </div>
        </Dialog>
      )}

      {dialog?.type === 'reset' && (
        <Dialog title="Send password reset?" onClose={() => busyId === null && setDialog(null)}>
          <div className="movie-archive-copy">
            <p>A password reset link will be emailed to <strong>{dialog.user.email}</strong>.</p>
            <p>The link expires in 30 minutes. The current password keeps working until the reset is completed.</p>
          </div>
          <div className="movie-dialog-actions">
            <button className="admin-secondary-button" type="button" disabled={busyId === dialog.user.id} onClick={() => setDialog(null)}>Cancel</button>
            <button
              className="admin-primary-button"
              type="button"
              disabled={busyId === dialog.user.id}
              onClick={() => runAction(
                dialog.user,
                () => adminApi.sendUserPasswordReset(dialog.user.id),
                `Password reset email sent to ${dialog.user.email}.`,
              )}
            >
              {busyId === dialog.user.id ? 'Sending…' : 'Send reset email'}
            </button>
          </div>
        </Dialog>
      )}

      {dialog?.type === 'revoke' && (
        <Dialog title="Revoke all sessions?" onClose={() => busyId === null && setDialog(null)}>
          <div className="movie-archive-copy">
            <p><strong>{dialog.user.email}</strong> will be signed out of AFLIX on every device immediately.</p>
            <p>Their account and password are unchanged — they can sign in again right away.</p>
          </div>
          <div className="movie-dialog-actions">
            <button className="admin-secondary-button" type="button" disabled={busyId === dialog.user.id} onClick={() => setDialog(null)}>Cancel</button>
            <button
              className="admin-danger-button"
              type="button"
              disabled={busyId === dialog.user.id}
              onClick={() => runAction(
                dialog.user,
                () => adminApi.revokeUserSessions(dialog.user.id),
                `All sessions for ${dialog.user.email} were revoked.`,
              )}
            >
              {busyId === dialog.user.id ? 'Revoking…' : 'Revoke sessions'}
            </button>
          </div>
        </Dialog>
      )}

      {dialog?.type === 'delete' && (
        <Dialog title="Delete user permanently?" onClose={() => busyId === null && setDialog(null)}>
          <div className="movie-archive-copy">
            <p><strong>{dialog.user.email}</strong> and all of their AFLIX data will be permanently deleted.</p>
            <p>This removes the account, profile, watchlist, viewing activity, and sessions. This cannot be undone.</p>
          </div>
          <label className="user-confirm-check">
            <input
              type="checkbox"
              checked={deleteConfirmed}
              onChange={event => setDeleteConfirmed(event.target.checked)}
            />
            <span>I understand this permanently deletes {dialog.user.email} and all of their data.</span>
          </label>
          <div className="movie-dialog-actions">
            <button className="admin-secondary-button" type="button" disabled={busyId === dialog.user.id} onClick={() => setDialog(null)}>Cancel</button>
            <button
              className="admin-danger-button"
              type="button"
              disabled={!deleteConfirmed || busyId === dialog.user.id}
              onClick={() => runAction(
                dialog.user,
                () => adminApi.deleteUser(dialog.user.id),
                `${dialog.user.email} was deleted.`,
              )}
            >
              {busyId === dialog.user.id ? 'Deleting…' : 'Delete user'}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}

function UserDetail({ user }) {
  return (
    <div className="user-detail">
      <div className="user-detail-head">
        <UserAvatar user={user} large />
        <div className="user-detail-title">
          <strong>{user.email}</strong>
          <span>
            <RoleBadge role={user.role} />
            <span className="user-detail-joined">Joined {formatDate(user.createdAt)}</span>
          </span>
        </div>
      </div>
      <div className="user-stats">
        <div className="user-stat"><span>PROFILE</span><strong>{user.profile?.displayName || 'No profile'}</strong></div>
        <div className="user-stat"><span>WATCHLIST</span><strong>{user.watchlistCount} titles</strong></div>
        <div className="user-stat"><span>TITLES OPENED</span><strong>{user.activityCount}</strong></div>
        <div className="user-stat"><span>ACTIVE SESSIONS</span><strong>{user.activeSessionCount}</strong></div>
        <div className="user-stat"><span>CATALOGUE ACTIONS</span><strong>{user.catalogActionCount}</strong></div>
        <div className="user-stat"><span>LAST ACTIVE</span><strong>{formatDateTime(user.lastActiveAt)}</strong></div>
      </div>
      <div className="user-activity-section">
        <div className="user-activity-heading">
          <h3>Recently opened titles</h3>
          <span>{user.recentActivity.length} shown</span>
        </div>
        {user.recentActivity.length === 0 ? (
          <p className="user-activity-empty">This user has not opened any titles yet.</p>
        ) : (
          <ul className="user-activity-list">
            {user.recentActivity.map((item, index) => (
              <li key={`${item.tmdbId}-${index}`}>
                <span className="user-activity-mark" aria-hidden="true" />
                <span className="user-activity-copy">
                  <strong>{item.title}</strong>
                  <span>{item.mediaType === 'TV' ? 'TV series' : 'Movie'} · TMDB {item.tmdbId}</span>
                </span>
                <time>{formatDateTime(item.openedAt)}</time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
