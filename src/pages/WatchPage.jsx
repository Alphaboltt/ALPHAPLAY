import React, { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { authorisedProviders, resolvePlayback } from '../lib/playbackProviders.js'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import styles from './WatchPage.module.css'

// 1Flow play page: black full-viewport player only. Back arrow top-left,
// MOVIE/TV tab on the right edge. Nothing else: no title/meta/genres/
// synopsis/cast/trailers/more/footer, no scroll, no connecting splash.
export default function WatchPage({ route, onBack }) {
  const { isAuthenticated } = useCustomerAuth()
  const { recordRecent } = useCustomerLibrary()
  const [vidyEnabled, setVidyEnabled] = useState(false)
  const [error, setError] = useState(
    !route || route.type === 'invalid' ? 'This watch link is invalid.' : '',
  )

  // Provider gates exactly as set: enabled flag in playbackProviders.js
  // plus the VIDY_ENABLED server gate via /api/config. Do not change.
  useEffect(() => {
    let active = true
    const controller = new AbortController()
    api.runtimeConfig({ signal: controller.signal })
      .then(config => { if (active) setVidyEnabled(config?.vidyEnabled === true) })
      .catch(err => { if (active && err?.name !== 'AbortError') setVidyEnabled(false) })
    return () => { active = false; controller.abort() }
  }, [])

  // No scroll on the play page.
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

  // Details load in the background only for the tab title and history;
  // the player never waits on them.
  useEffect(() => {
    if (!route || route.type === 'invalid') return undefined
    let active = true
    const controller = new AbortController()
    const prevTitle = document.title
    const opts = { signal: controller.signal }
    const load = route.type === 'movie'
      ? api.moviePresentationDetails(route.tmdbId, opts)
      : api.tvPresentationDetails(route.tmdbId, opts)
    load.then(details => {
      if (!active) return
      const showTitle = route.type === 'movie' ? details?.title : details?.name
      if (details?.id !== route.tmdbId || typeof showTitle !== 'string') {
        setError('This title could not be found.')
        return
      }
      document.title = route.type === 'tv'
        ? `${showTitle} S${route.season} E${route.episode} | ALPHAPLAY`
        : `${showTitle} | ALPHAPLAY`
      if (isAuthenticated) {
        recordRecent({
          mediaType: route.type === 'tv' ? 'TV' : 'MOVIE',
          tmdbId: route.tmdbId,
          title: showTitle,
          posterPath: details.poster_path || null,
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

  const isTv = route?.type === 'tv'
  const activePlaybackProviders = vidyEnabled
    ? authorisedProviders.map(provider => ({ ...provider, enabled: true }))
    : []
  const playbackSrc = !error && route && route.type !== 'invalid'
    ? resolvePlayback(
      isTv
        ? { type: 'tv', tmdbId: route.tmdbId, season: route.season, episode: route.episode }
        : { type: 'movie', tmdbId: route.tmdbId },
      activePlaybackProviders,
    )?.url || null
    : null

  return (
    <div className={styles.page}>
      {playbackSrc && (
        <iframe
          className={styles.player}
          src={playbackSrc}
          allowFullScreen
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          title="ALPHAPLAY player"
        />
      )}
      {error && <p className={styles.message} role="alert">{error}</p>}
      <button className={styles.backButton} type="button" onClick={onBack} aria-label="Back">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5" /><path d="m12 19-7-7 7-7" />
        </svg>
      </button>
      <span className={styles.sideTab} aria-hidden="true">
        <span className={styles.sideTabChevron}>‹</span>{isTv ? 'TV' : 'MOVIE'}
      </span>
    </div>
  )
}
