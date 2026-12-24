import React, { useState } from 'react'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import styles from './AuthPage.module.css'

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254
}

export default function AuthPage({ initialMode = 'login', onBrowse, onForgotPassword }) {
  const { login, register } = useCustomerAuth()
  const [mode, setMode] = useState(initialMode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function changeMode(nextMode) {
    setMode(nextMode)
    setError('')
    setSuccess('')
  }

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')

    const cleanEmail = email.trim().toLowerCase()
    if (!validateEmail(cleanEmail)) {
      setError('Enter a valid email address.')
      return
    }

    if (mode === 'register') {
      const cleanName = name.trim()
      if (!cleanName || cleanName.length > 80 || /[\u0000-\u001f\u007f]/.test(cleanName)) {
        setError('Name must be between 1 and 80 valid characters.')
        return
      }
      if (password.length < 12 || password.length > 128) {
        setError('Password must be between 12 and 128 characters.')
        return
      }
      if (password !== confirmPassword) {
        setError('The passwords do not match.')
        return
      }
    } else if (!password || password.length > 128) {
      setError('Enter your password.')
      return
    }

    setPending(true)
    try {
      if (mode === 'register') {
        await register({ name: name.trim(), email: cleanEmail, password })
        setMode('login')
        setPassword('')
        setConfirmPassword('')
        setSuccess('Your account is ready. Sign in to continue.')
      } else {
        await login({ email: cleanEmail, password })
        onBrowse()
      }
    } catch (requestError) {
      setError(requestError.message || 'We could not complete your request. Please try again.')
    } finally {
      setPending(false)
    }
  }

  const registering = mode === 'register'
  const passwordType = showPassword ? 'text' : 'password'

  return (
    <section className={styles.authPage} aria-labelledby="auth-title">
      <div className={styles.authCard}>
        <div className={styles.brandMark} aria-hidden="true">A</div>
        <p className={styles.eyebrow}>Every Story. One Destination.</p>
        <h1 id="auth-title">{registering ? 'Create your account' : 'Welcome back'}</h1>
        <p className={styles.description}>
          {registering
            ? 'Join ALPHAPLAY and make your next story easier to find.'
            : 'Sign in to your ALPHAPLAY account.'}
        </p>

        {success && <p className={styles.success} role="status">{success}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}

        <form className={styles.form} onSubmit={submit} noValidate>
          {registering && (
            <label className={styles.field}>
              <span>Display name</span>
              <input
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={event => setName(event.target.value)}
                required
              />
            </label>
          )}
          <label className={styles.field}>
            <span>Email</span>
            <input
              type="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={event => setEmail(event.target.value)}
              required
            />
          </label>
          <label className={styles.field}>
            <span>Password</span>
            <span className={styles.passwordInput}>
              <input
                type={passwordType}
                autoComplete={registering ? 'new-password' : 'current-password'}
                maxLength={128}
                value={password}
                onChange={event => setPassword(event.target.value)}
                required
              />
              <button
                type="button"
                className={styles.showPassword}
                onClick={() => setShowPassword(value => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </span>
          </label>
          {!registering && (
            <button
              type="button"
              className={styles.forgotPassword}
              onClick={onForgotPassword}
              disabled={pending}
            >
              Forgot password?
            </button>
          )}
          {registering && (
            <label className={styles.field}>
              <span>Confirm password</span>
              <input
                type={passwordType}
                autoComplete="new-password"
                maxLength={128}
                value={confirmPassword}
                onChange={event => setConfirmPassword(event.target.value)}
                required
              />
            </label>
          )}
          {registering && <p className={styles.passwordHint}>Use between 12 and 128 characters.</p>}
          <button type="submit" className={styles.submit} disabled={pending}>
            {pending ? 'Please wait…' : registering ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className={styles.switchMode}>
          {registering ? 'Already have an account?' : 'New to ALPHAPLAY?'}{' '}
          <button
            type="button"
            onClick={() => changeMode(registering ? 'login' : 'register')}
            disabled={pending}
          >
            {registering ? 'Sign in' : 'Create account'}
          </button>
        </p>
        <button type="button" className={styles.browse} onClick={onBrowse} disabled={pending}>
          Continue browsing as a guest
        </button>
      </div>
    </section>
  )
}
