import React, { useEffect, useRef, useState } from 'react'
import { preferredYouTubePlaybackQuality } from '../lib/trailers.js'
import { requestAudibleTrailerPlayback } from '../lib/trailerAudio.js'
import { loadYouTubeIframeApi } from '../lib/youtubeIframeApi.js'
import styles from './TrailerPlayer.module.css'

const PLAYER_TIMEOUT_MS = 10000

function requestBestAvailableQuality(player) {
  try {
    const quality = preferredYouTubePlaybackQuality(player.getAvailableQualityLevels?.() || [])
    if (quality) player.setPlaybackQuality?.(quality)
  } catch (error) {
    console.warn('AFLIX could not set the available YouTube trailer quality.', error)
  }
}

export default function TrailerPlayer({
  videoId,
  title,
  onEnded,
  onUnavailable,
  pauseForNotice = false,
  active = true,
}) {
  const containerRef = useRef(null)
  const playerRef = useRef(null)
  const endedRef = useRef(false)
  const onEndedRef = useRef(onEnded)
  const onUnavailableRef = useRef(onUnavailable)
  onEndedRef.current = onEnded
  onUnavailableRef.current = onUnavailable
  const [status, setStatus] = useState('loading')
  const [soundBlocked, setSoundBlocked] = useState(false)
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== 'hidden')

  function enableSound() {
    const player = playerRef.current
    if (!player) return
    try {
      setSoundBlocked(requestAudibleTrailerPlayback(player))
    } catch (error) {
      console.warn('AFLIX could not enable trailer audio.', error)
      setSoundBlocked(true)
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
    setSoundBlocked(false)

    function fail() {
      if (!mounted || failed) return
      failed = true
      window.clearTimeout(startupTimer)
      playerRef.current?.destroy()
      playerRef.current = null
      setStatus('unavailable')
      onUnavailableRef.current?.()
    }

    function handleAutoplayBlocked() {
      if (!mounted) return
      setSoundBlocked(true)
    }

    function handlePauseForNotice() {
      if (mounted && playerRef.current && !endedRef.current) playerRef.current.pauseVideo()
    }

    function resumeAfterNotice() {
      if (mounted && playerRef.current && !endedRef.current) playerRef.current.playVideo()
    }

    if (pauseForNotice) {
      window.addEventListener('aflix:pause-home-trailer', handlePauseForNotice)
      window.addEventListener('aflix:resume-home-trailer', resumeAfterNotice)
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
                setSoundBlocked(requestAudibleTrailerPlayback(event.target))
              } catch (error) {
                console.warn('AFLIX trailer autoplay was blocked by the browser.', error)
                setSoundBlocked(true)
              }
            },
            onStateChange(event) {
              if (!mounted || failed) return
              if (event.data === YT.PlayerState.PLAYING) {
                window.clearTimeout(startupTimer)
                setStatus('playing')
                setSoundBlocked(event.target.isMuted?.() === true)
                requestBestAvailableQuality(event.target)
              } else if (event.data === YT.PlayerState.PAUSED) {
                setStatus('paused')
              } else if (event.data === YT.PlayerState.ENDED && !endedRef.current) {
                endedRef.current = true
                onEndedRef.current?.()
              }
            },
            onAutoplayBlocked: handleAutoplayBlocked,
            onError: fail,
          },
        })
      } catch (error) {
        console.error('AFLIX could not initialize the YouTube trailer player.', error)
        fail()
      }
    }).catch(error => {
      console.error('AFLIX could not load the YouTube trailer player.', error)
      fail()
    })

    return () => {
      mounted = false
      window.clearTimeout(apiTimeout)
      window.clearTimeout(startupTimer)
      if (pauseForNotice) {
        window.removeEventListener('aflix:pause-home-trailer', handlePauseForNotice)
        window.removeEventListener('aflix:resume-home-trailer', resumeAfterNotice)
      }
      playerRef.current?.destroy()
      playerRef.current = null
    }
  }, [active, pageVisible, pauseForNotice, videoId])

  if (status === 'unavailable') return null

  return (
    <div
      className={`${styles.trailer}${status === 'playing' || soundBlocked ? ` ${styles.playing}` : ''}`}
      data-aflix-playback-active={status === 'playing' ? 'true' : undefined}
      data-aflix-home-trailer={pauseForNotice ? 'true' : undefined}
      aria-label={`${title} trailer`}
    >
      <div className={styles.player} ref={containerRef} />
      {soundBlocked && (
        <button
          type="button"
          className={styles.soundPrompt}
          onClick={enableSound}
          aria-label={`Enable sound for ${title} trailer`}
        >
          Tap to enable trailer sound
        </button>
      )}
    </div>
  )
}
