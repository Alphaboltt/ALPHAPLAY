import React, { useEffect, useRef, useState } from 'react'
import styles from './Player.module.css'

export default function Player({
  src,
  title,
  year,
  rating,
  overview,
  badge,
  onClose,
  episodeNavigation,
  watchPage = false,
  hideMeta = false,
}) {
  const playerShellRef = useRef(null)
  const [frameState, setFrameState] = useState('loading')
  const [frameAttempt, setFrameAttempt] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenError, setFullscreenError] = useState('')
  const canUseFullscreen = document.fullscreenEnabled
    && typeof Element !== 'undefined'
    && typeof Element.prototype.requestFullscreen === 'function'

  useEffect(() => {
    function updateFullscreenState() {
      setIsFullscreen(document.fullscreenElement === playerShellRef.current)
    }

    document.addEventListener('fullscreenchange', updateFullscreenState)
    return () => document.removeEventListener('fullscreenchange', updateFullscreenState)
  }, [])

  useEffect(() => {
    setFrameState('loading')
    setFullscreenError('')
  }, [src, frameAttempt])

  if (!src) return null

  async function toggleFullscreen() {
    setFullscreenError('')
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else if (typeof playerShellRef.current?.requestFullscreen === 'function') {
        await playerShellRef.current.requestFullscreen()
      } else {
        setFullscreenError('Fullscreen is not supported in this browser.')
      }
    } catch (error) {
      console.error('Unable to change player fullscreen state:', error)
      setFullscreenError('Fullscreen could not be opened. Use your browser’s fullscreen controls instead.')
    }
  }

  return (
    <section
      className={`${styles.wrap}${watchPage ? ` ${styles.watchPagePlayer}` : ''}`}
      ref={playerShellRef}
      aria-label={`${title} player`}
    >
      {!hideMeta && <div className={styles.meta}>
        <div className={styles.metaTop}>
          <div className={styles.heading}>
            <span className={styles.eyebrow}>Now watching</span>
            <h2 className={styles.title}>{title}</h2>
          </div>
          <div className={styles.actions}>
            {canUseFullscreen && (
              <button
                type="button"
                className={styles.controlButton}
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              >
                {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              </button>
            )}
            {onClose && (
              <button
                type="button"
                className={styles.closeBtn}
                onClick={onClose}
                aria-label="Close player"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        <div className={styles.pills} aria-label="Title information">
          {year && <span className={styles.pill}>{year}</span>}
          {rating && <span className={`${styles.pill} ${styles.rating}`}>★ {rating}</span>}
          {badge && <span className={`${styles.pill} ${styles.badge}`}>{badge}</span>}
        </div>
        {overview && <p className={styles.overview}>{overview}</p>}
      </div>}

      {episodeNavigation && (
        <nav className={styles.episodeNavigation} aria-label="Episode navigation">
          <button
            type="button"
            className={styles.episodeButton}
            onClick={episodeNavigation.onPrevious}
            disabled={!episodeNavigation.canPrevious}
          >
            <span aria-hidden="true">‹</span> Previous episode
          </button>
          <span className={styles.episodePosition}>
            {episodeNavigation.position}
          </span>
          <button
            type="button"
            className={styles.episodeButton}
            onClick={episodeNavigation.onNext}
            disabled={!episodeNavigation.canNext}
          >
            Next episode <span aria-hidden="true">›</span>
          </button>
        </nav>
      )}

      {fullscreenError && <p className={styles.controlError} role="status">{fullscreenError}</p>}

      {hideMeta && canUseFullscreen && (
        <div className={styles.bareBar}>
          <button type="button" className={styles.controlButton} onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}>
            {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          </button>
        </div>
      )}
      <div className={styles.playerBox}>
        {frameState === 'loading' && (
          <div className={styles.frameStatus} role="status" aria-live="polite">
            <span className={styles.spinner} aria-hidden="true" />
            <span>Connecting to the streaming provider…</span>
          </div>
        )}
        {frameState === 'error' && (
          <div className={styles.frameError} role="alert">
            <strong>We couldn’t load the player page.</strong>
            <span>This does not report the video’s playback state.</span>
            <button type="button" className={styles.retryButton} onClick={() => setFrameAttempt(attempt => attempt + 1)}>
              Retry player load
            </button>
          </div>
        )}
        <iframe
          key={`${src}-${frameAttempt}`}
          className={frameState === 'error' ? styles.frameFailed : ''}
          src={src}
          allowFullScreen
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          title={`${title} streaming player`}
          onLoad={() => setFrameState('loaded')}
          onError={() => setFrameState('error')}
        />
      </div>
      {frameState === 'loaded' && (
        <p className={styles.loadedNotice} role="status" aria-live="polite">
          Player page loaded. If playback hasn’t started, use the provider’s controls.
        </p>
      )}
    </section>
  )
}
