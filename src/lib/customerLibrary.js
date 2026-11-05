const LIBRARY_API_PATH = '/api/library'

export class CustomerLibraryError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'CustomerLibraryError'
    this.status = status
  }
}

async function readResponse(response) {
  if (response.status === 204) return null
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    throw new CustomerLibraryError('The library service returned an unexpected response.', response.status)
  }

  try {
    return await response.json()
  } catch {
    throw new CustomerLibraryError('The library service returned invalid data.', response.status)
  }
}

async function request(path, options = {}) {
  const response = await fetch(`${LIBRARY_API_PATH}${path}`, {
    credentials: 'include',
    ...options,
  })
  const data = await readResponse(response)
  if (!response.ok) {
    throw new CustomerLibraryError(
      typeof data?.error === 'string' ? data.error : 'The library request failed.',
      response.status,
    )
  }
  return data
}

async function post(path, body) {
  const csrf = await request('/csrf', { cache: 'no-store' })
  if (typeof csrf?.csrfToken !== 'string' || !csrf.csrfToken) {
    throw new CustomerLibraryError('Could not prepare a secure library request.')
  }
  return request(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf.csrfToken,
    },
    body: JSON.stringify(body),
  })
}

async function deleteRequest(path) {
  const csrf = await request('/csrf', { cache: 'no-store' })
  if (typeof csrf?.csrfToken !== 'string' || !csrf.csrfToken) {
    throw new CustomerLibraryError('Could not prepare a secure library request.')
  }
  return request(path, {
    method: 'DELETE',
    headers: { 'X-CSRF-Token': csrf.csrfToken },
  })
}

export const customerLibraryApi = {
  async getWatchlist() {
    const data = await request('/watchlist', { cache: 'no-store' })
    if (!Array.isArray(data?.items)) throw new CustomerLibraryError('The watchlist response was invalid.')
    return data.items
  },

  async addToWatchlist(item) {
    const data = await post('/watchlist', item)
    if (!data?.item) throw new CustomerLibraryError('The saved item response was invalid.')
    return data.item
  },

  async removeFromWatchlist(mediaType, tmdbId) {
    await deleteRequest(`/watchlist/${encodeURIComponent(mediaType)}/${encodeURIComponent(tmdbId)}`)
  },

  async getRecent() {
    const data = await request('/recent', { cache: 'no-store' })
    if (!Array.isArray(data?.items)) throw new CustomerLibraryError('The recent activity response was invalid.')
    return data.items
  },

  async recordRecent(item) {
    const data = await post('/recent', item)
    if (!data?.item) throw new CustomerLibraryError('The recent activity response was invalid.')
    return data.item
  },

  async removeRecent(mediaType, tmdbId) {
    await deleteRequest(`/recent/${encodeURIComponent(mediaType)}/${encodeURIComponent(tmdbId)}`)
  },
}
