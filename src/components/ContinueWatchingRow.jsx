import React, { useEffect, useMemo, useState } from 'react'
import { IMG_BASE_LG, posterUrl } from '../lib/api.js'
import { readWatchProgress, removeWatchProgress } from '../lib/watchProgress.js'
import { getContinueWatchingItems } from '../lib/continueWatching.js'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import styles from './ContinueWatchingRow.module.css'

function activityKey(item) {
  return `${item.mediaType}:${item.tmdbId}`
}

function ContinueCard({ item, onResume, onRemove, removing }) {
  const title = item.title || 'Untitled'
  const poster = item.backdropPath ? `${IMG_BASE_LG}${item.backdropPath}` : posterUrl(item.posterPath)
  const minutesLeft = item.durationSeconds > 0 ? Math.max(1, Math.ceil((item.durationSeconds - item.positionSeconds) / 60)) : null
  const episode = item.mediaType === 'TV'
    ? `Season ${item.seasonNumber} · Episode ${item.episodeNumber}`
    : 'Movie'

  return (
    <article className={styles.card}>
      <button
        type="button"
        className={styles.posterButton}
        onClick={() => onResume(item)}
        aria-label={`Continue watching ${title}${item.mediaType === 'TV' ? `, ${episode}` : ''}`}
      >
        <span className={styles.poster}>
          {poster
            ? <img src={poster} alt="" loading="lazy" />
            : <span className={styles.posterFallback} aria-hidden="true">{title.slice(0, 2)}</span>}
          <span className={styles.playIcon} aria-hidden="true">▶</span>
        </span>
      </button>
      <div className={styles.cardDetails}>
        <div className={styles.copy}>
          <strong title={title}>{title}</strong>
          <span>{episode}{minutesLeft ? ` · ${minutesLeft}m left` : ''}</span>
        </div>
        {Number.isFinite(item.progress) && item.progress >= 0 && item.progress <= 100 && (
          <div
            className={styles.progressTrack}
            role="progressbar"
            aria-label={`Playback progress for ${title}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={item.progress}
          >
            <span style={{ width: `${item.progress}%` }} />
          </div>
        )}
        <button
          type="button"
          className={styles.continueButton}
          onClick={() => onResume(item)}
        >
          Continue
        </button>
      </div>
      <button
        type="button"
        className={styles.removeButton}
        onClick={() => onRemove(item)}
        disabled={removing}
        aria-label={`Remove ${title} and its recent activity`}
        title="Remove from Continue Watching and Recently Watched"
      >
        {removing ? '…' : '×'}
      </button>
    </article>
  )
}

function SkeletonCard() {
  return (
    <div className={styles.skeletonCard} aria-hidden="true">
      <div className={styles.skeletonPoster} />
      <div className={styles.skeletonLine} />
      <div className={styles.skeletonShortLine} />
      <div className={styles.skeletonAction} />
    </div>
  )
}

export default function ContinueWatchingRow({
  isAuthenticated,
  onResume,
  onSignIn,
}) {
  const {
    recent,
    recentStatus,
    error,
    refreshRecent,
    removeRecent,
  } = useCustomerLibrary()
  const [removingKey, setRemovingKey] = useState('')
  const [removeError, setRemoveError] = useState('')
  const [localProgress, setLocalProgress] = useState(() => readWatchProgress())
  useEffect(() => {
    const refresh = () => setLocalProgress(readWatchProgress())
    window.addEventListener('alphaplay:watch-progress', refresh)
    window.addEventListener('focus', refresh)
    return () => { window.removeEventListener('alphaplay:watch-progress', refresh); window.removeEventListener('focus', refresh) }
  }, [])
  const items = useMemo(() => getContinueWatchingItems(recent, localProgress), [recent, localProgress])

  useEffect(() => {
    if (isAuthenticated && recentStatus === 'idle') refreshRecent().catch(() => {})
  }, [isAuthenticated, recentStatus, refreshRecent])


  if (isAuthenticated && (recentStatus === 'idle' || recentStatus === 'loading') && items.length === 0) {
    return (
      <section className={styles.section} aria-labelledby="continue-watching-title">
        <div className={styles.heading}>
          <h2 id="continue-watching-title">Continue Watching</h2>
        </div>
        <div className={styles.row} role="status" aria-label="Loading Continue Watching">
          {[0, 1, 2, 3].map(index => <SkeletonCard key={index} />)}
        </div>
      </section>
    )
  }

  if (isAuthenticated && recentStatus === 'error' && items.length === 0) {
    return (
      <section className={styles.section} aria-labelledby="continue-watching-title">
        <div className={styles.heading}>
          <h2 id="continue-watching-title">Continue Watching</h2>
        </div>
        <p className={styles.error} role="alert">
          {error || 'Continue Watching could not be loaded.'}
          <button type="button" onClick={() => refreshRecent().catch(() => {})}>Retry</button>
        </p>
      </section>
    )
  }

  if (items.length === 0) return null

  async function handleRemove(item) {
    const key = activityKey(item)
    setRemovingKey(key)
    setRemoveError('')
    try {
      removeWatchProgress(item.mediaType, item.tmdbId)
      setLocalProgress(readWatchProgress())
      if (isAuthenticated) await removeRecent(item.mediaType, item.tmdbId)
    } catch (requestError) {
      setRemoveError(requestError.message || 'This title could not be removed.')
    } finally {
      setRemovingKey('')
    }
  }

  return (
    <section className={styles.section} aria-labelledby="continue-watching-title">
      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>Your latest activity</p>
          <h2 id="continue-watching-title">Continue Watching</h2>
        </div>
        <div className={styles.arrows}>
          <button
            type="button"
            onClick={() => document.getElementById('continue-watching-row')?.scrollBy({ left: -420, behavior: 'smooth' })}
            aria-label="Scroll Continue Watching left"
          >‹</button>
          <button
            type="button"
            onClick={() => document.getElementById('continue-watching-row')?.scrollBy({ left: 420, behavior: 'smooth' })}
            aria-label="Scroll Continue Watching right"
          >›</button>
        </div>
      </div>
      {removeError && <p className={styles.error} role="alert">{removeError}</p>}
      <div className={styles.row} id="continue-watching-row" aria-label="Continue watching titles">
        {items.map(item => (
          <ContinueCard
            key={activityKey(item)}
            item={item}
            onResume={onResume}
            onRemove={handleRemove}
            removing={removingKey === activityKey(item)}
          />
        ))}
      </div>
    </section>
  )
}
