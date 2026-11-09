const AUTH_API_PATH = '/api/auth'

export class CustomerAuthError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'CustomerAuthError'
    this.status = status
  }
}

let currentUserRequest

async function readResponse(response) {
  if (response.status === 204) return null

  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    throw new CustomerAuthError('The authentication service returned an unexpected response.', response.status)
  }

  try {
    return await response.json()
  } catch {
    throw new CustomerAuthError('The authentication service returned invalid data.', response.status)
  }
}

async function fetchJson(path, options = {}) {
  const response = await fetch(`${AUTH_API_PATH}${path}`, {
    credentials: 'include',
    ...options,
  })
  const data = await readResponse(response)

  if (!response.ok) {
    throw new CustomerAuthError(
      typeof data?.error === 'string' ? data.error : 'The authentication request failed.',
      response.status,
    )
  }

  return data
}

async function getCsrfToken() {
  const data = await fetchJson('/csrf', { cache: 'no-store' })
  if (typeof data?.csrfToken !== 'string' || !data.csrfToken) {
    throw new CustomerAuthError('Could not prepare a secure authentication request.')
  }
  return data.csrfToken
}

async function post(path, body) {
  return mutate('POST', path, body)
}

async function mutate(method, path, body) {
  const csrfToken = await getCsrfToken()
  return fetchJson(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify(body),
  })
}

function getUser(data) {
  if (
    !data?.user
    || typeof data.user.id !== 'string'
    || typeof data.user.email !== 'string'
  ) {
    throw new CustomerAuthError('The authentication service returned an invalid account.')
  }
  return data.user
}

export const customerAuthApi = {
  async register({ name, email, password }) {
    return getUser(await post('/register', { name, email, password }))
  },

  async login({ email, password }) {
    const data = await post('/login', { email, password })
    const user = getUser(data)
    currentUserRequest = Promise.resolve(user)
    return user
  },

  async getCurrentUser() {
    if (!currentUserRequest) {
      currentUserRequest = fetchJson('/me', { cache: 'no-store' })
        .then(getUser)
        .catch(error => {
          currentUserRequest = null
          throw error
        })
    }
    return currentUserRequest
  },

  async updateProfile(profile) {
    const data = await mutate('PATCH', '/profile', profile)
    const user = getUser(data)
    currentUserRequest = Promise.resolve(user)
    return user
  },

  async changePassword({ currentPassword, newPassword, confirmPassword }) {
    await post('/change-password', { currentPassword, newPassword, confirmPassword })
  },

  async requestPasswordReset({ email }) {
    const data = await post('/forgot-password', { email })
    if (typeof data?.message !== 'string') {
      throw new CustomerAuthError('The authentication service returned an invalid response.')
    }
    return data.message
  },

  async resetPassword({ token, password, confirmPassword }) {
    await post('/reset-password', { token, password, confirmPassword })
    currentUserRequest = null
  },

  async logout() {
    await post('/logout')
    currentUserRequest = null
  },

  clearCurrentUserCache() {
    currentUserRequest = null
  },
}
