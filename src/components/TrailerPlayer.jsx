import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { loadYouTubeIframeApi } from '../lib/youtubeIframeApi.js'
import styles from './TrailerPlayer.module.css'

const PLAYER_TIMEOUT_MS = 10000

export default function TrailerPlayer({ videoId, title, controlsTarget }) {
  const containerRef = useRef(null)
  const playerRef = useRef(null)
  const [status, setStatus] = useState('loading')
  const [muted, setMuted] = useState(true)

  useEffect(() => {
    let active = true
    let startupTimer

    function fail() {
      if (!active) return
      window.clearTimeout(startupTimer)
      playerRef.current?.destroy()
      playerRef.current = null
      setStatus('unavailable')
    }

    loadYouTubeIframeApi().then(YT => {
      if (!active || !containerRef.current) return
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
            mute: 1,
            origin: window.location.origin,
            playsinline: 1,
            rel: 0,
          },
          events: {
            onReady(event) {
              if (!active) return
              event.target.mute()
              event.target.playVideo()
              startupTimer = window.setTimeout(fail, PLAYER_TIMEOUT_MS)
            },
            onStateChange(event) {
              if (!active) return
              if (event.data === YT.PlayerState.PLAYING) {
                window.clearTimeout(startupTimer)
                setStatus('playing')
              } else if (event.data === YT.PlayerState.ENDED) {
                fail()
              }
            },
            onError: fail,
          },
        })
      } catch {
        fail()
      }
    }).catch(fail)

    return () => {
      active = false
      window.clearTimeout(startupTimer)
      playerRef.current?.destroy()
      playerRef.current = null
    }
  }, [videoId])

  function toggleMuted() {
    const player = playerRef.current
    if (!player) return
    if (muted) player.unMute()
    else player.mute()
    setMuted(!muted)
  }

  function replay() {
    const player = playerRef.current
    if (!player) return
    player.mute()
    setMuted(true)
    player.seekTo(0, true)
    player.playVideo()
  }

  if (status === 'unavailable') return null

  return (
    <>
      <div className={`${styles.trailer}${status === 'playing' ? ` ${styles.playing}` : ''}`} aria-label={`${title} trailer`}>
        <div className={styles.player} ref={containerRef} />
      </div>
      {status === 'playing' && controlsTarget && createPortal(
        <div className={styles.controls}>
          <button type="button" onClick={toggleMuted} aria-label={muted ? 'Unmute trailer' : 'Mute trailer'}>
            {muted ? 'Unmute' : 'Mute'}
          </button>
          <button type="button" onClick={replay} aria-label="Replay trailer">Replay</button>
        </div>,
        controlsTarget,
      )}
    </>
  )
}
