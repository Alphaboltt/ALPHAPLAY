const ADMIN_API = '/api/admin'
let csrfToken = null

export class AdminApiError extends Error {
  constructor(status, message) {
    super(message)
    this.name = 'AdminApiError'
    this.status = status
  }
}

async function request(path, { method = 'GET', body, csrf = false } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (csrf) {
    headers['X-CSRF-Token'] = await getCsrfToken()
  }

  let response
  try {
    response = await fetch(`${ADMIN_API}${path}`, {
      method,
      credentials: 'include',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new AdminApiError(0, 'Unable to reach the ALPHAPLAY administrator service. Check your connection and try again.')
  }

  if (response.status === 204) return null

  let payload = null
  try {
    payload = await response.json()
  } catch {
    if (response.ok) return null
  }

  if (!response.ok) {
    if (response.status === 401) csrfToken = null
    throw new AdminApiError(response.status, payload?.error || 'The administrator request could not be completed.')
  }
  return payload
}

export async function getCsrfToken() {
  if (csrfToken) return csrfToken
  const payload = await request('/csrf')
  if (typeof payload?.csrfToken !== 'string' || !payload.csrfToken) {
    throw new AdminApiError(0, 'Unable to initialize secure sign-in. Reload the page and try again.')
  }
  csrfToken = payload.csrfToken
  return csrfToken
}

export const adminApi = {
  login(email, password) {
    return request('/login', {
      method: 'POST',
      body: { email, password },
      csrf: true,
    })
  },
  me() {
    return request('/me')
  },
  logout() {
    return request('/logout', { method: 'POST', csrf: true })
      .then(result => {
        csrfToken = null
        return result
      })
  },
  dashboard(range = '30d') {
    const query = new URLSearchParams({ range })
    return request(`/dashboard?${query}`)
  },
  listMovies(params) {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined),
    )
    return request(`/movies?${query}`)
  },
  importMovie(tmdbId) {
    return request('/movies/import', {
      method: 'POST',
      body: { tmdbId },
      csrf: true,
    })
  },
  getMovie(id) {
    return request(`/movies/${encodeURIComponent(id)}`)
  },
  updateMovie(id, changes) {
    return request(`/movies/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: changes,
      csrf: true,
    })
  },
  archiveMovie(id) {
    return request(`/movies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      csrf: true,
    })
  },
  listTVSeries(params) {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined),
    )
    return request(`/tv-series?${query}`)
  },
  importTVSeries(tmdbId) {
    return request('/tv-series/import', {
      method: 'POST',
      body: { tmdbId },
      csrf: true,
    })
  },
  getTVSeries(id) {
    return request(`/tv-series/${encodeURIComponent(id)}`)
  },
  updateTVSeries(id, changes) {
    return request(`/tv-series/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: changes,
      csrf: true,
    })
  },
  archiveTVSeries(id) {
    return request(`/tv-series/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      csrf: true,
    })
  },
  listUsers(params) {
    const query = new URLSearchParams(
      Object.entries(params).filter(([, value]) => value !== '' && value !== undefined),
    )
    return request(`/users?${query}`)
  },
  getUser(id) {
    return request(`/users/${encodeURIComponent(id)}`)
  },
  updateUserRole(id, role) {
    return request(`/users/${encodeURIComponent(id)}/role`, {
      method: 'PATCH',
      body: { role },
      csrf: true,
    })
  },
  revokeUserSessions(id) {
    return request(`/users/${encodeURIComponent(id)}/revoke-sessions`, {
      method: 'POST',
      csrf: true,
    })
  },
  sendUserPasswordReset(id) {
    return request(`/users/${encodeURIComponent(id)}/password-reset`, {
      method: 'POST',
      csrf: true,
    })
  },
  deleteUser(id) {
    return request(`/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      csrf: true,
    })
  },
  getInactiveUsers(days) {
    const query = new URLSearchParams({ days: String(days) })
    return request(`/users/inactive?${query}`)
  },
  sendReengagement({ days, subject, message }) {
    return request('/users/re-engagement', {
      method: 'POST',
      body: { days, subject, message },
      csrf: true,
    })
  },
  sendReengagementTest() {
    return request('/users/re-engagement/test', {
      method: 'POST',
      csrf: true,
    })
  },
}
