import React, { useEffect, useMemo, useRef, useState } from 'react'
import { api, posterUrl } from '../lib/api.js'
import { authorisedProviders, nextAvailableServer, resolvePlayback, serverOptions } from '../lib/playbackProviders.js'
import { findWatchProgress, resumeSeconds, saveWatchProgress } from '../lib/watchProgress.js'
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx'
import { useCustomerLibrary } from '../context/CustomerLibraryContext.jsx'
import styles from './WatchPage.module.css'

// 1Flow play page: black full-viewport player, back arrow, floating
// MOVIE/TV tab opening a drawer (collection parts + server). Vidy
// postMessage progress is saved locally and sent back as ?progress=
// on return, so playback resumes where it stopped.
export default function WatchPage({ route, onBack, onNavigate }) {
  const { isAuthenticated } = useCustomerAuth()
  const { recordRecent } = useCustomerLibrary()
  const [vidyEnabled, setVidyEnabled] = useState(false)
  const [details, setDetails] = useState(null)
  const [collection, setCollection] = useState(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [serverMenuOpen, setServerMenuOpen] = useState(false)
  const [selectedServer, setSelectedServer] = useState('vidy')
  const [fallbackNotice, setFallbackNotice] = useState('')
  const [activeSeason, setActiveSeason] = useState(route?.season || 1)
  const [episodes, setEpisodes] = useState([])
  const [episodeQuery, setEpisodeQuery] = useState('')
  const [autoNext, setAutoNext] = useState(() => localStorage.getItem('alphaplay-auto-next') !== 'off')
  const [spoiler, setSpoiler] = useState(true)
  const [revealed, setRevealed] = useState(() => new Set())
  const [error, setError] = useState(
    !route || route.type === 'invalid' ? 'This watch link is invalid.' : '',
  )
  const metaRef = useRef(null)
  const lastSaveRef = useRef(0)
  const autoNextRef = useRef(true)
  const selectedServerRef = useRef('vidy')
  const nextEpisodeRef = useRef(null)
  const navigateEpisode = (season, episode) => {
    const path = `/watch/tv/${route.tmdbId}/${season}/${episode}`
    if (onNavigate) onNavigate(path); else window.location.assign(path)
  }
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
      const eventName = String(payload.event || payload.type || payload.status || '').toLowerCase()
      if (/(error|failed|no[-_ ]?source|unavailable|not[-_ ]?found)/.test(eventName)) {
        const next = nextAvailableServer(selectedServerRef.current)
        if (next) { setSelectedServer(next.id); setFallbackNotice(`Switched to ${next.label}`) }
        else setFallbackNotice('BOLTPLAY 1 could not load this title. BOLTPLAY 2 is not available yet.')
        return
      }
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
      if (payload.event === 'ended' && autoNextRef.current && metaRef.current?.mediaType === 'TV') {
        const next = nextEpisodeRef.current
        if (next) navigateEpisode(next.season, next.episode)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => { setActiveSeason(route?.season || 1); setRevealed(new Set()) }, [route?.tmdbId, route?.season, route?.episode])
  useEffect(() => { localStorage.setItem('alphaplay-auto-next', autoNext ? 'on' : 'off') }, [autoNext])
  useEffect(() => {
    if (!isTvRoute(route)) return undefined
    const controller = new AbortController()
    api.seasonDetails(route.tmdbId, activeSeason, { signal: controller.signal })
      .then(data => setEpisodes(data.episodes || []))
      .catch(err => { if (err?.name !== 'AbortError') setEpisodes([]) })
    return () => controller.abort()
  }, [route?.type, route?.tmdbId, activeSeason])

  useEffect(() => {
    if (!drawerOpen) return undefined
    const onKey = event => { if (event.key === 'Escape') setDrawerOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  const isTv = route?.type === 'tv'
  const activePlaybackProviders = authorisedProviders.filter(provider => provider.enabled !== false)
  const playback = !error && route && route.type !== 'invalid'
    ? resolvePlayback(
      isTv
        ? { type: 'tv', tmdbId: route.tmdbId, season: route.season, episode: route.episode, progressSeconds: resumeAt, providerId: selectedServer }
        : { type: 'movie', tmdbId: route.tmdbId, progressSeconds: resumeAt, providerId: selectedServer },
      activePlaybackProviders,
    )
    : null
  const parts = [...(collection?.parts || [])]
    .sort((a, b) => String(a.release_date || '').localeCompare(String(b.release_date || '')))
  const title = isTv ? details?.name : details?.title
  autoNextRef.current = autoNext
  selectedServerRef.current = selectedServer
  const seasons = (details?.seasons || []).filter(season => season.season_number > 0)
  const currentSeasonEpisodes = activeSeason === route?.season ? episodes : []
  const nextInSeason = episodes.find(ep => ep.episode_number === route?.episode + 1)
  nextEpisodeRef.current = isTv ? (nextInSeason
    ? { season: route.season, episode: nextInSeason.episode_number }
    : (seasons.some(season => season.season_number === route.season + 1)
      ? { season: route.season + 1, episode: 1 } : null)) : null
  const visibleEpisodes = episodes.filter(ep => !episodeQuery.trim()
    || `${ep.episode_number} ${ep.name || ''}`.toLowerCase().includes(episodeQuery.trim().toLowerCase()))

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
        className={`${styles.sideTab} ${drawerOpen ? styles.sideTabHidden : ''}`}
        type="button"
        onClick={() => setDrawerOpen(open => !open)}
        aria-expanded={drawerOpen}
        aria-label={drawerOpen ? 'Close panel' : `Open ${isTv ? 'episodes' : 'movie'} panel`}
      >
        <span className={styles.sideTabChevron} aria-hidden="true">{drawerOpen ? '›' : '‹'}</span>
        <span>{isTv ? `S${route.season} · E${route.episode} EPISODES` : 'MOVIE'}</span>
      </button>
      {drawerOpen && (
        <>
          <button className={styles.drawerBackdrop} type="button" aria-label="Close panel" onClick={() => setDrawerOpen(false)} />
          <aside className={styles.drawer} aria-label={`${isTv ? 'TV' : 'Movie'} panel`}>
            {isTv ? (
              <>
                <div className={styles.drawerTop}>
                  <select className={styles.seasonSelect} value={activeSeason} onChange={e => setActiveSeason(Number(e.target.value))} aria-label="Select season">
                    {(seasons.length ? seasons : [{ season_number: route.season }]).map(season => (
                      <option key={season.season_number} value={season.season_number}>Season {season.season_number}</option>
                    ))}
                  </select>
                  <input className={styles.search} value={episodeQuery} onChange={e => setEpisodeQuery(e.target.value)} placeholder="Search" aria-label="Search episodes" />
                  <label className={styles.autoNext}>Auto-next
                    <button type="button" role="switch" aria-checked={autoNext} className={autoNext ? styles.switchOn : styles.switch} onClick={() => setAutoNext(v => !v)}><span /></button>
                  </label>
                  <button className={styles.closeButton} type="button" onClick={() => setDrawerOpen(false)} aria-label="Close panel">×</button>
                </div>
                <div className={styles.drawerSecond}>
                  <ServerMenu open={serverMenuOpen} setOpen={setServerMenuOpen} selected={selectedServer} onSelect={id => { setSelectedServer(id); setFallbackNotice('') }} />{fallbackNotice && <p className={styles.fallbackNotice} role="status">{fallbackNotice}</p>}
                  <button type="button" className={spoiler ? styles.spoilerOn : styles.spoiler} aria-pressed={spoiler} onClick={() => setSpoiler(v => !v)}>◉ SPOILER</button>
                </div>
                <div className={styles.seasonHeading}><strong>Season {activeSeason}</strong><span><i /> {episodes.length} EPISODES</span></div>
                <div className={styles.episodeList}>
                  {visibleEpisodes.map(ep => {
                    const current = activeSeason === route.season && ep.episode_number === route.episode
                    const hidden = spoiler && !current && !revealed.has(`${activeSeason}:${ep.episode_number}`)
                    return (
                      <article key={ep.id || ep.episode_number} className={current ? styles.episodeCurrent : styles.episode}>
                        <button type="button" className={styles.episodeCard} onClick={() => {
                          if (hidden) setRevealed(prev => new Set(prev).add(`${activeSeason}:${ep.episode_number}`))
                        }} aria-label={hidden ? `Reveal episode ${ep.episode_number}` : `Episode ${ep.episode_number} ${ep.name || ''}`}>
                          {ep.still_path
                            ? <img className={hidden ? styles.blurred : ''} src={`https://image.tmdb.org/t/p/w500${ep.still_path}`} alt="" loading="lazy" />
                            : <span className={styles.episodeFallback} />}
                          <span className={styles.episodeShade} />
                          {current && <span className={styles.watching}>WATCHING</span>}
                          {hidden && <span className={styles.reveal}>Click to reveal</span>}
                          <span className={styles.episodeMeta}>
                            <strong>{hidden ? `Episode ${ep.episode_number}` : `${ep.episode_number}. ${ep.name || `Episode ${ep.episode_number}`}`}</strong>
                            {ep.runtime > 0 && <small>{ep.runtime}m</small>}
                            {!hidden && ep.overview && <span>{ep.overview}</span>}
                          </span>
                        </button>
                        {!hidden && !current && (
                          <button type="button" className={styles.episodePlay} aria-label={`Play episode ${ep.episode_number}`}
                            onClick={() => { setDrawerOpen(false); navigateEpisode(activeSeason, ep.episode_number) }}>▶</button>
                        )}
                      </article>
                    )
                  })}
                  {visibleEpisodes.length === 0 && <p className={styles.empty}>No episodes found.</p>}
                </div>
              </>
            ) : (
              <>
                <div className={styles.movieDrawerBar}>
                  <ServerMenu open={serverMenuOpen} setOpen={setServerMenuOpen} selected={selectedServer} onSelect={id => { setSelectedServer(id); setFallbackNotice('') }} />
                  <button className={styles.closeButton} type="button" onClick={() => setDrawerOpen(false)} aria-label="Close panel">×</button>
                </div>
                {fallbackNotice && <p className={styles.fallbackNotice} role="status">{fallbackNotice}</p>}
                <div className={styles.movieBackdrop}>
                  {details?.backdrop_path && <img src={`https://image.tmdb.org/t/p/w780${details.backdrop_path}`} alt="" />}
                  <span className={styles.episodeShade} />
                  <strong>{title || 'Movie'}</strong>
                  {resumeAt > 0 && <small>Resumed at {Math.floor(resumeAt / 60)}m</small>}
                </div>
              </>
            )}
            {parts.length > 0 && (
              <section>
                <h2 className={styles.collectionHeading}>{(collection.name || 'Collection').toUpperCase()}</h2>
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
                        <small>{(part.release_date || '').slice(0, 4)}</small>{part.id === route.tmdbId && <em>WATCHING</em>}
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


function isTvRoute(route) { return route?.type === 'tv' }

function ServerMenu({ open, setOpen, selected, onSelect }) {
  const current = serverOptions.find(option => option.id === selected) || serverOptions[0]
  return (
    <div className={styles.serverWrap}>
      <span className={styles.serverLabel}>SERVER</span>
      <button type="button" className={styles.serverButton} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        {current.label} <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className={styles.serverMenu} role="listbox" aria-label="Server">
          {serverOptions.map(option => (
            <button key={option.id} type="button" role="option" aria-selected={option.id === selected}
              disabled={!option.available} title={option.available ? option.label : `${option.label}: ${option.note}`}
              className={option.id === selected ? styles.serverOptionActive : styles.serverOption}
              onClick={() => { onSelect(option.id); setOpen(false) }}>
              <span>{option.label}</span>{!option.available && <small>{option.note}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
