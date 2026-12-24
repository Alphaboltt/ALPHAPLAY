import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAdminAuth } from '../components/AdminAuthContext.jsx'
import { AdminApiError } from '../lib/adminApi.js'

function loginErrorMessage(error) {
  if (!(error instanceof AdminApiError)) {
    return 'Sign-in could not be completed. Please try again.'
  }
  if (error.status === 401) return 'Unable to sign in with those credentials.'
  if (error.status === 403) return 'The secure sign-in request could not be verified. Reload and try again.'
  if (error.status === 429) return 'Too many sign-in attempts. Please wait before trying again.'
  if (error.status === 0) return error.message
  return 'Sign-in could not be completed. Please try again.'
}

export default function LoginPage({ restoreError = '' }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const { login } = useAdminAuth()
  const navigate = useNavigate()

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await login(email.trim(), password)
      navigate('/overview', { replace: true })
    } catch (loginError) {
      setError(loginErrorMessage(loginError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-screen">
      <Link className="login-brand" to="/overview" aria-label="ALPHAPLAY Admin">
        <span className="brand-mark">A</span>
        <span className="brand-name">ALPHAPLAY</span>
        <span className="login-brand-divider" />
        <span className="login-brand-caption">ADMIN</span>
      </Link>
      <section className="login-card">
        <div className="login-emblem" aria-hidden="true">A</div>
        <span className="eyebrow">RESTRICTED ACCESS</span>
        <h1>Admin sign in</h1>
        <p className="login-description">Sign in to access the ALPHAPLAY administration workspace.</p>
        <form className="login-form" onSubmit={handleSubmit}>
          <label htmlFor="admin-email">Email address</label>
          <input
            id="admin-email"
            name="email"
            type="email"
            autoComplete="username"
            placeholder="name@company.com"
            value={email}
            onChange={event => setEmail(event.target.value)}
            required
          />
          <label htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            required
          />
          <button type="submit" className="login-submit" disabled={submitting}>
            {submitting ? 'Verifying…' : 'Continue'} {!submitting && <span aria-hidden="true">→</span>}
          </button>
        </form>
        {(error || restoreError) && (
          <p className="login-notice" role="alert">{error || restoreError}</p>
        )}
        <div className="login-security"><span className="secure-dot" /> Secure administrator access</div>
      </section>
      <p className="login-footer">ALPHAPLAY ADMIN <span>·</span> EVERY STORY. ONE DESTINATION.</p>
    </main>
  )
}
