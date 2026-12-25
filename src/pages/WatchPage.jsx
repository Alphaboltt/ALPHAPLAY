import React, { useEffect, useMemo, useRef, useState } from 'react'
import { api, posterUrl } from '../lib/api.js'
import { authorisedProviders, resolvePlayback } from '../lib/playbackProviders.js'
import { findWatchProgress, resumeSeconds, saveWatchProgress } from '../lib/watchProgress.js'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import styles from './WatchPage.module.css'

// 1Flow play page: black full-viewport player, back arrow, floating
// MOVIE/TV tab opening a drawer (collection parts + server). Vidy
// postMessage progress is saved locally and sent back as ?progress=
// on return, so playback resumes where it stopped.
export default function WatchPage({ route, onBack }) {
  const { isAuthenticated } = useCustomerAuth()
  const { recordRecent } = useCustomerLibrary()
  const [vidyEnabled, setVidyEnabled] = useState(false)
  const [details, setDetails] = useState(null)
  const [collection, setCollection] = useState(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [error, setError] = useState(
    !route || route.type === 'invalid' ? 'This watch link is invalid.' : '',
  )
  const metaRef = useRef(null)
  const lastSaveRef = useRef(0)
  const resumeAt = useMemo(
    () => (route && route.type !== 'invalid' ? resumeSeconds(findWatchProgress(route)) : 0),
    [route?.type, route?.tmdbId, route?.season, route?.episode],
  )

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    api.runtimeConfig({ signal: controller.signal })
      .then(config => { if (active) setVidyEnabled(config?.vidyEnabled === true) })
      .catch(err => { if (active && err?.name !== 'AbortError') setVidyEnabled(false) })
    return () => { active = false; controller.abort() }
  }, [])

  useEffect(() => {
    const prevBody = document.body.style.overflow
    const prevHtml = document.documentElement.style.overflow
    document.body.style.overflow = 'hidden'
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevBody
      document.documentElement.style.overflow = prevHtml
    }
  }, [])

  useEffect(() => {
    if (!route || route.type === 'invalid') return undefined
    let active = true
    const controller = new AbortController()
    const prevTitle = document.title
    const opts = { signal: controller.signal }
    const load = route.type === 'movie'
      ? api.moviePresentationDetails(route.tmdbId, opts)
      : api.tvPresentationDetails(route.tmdbId, opts)
    load.then(loaded => {
      if (!active) return
      const showTitle = route.type === 'movie' ? loaded?.title : loaded?.name
      if (loaded?.id !== route.tmdbId || typeof showTitle !== 'string') {
        setError('This title could not be found.')
        return
      }
      setDetails(loaded)
      metaRef.current = {
        mediaType: route.type === 'tv' ? 'TV' : 'MOVIE',
        tmdbId: route.tmdbId,
        title: showTitle,
        posterPath: loaded.poster_path || null,
        backdropPath: loaded.backdrop_path || null,
        ...(route.type === 'tv'
          ? { seasonNumber: route.season, episodeNumber: route.episode }
          : {}),
      }
      document.title = route.type === 'tv'
        ? `${showTitle} S${route.season} E${route.episode} | ALPHAPLAY`
        : `${showTitle} | ALPHAPLAY`
      if (route.type === 'movie' && loaded.belongs_to_collection?.id) {
        api.movieCollection(loaded.belongs_to_collection.id, opts)
          .then(data => { if (active) setCollection(data) })
          .catch(() => {})
      }
      if (isAuthenticated) {
        recordRecent({
          mediaType: route.type === 'tv' ? 'TV' : 'MOVIE',
          tmdbId: route.tmdbId,
          title: showTitle,
          posterPath: loaded.poster_path || null,
          ...(route.type === 'tv'
            ? { seasonNumber: route.season, episodeNumber: route.episode }
            : {}),
        }).catch(() => {})
      }
    }).catch(err => {
      if (active && err?.name !== 'AbortError') setError('This title could not be loaded.')
    })
    return () => { active = false; controller.abort(); document.title = prevTitle }
  }, [route?.type, route?.tmdbId, route?.season, route?.episode, isAuthenticated, recordRecent])

  // Vidy PLAYER_EVENT postMessages: persist position/duration.
  useEffect(() => {
    function onMessage(event) {
      if (!/^https:\/\/(www\.)?vidy\.st$/.test(event.origin)) return
      let payload = event.data
      if (typeof payload === 'string') {
        try { payload = JSON.parse(payload) } catch { return }
      }
      if (!payload || !metaRef.current) return
      const currentTime = Number(payload.currentTime)
      const duration = Number(payload.duration)
      if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) return
      const now = Date.now()
      const urgent = payload.event === 'pause' || payload.event === 'ended'
      if (!urgent && now - lastSaveRef.current < 5000) return
      lastSaveRef.current = now
      saveWatchProgress({
        ...metaRef.current,
        positionSeconds: payload.event === 'ended' ? duration : currentTime,
        durationSeconds: duration,
        completed: payload.event === 'ended',
      })
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    if (!drawerOpen) return undefined
    const onKey = event => { if (event.key === 'Escape') setDrawerOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  const isTv = route?.type === 'tv'
  const activePlaybackProviders = vidyEnabled
    ? authorisedProviders.map(provider => ({ ...provider, enabled: true }))
    : []
  const playback = !error && route && route.type !== 'invalid'
    ? resolvePlayback(
      isTv
        ? { type: 'tv', tmdbId: route.tmdbId, season: route.season, episode: route.episode, progressSeconds: resumeAt }
        : { type: 'movie', tmdbId: route.tmdbId, progressSeconds: resumeAt },
      activePlaybackProviders,
    )
    : null
  const parts = [...(collection?.parts || [])]
    .sort((a, b) => String(a.release_date || '').localeCompare(String(b.release_date || '')))
  const title = isTv ? details?.name : details?.title

  return (
    <div className={styles.page}>
      {playback?.url && (
        <iframe
          className={styles.player}
          src={playback.url}
          allowFullScreen
          allow="encrypted-media; autoplay *; fullscreen *"
          title="ALPHAPLAY player"
        />
      )}
      {error && <p className={styles.message} role="alert">{error}</p>}
      <button className={styles.backButton} type="button" onClick={onBack} aria-label="Back">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5" /><path d="m12 19-7-7 7-7" />
        </svg>
      </button>
      <button
        className={`${styles.sideTab} ${drawerOpen ? styles.sideTabOpen : ''}`}
        type="button"
        onClick={() => setDrawerOpen(open => !open)}
        aria-expanded={drawerOpen}
        aria-label={drawerOpen ? 'Close panel' : `Open ${isTv ? 'TV' : 'movie'} panel`}
      >
        <span className={styles.sideTabChevron} aria-hidden="true">{drawerOpen ? '›' : '‹'}</span>
        <span>{isTv ? 'TV' : 'MOVIE'}</span>
      </button>
      {drawerOpen && (
        <>
          <button className={styles.drawerBackdrop} type="button" aria-label="Close panel" onClick={() => setDrawerOpen(false)} />
          <aside className={styles.drawer} aria-label={`${isTv ? 'TV' : 'Movie'} panel`}>
            <div className={styles.drawerHead}>
              <div>
                <strong>{title || (isTv ? 'TV' : 'Movie')}</strong>
                {isTv && <span>Season {route.season} · Episode {route.episode}</span>}
                {resumeAt > 0 && <span>Resumed at {Math.floor(resumeAt / 60)}m</span>}
              </div>
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close panel">×</button>
            </div>
            <section>
              <h2>Server</h2>
              <button className={styles.serverActive} type="button" aria-current="true">
                <span className={styles.serverDot} /> {playback?.label || 'Vidy'}
              </button>
            </section>
            {parts.length > 0 && (
              <section>
                <h2>{collection.name || 'Collection'}</h2>
                <div className={styles.parts}>
                  {parts.map(part => (
                    <button
                      key={part.id}
                      type="button"
                      className={part.id === route.tmdbId ? styles.partActive : styles.part}
                      aria-current={part.id === route.tmdbId || undefined}
                      onClick={() => {
                        if (part.id !== route.tmdbId) window.location.assign(`/watch/movie/${part.id}`)
                      }}
                    >
                      {part.poster_path
                        ? <img src={posterUrl(part.poster_path)} alt="" loading="lazy" />
                        : <span className={styles.partFallback} aria-hidden="true">{(part.title || '?').slice(0, 1)}</span>}
                      <span>
                        <strong>{part.title}</strong>
                        <small>{(part.release_date || '').slice(0, 4)}{part.id === route.tmdbId ? ' · Playing' : ''}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </aside>
        </>
      )}
    </div>
  )
}
