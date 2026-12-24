import React, { useEffect, useState } from 'react'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import styles from './AuthPage.module.css'

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254
}

export default function PasswordRecoveryPage({ mode, onBackToLogin }) {
  const { requestPasswordReset, resetPassword } = useCustomerAuth()
  const isReset = mode === 'reset'
  const [token] = useState(() => (
    isReset ? new URLSearchParams(window.location.hash.slice(1)).get('token') || '' : ''
  ))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(
    isReset && !token ? 'This password reset link is invalid or has expired.' : '',
  )
  const [success, setSuccess] = useState('')

  useEffect(() => {
    if (!isReset || !window.location.hash) return
    const url = new URL(window.location.href)
    url.hash = ''
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}`,
    )
  }, [isReset])

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSuccess('')

    if (isReset) {
      if (!token) {
        setError('This password reset link is invalid or has expired.')
        return
      }
      if (password.length < 12 || password.length > 128) {
        setError('Use a password between 12 and 128 characters.')
        return
      }
      if (password !== confirmPassword) {
        setError('The passwords do not match.')
        return
      }
    } else {
      const cleanEmail = email.trim().toLowerCase()
      if (!isValidEmail(cleanEmail)) {
        setError('Enter a valid email address.')
        return
      }
    }

    setPending(true)
    try {
      if (isReset) {
        await resetPassword({ token, password, confirmPassword })
        setPassword('')
        setConfirmPassword('')
        setSuccess('Your password has been reset. You can now sign in.')
      } else {
        const message = await requestPasswordReset({ email: email.trim().toLowerCase() })
        setSuccess(message)
      }
    } catch (requestError) {
      setError(requestError.message || 'We could not complete your request. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className={styles.authPage} aria-labelledby="recovery-title">
      <div className={styles.authCard}>
        <div className={styles.brandMark} aria-hidden="true">A</div>
        <p className={styles.eyebrow}>Every Story. One Destination.</p>
        <h1 id="recovery-title">{isReset ? 'Reset your password' : 'Forgot your password?'}</h1>
        <p className={styles.description}>
          {isReset
            ? 'Choose a new password for your ALPHAPLAY account.'
            : 'Enter the email address linked to your ALPHAPLAY account.'}
        </p>

        {success && <p className={styles.success} role="status">{success}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}

        {!success && (!isReset || token) && (
          <form className={styles.form} onSubmit={submit} noValidate>
            {isReset ? (
              <>
                <label className={styles.field}>
                  <span>New password</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    maxLength={128}
                    value={password}
                    onChange={event => setPassword(event.target.value)}
                    required
                  />
                </label>
                <label className={styles.field}>
                  <span>Confirm new password</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    maxLength={128}
                    value={confirmPassword}
                    onChange={event => setConfirmPassword(event.target.value)}
                    required
                  />
                </label>
                <p className={styles.passwordHint}>Use between 12 and 128 characters.</p>
              </>
            ) : (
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
            )}
            <button type="submit" className={styles.submit} disabled={pending}>
              {pending
                ? 'Please wait…'
                : isReset
                  ? 'Save new password'
                  : 'Send reset link'}
            </button>
          </form>
        )}

        <p className={styles.switchMode}>
          {success && isReset ? 'Password updated. ' : 'Remembered your password? '}
          <button type="button" onClick={onBackToLogin} disabled={pending}>
            Sign in
          </button>
        </p>
      </div>
    </section>
  )
}
