import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { CustomerAuthError, customerAuthApi } from './customerAuth.js'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  customerAuthApi.clearCurrentUserCache()
})

test('login retrieves CSRF protection and sends cookies and token with the mutation', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    if (url.endsWith('/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'csrf-fixture' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({ user: { id: 'user-1', email: 'member@example.com' } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  const user = await customerAuthApi.login({ email: 'member@example.com', password: 'a-password' })
  assert.equal(user.id, 'user-1')
  assert.equal(calls.length, 2)
  assert.equal(calls[0].url, '/api/auth/csrf')
  assert.equal(calls[0].options.credentials, 'include')
  assert.equal(calls[1].url, '/api/auth/login')
  assert.equal(calls[1].options.credentials, 'include')
  assert.equal(calls[1].options.headers['X-CSRF-Token'], 'csrf-fixture')
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    email: 'member@example.com',
    password: 'a-password',
  })
})

test('authentication errors preserve the server error message and status', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Email or password is incorrect.' }), {
    status: 401,
    headers: { 'content-type': 'application/json' },
  })

  await assert.rejects(
    customerAuthApi.getCurrentUser(),
    error => error instanceof CustomerAuthError
      && error.status === 401
      && error.message === 'Email or password is incorrect.',
  )
})

test('logout sends a CSRF-protected request and clears the cached user', async () => {
  const urls = []
  globalThis.fetch = async (url, options) => {
    urls.push({ url, options })
    if (url.endsWith('/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'csrf-fixture' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(null, { status: 204 })
  }

  await customerAuthApi.logout()
  assert.equal(urls.at(-1).url, '/api/auth/logout')
  assert.equal(urls.at(-1).options.headers['X-CSRF-Token'], 'csrf-fixture')
})

test('profile updates use CSRF protection and refresh the cached account', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    if (url.endsWith('/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'csrf-fixture' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(JSON.stringify({
      user: {
        id: 'user-1',
        email: 'member@example.com',
        createdAt: '2024-01-01T00:00:00.000Z',
        profile: { displayName: 'Updated Member', avatarUrl: null },
      },
    }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  const user = await customerAuthApi.updateProfile({ displayName: 'Updated Member', avatarUrl: null })
  assert.equal(user.profile.displayName, 'Updated Member')
  assert.equal(calls[1].url, '/api/auth/profile')
  assert.equal(calls[1].options.method, 'PATCH')
  assert.equal(calls[1].options.credentials, 'include')
  assert.equal(calls[1].options.headers['X-CSRF-Token'], 'csrf-fixture')
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    displayName: 'Updated Member',
    avatarUrl: null,
  })
  assert.equal(await customerAuthApi.getCurrentUser(), user)
})

test('password changes use a CSRF-protected request without returning authentication data', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    if (url.endsWith('/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'csrf-fixture' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(null, { status: 204 })
  }

  await customerAuthApi.changePassword({
    currentPassword: 'current-password',
    newPassword: 'new-password-123',
    confirmPassword: 'new-password-123',
  })
  assert.equal(calls[1].url, '/api/auth/change-password')
  assert.equal(calls[1].options.method, 'POST')
  assert.equal(calls[1].options.headers['X-CSRF-Token'], 'csrf-fixture')
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    currentPassword: 'current-password',
    newPassword: 'new-password-123',
    confirmPassword: 'new-password-123',
  })
})

test('password recovery requests use the same-origin CSRF-protected auth API', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    if (url.endsWith('/csrf')) {
      return new Response(JSON.stringify({ csrfToken: 'csrf-fixture' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    if (url.endsWith('/forgot-password')) {
      return new Response(JSON.stringify({
        message: 'If an account exists for that email, a password reset link will be sent.',
      }), {
        status: 202,
        headers: { 'content-type': 'application/json' },
      })
    }
    return new Response(null, { status: 204 })
  }

  const message = await customerAuthApi.requestPasswordReset({ email: 'member@example.com' })
  assert.match(message, /If an account exists/)
  assert.equal(calls[1].url, '/api/auth/forgot-password')
  assert.equal(calls[1].options.headers['X-CSRF-Token'], 'csrf-fixture')
  assert.deepEqual(JSON.parse(calls[1].options.body), { email: 'member@example.com' })

  await customerAuthApi.resetPassword({
    token: 'reset-token-fixture',
    password: 'a-new-strong-password',
    confirmPassword: 'a-new-strong-password',
  })
  assert.equal(calls[3].url, '/api/auth/reset-password')
  assert.equal(calls[3].options.headers['X-CSRF-Token'], 'csrf-fixture')
  assert.deepEqual(JSON.parse(calls[3].options.body), {
    token: 'reset-token-fixture',
    password: 'a-new-strong-password',
    confirmPassword: 'a-new-strong-password',
  })
})
