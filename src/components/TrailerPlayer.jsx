import React, { useEffect, useRef, useState } from 'react'
import { preferredYouTubePlaybackQuality } from '../lib/trailers.js'
import { requestAudibleTrailerPlayback, requestMutedTrailerPlayback } from '../lib/trailerAudio.js'
import { loadYouTubeIframeApi } from '../lib/youtubeIframeApi.js'
import styles from './TrailerPlayer.module.css'

const PLAYER_TIMEOUT_MS = 10000

function requestBestAvailableQuality(player) {
  try {
    const quality = preferredYouTubePlaybackQuality(player.getAvailableQualityLevels?.() || [])
    if (quality) player.setPlaybackQuality?.(quality)
  } catch (error) {
    console.warn('ALPHAPLAY could not set the available YouTube trailer quality.', error)
  }
}

function VolumeOnIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <path d="M4 9.5v5h3.5L12 18.6V5.4L7.5 9.5H4Z" fill="currentColor" />
      <path d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.8a7.4 7.4 0 0 1 0 10.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function VolumeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <path d="M4 9.5v5h3.5L12 18.6V5.4L7.5 9.5H4Z" fill="currentColor" />
      <path d="m16 9.5 5 5m0-5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function ReplayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true">
      <path d="M5.2 8.2A8 8 0 1 1 4 13.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M4.6 3.8v4.8h4.8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function TrailerPlayer({
  videoId,
  title,
  onEnded,
  onUnavailable,
  onPlayingChange,
  pauseForNotice = false,
  active = true,
  // Netflix billboard mode: start muted (browsers allow muted autoplay),
  // show the circular mute toggle while playing and a replay button once
  // the trailer ends. Default mode keeps the original audible behaviour
  // used by the details and TV pages.
  mutedAutoplay = false,
  muted: mutedPreference,
  onMutedChange,
  chrome = false,
  fill = false,
  className = '',
}) {
  const containerRef = useRef(null)
  const playerRef = useRef(null)
  const endedRef = useRef(false)
  const onEndedRef = useRef(onEnded)
  const onUnavailableRef = useRef(onUnavailable)
  const onPlayingChangeRef = useRef(onPlayingChange)
  onEndedRef.current = onEnded
  onUnavailableRef.current = onUnavailable
  onPlayingChangeRef.current = onPlayingChange
  const [status, setStatus] = useState('loading')
  const [muted, setMuted] = useState(mutedAutoplay)
  const [soundBlocked, setSoundBlocked] = useState(false)
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== 'hidden')

  function enableSound() {
    const player = playerRef.current
    if (!player) return
    try {
      setSoundBlocked(requestAudibleTrailerPlayback(player))
      setMuted(false)
    } catch (error) {
      console.warn('ALPHAPLAY could not enable trailer audio.', error)
      setSoundBlocked(true)
    }
  }

  function toggleMute() {
    const player = playerRef.current
    const nextMuted = !(player ? player.isMuted?.() : muted)
    onMutedChange?.(nextMuted)
    if (!player) {
      setMuted(nextMuted)
      return
    }
    try {
      if (nextMuted) {
        player.mute()
      } else {
        player.unMute()
      }
      setMuted(nextMuted)
    } catch (error) {
      console.warn('ALPHAPLAY could not change trailer audio.', error)
    }
  }

  // Honour a mute preference set on the hero before the trailer started.
  useEffect(() => {
    if (mutedPreference === undefined) return
    const player = playerRef.current
    setMuted(mutedPreference)
    if (!player) return
    try {
      if (mutedPreference) player.mute()
      else player.unMute()
    } catch {
      // Player may not be ready yet; the preference reapplies on start.
    }
  }, [mutedPreference, status])

  function replay() {
    const player = playerRef.current
    if (!player) return
    try {
      endedRef.current = false
      setStatus('loading')
      player.seekTo(0, true)
      if (muted) player.mute()
      player.playVideo()
    } catch (error) {
      console.warn('ALPHAPLAY could not replay the trailer.', error)
    }
  }

  useEffect(() => {
    const updateVisibility = () => setPageVisible(document.visibilityState !== 'hidden')
    const handlePageHide = () => setPageVisible(false)
    document.addEventListener('visibilitychange', updateVisibility)
    window.addEventListener('pagehide', handlePageHide)
    window.addEventListener('pageshow', updateVisibility)
    return () => {
      document.removeEventListener('visibilitychange', updateVisibility)
      window.removeEventListener('pagehide', handlePageHide)
      window.removeEventListener('pageshow', updateVisibility)
    }
  }, [])

  useEffect(() => {
    if (!active || !pageVisible) return undefined
    let mounted = true
    let startupTimer
    let failed = false
    endedRef.current = false
    setStatus('loading')
    setMuted(mutedAutoplay)
    setSoundBlocked(false)
    onPlayingChangeRef.current?.(false)

    function fail() {
      if (!mounted || failed) return
      failed = true
      window.clearTimeout(startupTimer)
      playerRef.current?.destroy()
      playerRef.current = null
      setStatus('unavailable')
      onPlayingChangeRef.current?.(false)
      onUnavailableRef.current?.()
    }

    function handleAutoplayBlocked() {
      if (!mounted) return
      if (!mutedAutoplay) setSoundBlocked(true)
    }

    function handlePauseForNotice() {
      if (mounted && playerRef.current && !endedRef.current) playerRef.current.pauseVideo()
    }

    function resumeAfterNotice() {
      if (mounted && playerRef.current && !endedRef.current) playerRef.current.playVideo()
    }

    if (pauseForNotice) {
      window.addEventListener('alphaplay:pause-home-trailer', handlePauseForNotice)
      window.addEventListener('alphaplay:resume-home-trailer', resumeAfterNotice)
    }

    const apiTimeout = window.setTimeout(fail, PLAYER_TIMEOUT_MS)

    loadYouTubeIframeApi().then(YT => {
      if (!mounted || failed || !containerRef.current) return
      try {
        playerRef.current = new YT.Player(containerRef.current, {
          videoId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            enablejsapi: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            origin: window.location.origin,
            playsinline: 1,
            rel: 0,
          },
          events: {
            onReady(event) {
              if (!mounted || failed) return
              window.clearTimeout(apiTimeout)
              startupTimer = window.setTimeout(fail, PLAYER_TIMEOUT_MS)
              requestBestAvailableQuality(event.target)
              try {
                if (mutedAutoplay) {
                  requestMutedTrailerPlayback(event.target)
                  setMuted(true)
                } else {
                  setSoundBlocked(requestAudibleTrailerPlayback(event.target))
                }
              } catch (error) {
                console.warn('ALPHAPLAY trailer autoplay was blocked by the browser.', error)
                if (!mutedAutoplay) setSoundBlocked(true)
              }
            },
            onStateChange(event) {
              if (!mounted || failed) return
              if (event.data === YT.PlayerState.PLAYING) {
                window.clearTimeout(startupTimer)
                setStatus('playing')
                setMuted(event.target.isMuted?.() === true)
                onPlayingChangeRef.current?.(true)
                requestBestAvailableQuality(event.target)
              } else if (event.data === YT.PlayerState.PAUSED) {
                setStatus('paused')
                onPlayingChangeRef.current?.(false)
              } else if (event.data === YT.PlayerState.ENDED && !endedRef.current) {
                endedRef.current = true
                setStatus('ended')
                onPlayingChangeRef.current?.(false)
                onEndedRef.current?.()
              }
            },
            onAutoplayBlocked: handleAutoplayBlocked,
            onError: fail,
          },
        })
      } catch (error) {
        console.error('ALPHAPLAY could not initialize the YouTube trailer player.', error)
        fail()
      }
    }).catch(error => {
      console.error('ALPHAPLAY could not load the YouTube trailer player.', error)
      fail()
    })

    return () => {
      mounted = false
      window.clearTimeout(apiTimeout)
      window.clearTimeout(startupTimer)
      if (pauseForNotice) {
        window.removeEventListener('alphaplay:pause-home-trailer', handlePauseForNotice)
        window.removeEventListener('alphaplay:resume-home-trailer', resumeAfterNotice)
      }
      playerRef.current?.destroy()
      playerRef.current = null
      onPlayingChangeRef.current?.(false)
    }
  }, [active, mutedAutoplay, pageVisible, pauseForNotice, videoId])

  if (status === 'unavailable') return null

  const playing = status === 'playing'
  const ended = status === 'ended'

  return (
    <div
      className={`${styles.trailer}${fill ? ` ${styles.fill}` : ''}${className ? ` ${className}` : ''}`}
      data-alphaplay-playback-active={playing ? 'true' : undefined}
      data-alphaplay-home-trailer={pauseForNotice ? 'true' : undefined}
      aria-label={`${title} trailer`}
    >
      <div className={`${styles.frame}${playing ? ` ${styles.framePlaying}` : ''}${ended ? ` ${styles.frameEnded}` : ''}`}>
        <div className={styles.player} ref={containerRef} />
      </div>
      {!mutedAutoplay && soundBlocked && !ended && (
        <button
          type="button"
          className={styles.soundPrompt}
          onClick={enableSound}
          aria-label={`Enable sound for ${title} trailer`}
        >
          Tap to enable trailer sound
        </button>
      )}
      {chrome && ended && (
        <button
          type="button"
          className={styles.controlButton}
          onClick={replay}
          aria-label={`Replay ${title} trailer`}
          title="Replay trailer"
        >
          <ReplayIcon />
        </button>
      )}
      {chrome && !ended && (playing || status === 'paused') && (
        <button
          type="button"
          className={styles.controlButton}
          onClick={toggleMute}
          aria-label={muted ? `Unmute ${title} trailer` : `Mute ${title} trailer`}
          aria-pressed={!muted}
          title={muted ? 'Unmute trailer' : 'Mute trailer'}
        >
          {muted ? <VolumeOffIcon /> : <VolumeOnIcon />}
        </button>
      )}
    </div>
  )
}
