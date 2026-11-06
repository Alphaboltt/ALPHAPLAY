import React, { useEffect, useRef, useState } from 'react'
import {
  preferredYouTubePlaybackQuality,
  readTrailerMuted,
  writeTrailerMuted,
} from '../lib/trailers.js'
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

export default function TrailerPlayer({ videoId, title, onEnded, onUnavailable }) {
  const containerRef = useRef(null)
  const playerRef = useRef(null)
  const endedRef = useRef(false)
  const onEndedRef = useRef(onEnded)
  const onUnavailableRef = useRef(onUnavailable)
  onEndedRef.current = onEnded
  onUnavailableRef.current = onUnavailable
  const [status, setStatus] = useState('loading')
  const [muted, setMuted] = useState(readTrailerMuted)
  const [soundBlocked, setSoundBlocked] = useState(false)

  useEffect(() => {
    let active = true
    let startupTimer
    let blockedFallbackAttempted = false
    let failed = false
    endedRef.current = false

    function fail() {
      if (!active || failed) return
      failed = true
      window.clearTimeout(startupTimer)
      playerRef.current?.destroy()
      playerRef.current = null
      setStatus('unavailable')
      onUnavailableRef.current?.()
    }

    function handleAutoplayBlocked(event) {
      if (!active || blockedFallbackAttempted) return
      blockedFallbackAttempted = true
      const player = event.target
      player.mute()
      setMuted(player.isMuted())
      setSoundBlocked(true)
      player.playVideo()
    }

    const apiTimeout = window.setTimeout(fail, PLAYER_TIMEOUT_MS)

    loadYouTubeIframeApi().then(YT => {
      if (!active || failed || !containerRef.current) return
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
              if (!active || failed) return
              window.clearTimeout(apiTimeout)
              startupTimer = window.setTimeout(fail, PLAYER_TIMEOUT_MS)
              if (readTrailerMuted()) {
                event.target.mute()
                setMuted(event.target.isMuted())
              } else {
                event.target.unMute()
                setMuted(event.target.isMuted())
              }
              requestBestAvailableQuality(event.target)
              event.target.playVideo()
            },
            onStateChange(event) {
              if (!active || failed) return
              if (event.data === YT.PlayerState.PLAYING) {
                window.clearTimeout(startupTimer)
                setStatus('playing')
                setMuted(event.target.isMuted())
                requestBestAvailableQuality(event.target)
              } else if (event.data === YT.PlayerState.ENDED && !endedRef.current) {
                endedRef.current = true
                onEndedRef.current?.()
              }
            },
            onAutoplayBlocked: handleAutoplayBlocked,
            onError: fail,
          },
        })
      } catch {
        fail()
      }
    }).catch(fail)

    return () => {
      active = false
      window.clearTimeout(apiTimeout)
      window.clearTimeout(startupTimer)
      playerRef.current?.destroy()
      playerRef.current = null
    }
  }, [videoId])

  function toggleMuted() {
    const player = playerRef.current
    if (!player) return

    if (muted) {
      player.unMute()
      player.playVideo()
      const nextMuted = player.isMuted()
      setMuted(nextMuted)
      if (nextMuted) {
        setSoundBlocked(true)
      } else {
        writeTrailerMuted(false)
        setSoundBlocked(false)
      }
      return
    }

    player.mute()
    const nextMuted = player.isMuted()
    setMuted(nextMuted)
    if (nextMuted) writeTrailerMuted(true)
  }

  if (status === 'unavailable') return null

  const visible = status === 'playing' || soundBlocked
  const soundLabel = muted
    ? soundBlocked ? 'Tap to enable trailer sound' : 'Unmute trailer'
    : 'Mute trailer'

  return (
    <div
      className={`${styles.trailer}${visible ? ` ${styles.playing}` : ''}`}
      aria-label={`${title} trailer`}
    >
      <div className={styles.player} ref={containerRef} />
      {visible && (
        <div className={styles.controls}>
          <button
            type="button"
            onClick={toggleMuted}
            aria-label={soundLabel}
            aria-pressed={!muted}
            title={soundLabel}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9v6h4l5 4V5L8 9H4Z" />
              {muted
                ? <path d="m17 9 5 6m0-6-5 6" />
                : <><path d="M16 9a5 5 0 0 1 0 6" /><path d="M18.5 6.5a9 9 0 0 1 0 11" /></>}
            </svg>
          </button>
          {soundBlocked && muted && <span>Tap to enable sound</span>}
        </div>
      )}
    </div>
  )
}
