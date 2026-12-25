import React, { useEffect, useRef, useState } from 'react'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import { buildDataExport, loadPreferences, savePreferences } from '../lib/preferences.js'
import styles from './AccountPage.module.css'

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
const MAX_AVATAR_DATA_URL_LENGTH = 400 * 1024
const AVATAR_DIMENSION = 256
const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

function initials(name, email) {
  const words = (name || '').trim().split(/\s+/).filter(Boolean)
  if (words.length > 1) return `${words[0][0]}${words.at(-1)[0]}`.toUpperCase()
  return (words[0]?.[0] || email?.[0] || 'A').toUpperCase()
}

function formatMembershipDate(value) {
  const date = value ? new Date(value) : null
  if (!date || Number.isNaN(date.getTime())) return 'Membership date unavailable'
  return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long' }).format(date)
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('This image could not be opened. Choose a valid JPEG, PNG, or WebP image.'))
    }
    image.src = objectUrl
  })
}

async function prepareAvatar(file) {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Choose a JPEG, PNG, or WebP image.')
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Profile pictures must be 5 MB or smaller.')
  }

  const image = await readImage(file)
  const canvas = document.createElement('canvas')
  canvas.width = AVATAR_DIMENSION
  canvas.height = AVATAR_DIMENSION
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Your browser could not prepare this image.')

  const cropSize = Math.min(image.naturalWidth, image.naturalHeight)
  const cropX = (image.naturalWidth - cropSize) / 2
  const cropY = (image.naturalHeight - cropSize) / 2
  context.drawImage(
    image,
    cropX,
    cropY,
    cropSize,
    cropSize,
    0,
    0,
    AVATAR_DIMENSION,
    AVATAR_DIMENSION,
  )

  for (const quality of [0.86, 0.72, 0.58, 0.44]) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality)
    if (dataUrl.length <= MAX_AVATAR_DATA_URL_LENGTH) return dataUrl
  }
  throw new Error('This picture could not be compressed enough. Choose another image.')
}

export default function AccountPage({ onBrowse }) {
  const { user, logout, updateProfile, changePassword } = useCustomerAuth()
  const { watchlist, recent } = useCustomerLibrary()
  const [preferences, setPreferences] = useState(() => loadPreferences())
  const fileInputRef = useRef(null)
  const [displayName, setDisplayName] = useState(user?.profile?.displayName || '')
  const [avatarUrl, setAvatarUrl] = useState(user?.profile?.avatarUrl || '')
  const [pendingAvatar, setPendingAvatar] = useState(false)
  const [profilePending, setProfilePending] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [profileSuccess, setProfileSuccess] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordPending, setPasswordPending] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [passwordSuccess, setPasswordSuccess] = useState('')
  const [logoutPending, setLogoutPending] = useState(false)
  const [logoutError, setLogoutError] = useState('')

  useEffect(() => {
    setDisplayName(user?.profile?.displayName || '')
    setAvatarUrl(user?.profile?.avatarUrl || '')
  }, [user?.id, user?.profile?.displayName, user?.profile?.avatarUrl])

  async function handlePictureChange(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setProfileError('')
    setProfileSuccess('')
    setPendingAvatar(true)
    try {
      setAvatarUrl(await prepareAvatar(file))
    } catch (error) {
      setProfileError(error.message || 'This profile picture could not be prepared.')
    } finally {
      setPendingAvatar(false)
    }
  }

  async function handleProfileSave(event) {
    event.preventDefault()
    setProfileError('')
    setProfileSuccess('')
    const cleanName = displayName.trim()
    if (!cleanName || cleanName.length > 80 || /[\u0000-\u001f\u007f]/.test(cleanName)) {
      setProfileError('Name must be between 1 and 80 valid characters.')
      return
    }

    setProfilePending(true)
    try {
      await updateProfile({ displayName: cleanName, avatarUrl: avatarUrl || null })
      setProfileSuccess('Your profile has been updated.')
    } catch (error) {
      setProfileError(error.message || 'Your profile could not be saved.')
    } finally {
      setProfilePending(false)
    }
  }

  async function handlePasswordChange(event) {
    event.preventDefault()
    setPasswordError('')
    setPasswordSuccess('')
    if (newPassword.length < 12 || newPassword.length > 128) {
      setPasswordError('Your new password must be between 12 and 128 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('The new passwords do not match.')
      return
    }
    if (newPassword === currentPassword) {
      setPasswordError('Choose a new password that differs from your current password.')
      return
    }

    setPasswordPending(true)
    try {
      await changePassword({ currentPassword, newPassword, confirmPassword })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordSuccess('Your password has been changed.')
    } catch (error) {
      setPasswordError(error.message || 'Your password could not be changed.')
    } finally {
      setPasswordPending(false)
    }
  }

  function updatePreference(key, value) {
    setPreferences(current => savePreferences({ ...current, [key]: value }))
  }

  function downloadData() {
    const payload = buildDataExport({ user, watchlist, recent })
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'alphaplay-my-data.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  async function handleLogout() {
    setLogoutPending(true)
    setLogoutError('')
    try {
      await logout()
      onBrowse()
    } catch (error) {
      setLogoutError(error.message || 'Unable to sign out right now. Please try again.')
    } finally {
      setLogoutPending(false)
    }
  }

  return (
    <section className={styles.accountPage} aria-labelledby="account-title">
      <header className={styles.pageHeading}>
        <p className={styles.eyebrow}>Your ALPHAPLAY account</p>
        <h1 id="account-title">Account settings</h1>
        <p>Manage your profile and keep your account secure.</p>
      </header>

      <div className={styles.dashboard}>
        <form className={styles.card} onSubmit={handleProfileSave}>
          <div className={styles.cardHeading}>
            <div>
              <p className={styles.cardEyebrow}>Personal details</p>
              <h2>Your profile</h2>
            </div>
            <span className={styles.memberSince}>Member since {formatMembershipDate(user?.createdAt)}</span>
          </div>

          <div className={styles.identity}>
            <div className={styles.avatarFrame}>
              {avatarUrl
                ? <img className={styles.avatar} src={avatarUrl} alt="Profile picture preview" />
                : <span className={styles.avatarInitials} aria-label="Profile initials">
                  {initials(user?.profile?.displayName || displayName, user?.email)}
                </span>}
            </div>
            <div className={styles.pictureActions}>
              <strong>Profile picture</strong>
              <span>JPEG, PNG, or WebP · up to 5 MB</span>
              <div className={styles.inlineActions}>
                <button
                  type="button"
                  className={styles.secondaryButton}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={pendingAvatar || profilePending}
                >
                  {pendingAvatar ? 'Preparing…' : 'Upload picture'}
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    className={styles.textButton}
                    onClick={() => setAvatarUrl('')}
                    disabled={profilePending}
                  >
                    Remove
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                className={styles.fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePictureChange}
                aria-hidden="true"
                tabIndex={-1}
                aria-label="Choose a profile picture"
              />
            </div>
          </div>

          <label className={styles.field}>
            <span>Display name</span>
            <input
              autoComplete="name"
              maxLength={80}
              value={displayName}
              onChange={event => setDisplayName(event.target.value)}
              required
            />
          </label>
          <div className={styles.field}>
            <span>Email address</span>
            <div className={styles.readOnlyField}>{user?.email}</div>
            <small>Email address is used to sign in and can’t be changed here.</small>
          </div>

          {profileError && <p className={styles.error} role="alert">{profileError}</p>}
          {profileSuccess && <p className={styles.success} role="status">{profileSuccess}</p>}
          <button type="submit" className={styles.primaryButton} disabled={profilePending || pendingAvatar}>
            {profilePending ? 'Saving profile…' : 'Save profile'}
          </button>
        </form>

        <form className={styles.card} onSubmit={handlePasswordChange}>
          <div className={styles.cardHeading}>
            <div>
              <p className={styles.cardEyebrow}>Account security</p>
              <h2>Change password</h2>
            </div>
            <span className={styles.securityMark} aria-hidden="true">●</span>
          </div>
          <p className={styles.cardDescription}>Confirm your current password before choosing a new one.</p>

          <label className={styles.field}>
            <span>Current password</span>
            <input
              type="password"
              autoComplete="current-password"
              maxLength={128}
              value={currentPassword}
              onChange={event => setCurrentPassword(event.target.value)}
              required
            />
          </label>
          <label className={styles.field}>
            <span>New password</span>
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              value={newPassword}
              onChange={event => setNewPassword(event.target.value)}
              required
            />
            <small>Use 12 to 128 characters.</small>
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

          {passwordError && <p className={styles.error} role="alert">{passwordError}</p>}
          {passwordSuccess && <p className={styles.success} role="status">{passwordSuccess}</p>}
          <button type="submit" className={styles.primaryButton} disabled={passwordPending}>
            {passwordPending ? 'Updating password…' : 'Update password'}
          </button>
        </form>

        <section className={styles.card} aria-labelledby="preferences-title">
          <div className={styles.cardHeading}>
            <div>
              <p className={styles.cardEyebrow}>On this device</p>
              <h2 id="preferences-title">Preferences</h2>
            </div>
          </div>
          <p className={styles.cardDescription}>
            These settings are saved on this device. Your profile, My List and
            Recently Watched sync to your account on every device you sign in on.
          </p>
          <label className={styles.field}>
            <span>Notifications</span>
            <select
              value={preferences.notifications ? 'on' : 'off'}
              onChange={event => updatePreference('notifications', event.target.value === 'on')}
            >
              <option value="on">On</option>
              <option value="off">Off</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>Autoplay trailers</span>
            <select
              value={preferences.autoplayTrailers ? 'on' : 'off'}
              onChange={event => updatePreference('autoplayTrailers', event.target.value === 'on')}
            >
              <option value="on">On</option>
              <option value="off">Off</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>Default original language</span>
            <select
              value={preferences.defaultLanguage}
              onChange={event => updatePreference('defaultLanguage', event.target.value)}
            >
              <option value="all">All languages</option>
              <option value="en">English</option>
              <option value="fr">French</option>
              <option value="es">Spanish</option>
              <option value="hi">Hindi</option>
              <option value="ja">Japanese</option>
              <option value="ko">Korean</option>
              <option value="ar">Arabic</option>
              <option value="pt">Portuguese</option>
              <option value="de">German</option>
              <option value="it">Italian</option>
              <option value="zh">Chinese</option>
            </select>
          </label>
          <div className={styles.footerActions}>
            <button type="button" className={styles.secondaryButton} onClick={downloadData}>
              Download my data
            </button>
          </div>
        </section>

        <section className={`${styles.card} ${styles.accountInfo}`}>
          <div className={styles.cardHeading}>
            <div>
              <p className={styles.cardEyebrow}>Account information</p>
              <h2>Your ALPHAPLAY membership</h2>
            </div>
          </div>
          <dl className={styles.infoList}>
            <div><dt>Account email</dt><dd>{user?.email}</dd></div>
            <div><dt>Membership</dt><dd>Active</dd></div>
            <div><dt>Joined</dt><dd>{formatMembershipDate(user?.createdAt)}</dd></div>
          </dl>
          {logoutError && <p className={styles.error} role="alert">{logoutError}</p>}
          <div className={styles.footerActions}>
            <button type="button" className={styles.signOutButton} onClick={handleLogout} disabled={logoutPending}>
              {logoutPending ? 'Signing out…' : 'Sign out'}
            </button>
            <button type="button" className={styles.secondaryButton} onClick={onBrowse}>
              Back to ALPHAPLAY
            </button>
          </div>
        </section>
      </div>
    </section>
  )
}
