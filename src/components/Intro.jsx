import React, { useEffect, useRef, useState } from 'react'
import {
  createIntroAudioController,
  INTRO_SOUND_PREFERENCE_KEY,
} from '../lib/introAudio.js'
import styles from './Intro.module.css'

// 1Flex-style splash: a lone red A on black, held briefly, then a fast
// fade straight to the homepage. No wordmark sequence, no skip button.
const SPLASH_DURATION = 2600
const EXIT_DURATION = 250
const REDUCED_SPLASH_DURATION = 1400
const REDUCED_EXIT_DURATION = 50
// The intro WAV (public/audio/aflix-intro.wav) is ~7.6s long. The splash
// leaves after ~2.6s, but the sound always plays to its natural end.
const AUDIO_DURATION = 7.6

function EmblemArt() {
  return (
    <svg
      className={styles.emblem}
      viewBox="0 0 280 310"
      focusable="false"
      aria-hidden="true"
    >
      <path
        d="M140 18 264 291h-54l-70-158-70 158H16L140 18Zm-22 174h44l-22-50-22 50Z"
        fillRule="evenodd"
        fill="#e50914"
      />
    </svg>
  )
}

// The sound session lives at module level, not in the component: App
// unmounts Intro the moment the splash dismisses, but the intro sound
// must keep playing over the homepage until it ends naturally. Nothing
// here can mute or stop it — there is deliberately no mute path at all.
let soundSession = null

function setSessionStatus(session, status) {
  if (session.status === status) return
  session.status = status
  session.listeners.forEach(listener => listener(status))
}

function teardownSoundSession(session) {
  if (soundSession === session) soundSession = null
  document.removeEventListener('pointerdown', session.gestureHandler, true)
  document.removeEventListener('keydown', session.gestureHandler, true)
  window.clearTimeout(session.teardownTimer)
  if (session.controller) {
    session.controller.close().catch(error => {
      console.error('Unable to close AFLIX intro audio:', error)
    })
  }
}

async function startSessionSound(session, userInitiated) {
  if (
    session.started
    || (session.starting && !userInitiated)
    || !session.controller
  ) return

  const elapsed = (performance.now() - session.startedAt) / 1000
  if (elapsed >= AUDIO_DURATION) {
    teardownSoundSession(session)
    return
  }

  session.starting = true
  setSessionStatus(session, 'loading')
  try {
    const getAudioOffset = () => Math.min(
      (performance.now() - session.startedAt) / 1000,
      AUDIO_DURATION,
    )
    const started = userInitiated
      ? await session.controller.unlockAndPlay(getAudioOffset)
      : await session.controller.tryAutoplay(getAudioOffset)
    if (soundSession !== session) return
    if (started) {
      session.started = true
      setSessionStatus(session, 'playing')
      // Keep the controller alive until the sound has fully played out,
      // long after the splash overlay is gone, then release it.
      const remainingMs = Math.max(
        0,
        (AUDIO_DURATION - getAudioOffset() + 0.5) * 1000,
      )
      session.teardownTimer = window.setTimeout(() => {
        teardownSoundSession(session)
      }, remainingMs)
    } else {
      setSessionStatus(session, 'blocked')
    }
  } catch (error) {
    if (soundSession === session) {
      console.error('Unable to load AFLIX intro sound:', error)
      setSessionStatus(session, 'unavailable')
    }
  } finally {
    session.starting = false
  }
}

function getSoundSession() {
  if (soundSession) return soundSession

  const session = {
    controller: null,
    startedAt: performance.now(),
    status: 'loading',
    started: false,
    starting: false,
    listeners: new Set(),
    teardownTimer: null,
    gestureHandler: null,
  }
  soundSession = session

  try {
    session.controller = createIntroAudioController()
  } catch (error) {
    console.error('Unable to initialize AFLIX intro sound:', error)
    session.status = 'unavailable'
  }

  // If the browser blocks audible autoplay, the first pointer or keyboard
  // gesture anywhere starts the sound. Gestures never stop or mute it.
  session.gestureHandler = () => {
    void startSessionSound(session, true)
  }
  document.addEventListener('pointerdown', session.gestureHandler, true)
  document.addEventListener('keydown', session.gestureHandler, true)

  return session
}

export default function Intro({ onComplete }) {
  const [exiting, setExiting] = useState(false)
  const [soundStatus, setSoundStatus] = useState('loading')
  const exitStartedRef = useRef(false)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    // The intro sound is always on: wipe any mute preference an older
    // version saved, and never read it again.
    try {
      window.localStorage.removeItem(INTRO_SOUND_PREFERENCE_KEY)
    } catch (error) {
      // Storage unavailable — there is nothing to wipe.
    }

    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches

    const session = getSoundSession()
    const listener = status => setSoundStatus(status)
    session.listeners.add(listener)
    setSoundStatus(
      reducedMotion && session.status === 'loading' && !session.started
        ? 'blocked'
        : session.status,
    )

    let autoStartTimer = null
    if (!reducedMotion && !session.started) {
      autoStartTimer = window.setTimeout(() => {
        void startSessionSound(session, false)
      }, 80)
    }

    let exitTimer = null
    const dismissTimer = window.setTimeout(() => {
      if (exitStartedRef.current) return
      exitStartedRef.current = true
      setExiting(true)
      exitTimer = window.setTimeout(
        () => onCompleteRef.current(),
        reducedMotion ? REDUCED_EXIT_DURATION : EXIT_DURATION,
      )
    }, reducedMotion ? REDUCED_SPLASH_DURATION : SPLASH_DURATION)

    return () => {
      session.listeners.delete(listener)
      window.clearTimeout(autoStartTimer)
      window.clearTimeout(dismissTimer)
      window.clearTimeout(exitTimer)
      // The sound session is intentionally left running: unmounting the
      // splash must not cut the intro sound short.
    }
  }, [])

  return (
    <div
      className={`${styles.overlay} ${exiting ? styles.exiting : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="AFLIX"
    >
      <EmblemArt />
      {soundStatus === 'blocked' && (
        <p className={styles.soundHint}>Tap for sound</p>
      )}
      <span className={styles.srOnly}>AFLIX</span>
    </div>
  )
}
