import React, { useEffect, useState } from 'react'
import { posterUrl } from '../lib/api.js'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import styles from './LibraryPage.module.css'

function mediaTypeName(mediaType) {
  return mediaType === 'TV' ? 'TV Series' : 'Movie'
}

function formatOpenedAt(value) {
  if (!value) return 'Recently opened'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Recently opened'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function createMediaItem(entry) {
  if (entry.mediaType === 'TV') {
    return {
      id: entry.tmdbId,
      name: entry.title,
      poster_path: entry.posterPath,
      first_air_date: '',
      media_type: 'tv',
    }
  }
  return {
    id: entry.tmdbId,
    title: entry.title,
    poster_path: entry.posterPath,
    release_date: '',
    media_type: 'movie',
  }
}

export default function LibraryPage({ mode, onOpenMovie, onOpenTV, onSignIn, onBrowse }) {
  const isRecent = mode === 'recent'
  const { status: authStatus } = useCustomerAuth()
  const {
    watchlist,
    watchlistStatus,
    recent,
    recentStatus,
    error,
    removeFromWatchlist,
    refreshRecent,
    refreshWatchlist,
    clearError,
  } = useCustomerLibrary()
  const [removingKey, setRemovingKey] = useState('')
  const [actionError, setActionError] = useState('')
  const [removalPending, setRemovalPending] = useState(false)

  useEffect(() => {
    if (isRecent && recentStatus === 'idle') refreshRecent().catch(() => {})
  }, [isRecent, recentStatus, refreshRecent])

  const items = isRecent ? recent : watchlist
  const status = isRecent ? recentStatus : watchlistStatus
  const pageError = actionError || (status === 'error' ? error : '')

  async function removeItem(item) {
    const key = `${item.mediaType}:${item.tmdbId}`
    setRemovingKey(key)
    setRemovalPending(true)
    setActionError('')
    clearError()
    try {
      await removeFromWatchlist(item.mediaType, item.tmdbId)
    } catch (requestError) {
      setActionError(requestError.message || 'Unable to remove this item.')
    } finally {
      setRemovingKey('')
      setRemovalPending(false)
    }
  }

  function openItem(item) {
    const media = createMediaItem(item)
    if (item.mediaType === 'TV') onOpenTV(media, isRecent ? item : null)
    else onOpenMovie(media)
  }

  return (
    <section className={styles.libraryPage} aria-labelledby="library-title">
      <header className={styles.heading}>
        <p className={styles.eyebrow}>Your ALPHAPLAY library</p>
        <h1 id="library-title">{isRecent ? 'Recently Watched' : 'My List'}</h1>
        <p>
          {isRecent
            ? 'Titles and episodes you recently opened. This is not playback progress.'
            : 'Your saved movies and series, all in one place.'}
        </p>
      </header>

      {!isRecent && authStatus === 'unauthenticated' && (
        <div className={styles.guestNotice}>
          <span>Saved on this device. Sign in and your list will sync to your account.</span>
          <button type="button" onClick={onSignIn}>Sign in</button>
        </div>
      )}

      {pageError && (
        <div className={styles.error} role="alert">
          <span>{pageError}</span>
          <button type="button" onClick={() => (
            isRecent ? refreshRecent().catch(() => {}) : refreshWatchlist().catch(() => {})
          )}>Try again</button>
        </div>
      )}

      {status === 'loading' && (
        <div className={styles.loading} role="status">Loading your library…</div>
      )}

      {status === 'loaded' && items.length === 0 && (
        <div className={styles.empty}>
          <span className={styles.emptyMark} aria-hidden="true">{isRecent ? '◷' : '＋'}</span>
          <h2>{isRecent ? 'Nothing here yet' : 'Your list is waiting'}</h2>
          <p>
            {isRecent
              ? 'When you open a movie or choose a TV episode, it will appear here.'
              : 'Save movies and series as you explore ALPHAPLAY, and they’ll be ready when you are.'}
          </p>
          <button type="button" onClick={onBrowse}>Explore ALPHAPLAY</button>
        </div>
      )}

      {status === 'loaded' && items.length > 0 && (
        <div className={styles.grid}>
          {items.map(item => {
            const key = `${item.mediaType}:${item.tmdbId}:${item.seasonNumber ?? ''}:${item.episodeNumber ?? ''}`
            const poster = posterUrl(item.posterPath)
            const title = item.title || 'Untitled'
            return (
              <article className={styles.card} key={key}>
                <button
                  type="button"
                  className={styles.openButton}
                  onClick={() => openItem(item)}
                  aria-label={`Open ${title}${item.mediaType === 'TV' && item.seasonNumber ? `, season ${item.seasonNumber}, episode ${item.episodeNumber}` : ''}`}
                >
                  <span className={styles.poster}>
                    {poster
                      ? <img src={poster} alt="" loading="lazy" />
                      : <span aria-hidden="true">{title.slice(0, 2)}</span>}
                    <span className={styles.playOverlay} aria-hidden="true">▶</span>
                  </span>
                  <span className={styles.cardInfo}>
                    <strong>{title}</strong>
                    <span className={styles.mediaType}>{mediaTypeName(item.mediaType)}</span>
                    {isRecent && item.mediaType === 'TV' && item.seasonNumber && (
                      <span className={styles.episode}>
                        Season {item.seasonNumber} · Episode {item.episodeNumber}
                      </span>
                    )}
                    {isRecent && <time>{formatOpenedAt(item.openedAt)}</time>}
                  </span>
                </button>
                {!isRecent && (
                  <button
                    type="button"
                    className={styles.removeButton}
                    onClick={() => removeItem(item)}
                    disabled={removalPending}
                    aria-label={`Remove ${title} from My List`}
                  >
                    {removingKey === `${item.mediaType}:${item.tmdbId}` ? 'Removing…' : 'Remove'}
                  </button>
                )}
              </article>
            )
          })}
        </div>
      )}
      {status === 'error' && !items.length && (
        <div className={styles.empty}>
          <h2>Your library couldn’t load</h2>
          <p>Please check your connection and try again.</p>
          <button type="button" onClick={() => (
            isRecent ? refreshRecent().catch(() => {}) : refreshWatchlist().catch(() => {})
          )}>Retry</button>
        </div>
      )}
      <span className={styles.hiddenStatus} role="status" aria-live="polite">
        {removingKey ? `Removing ${removingKey} from My List` : ''}
      </span>
      {!items.length && status === 'idle' && (
        <div className={styles.empty}>
          <h2>Sign in to see your library</h2>
          <p>Your saved titles and recent activity are available with your ALPHAPLAY account.</p>
          <button type="button" onClick={onSignIn}>Sign in</button>
        </div>
      )}
    </section>
  )
}
