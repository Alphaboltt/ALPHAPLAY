import React, { useEffect, useRef, useState } from 'react'
import { INTRO_SOUND_PREFERENCE_KEY } from '../lib/introAudio.js'
import {
  createStingSoundController,
  STING_BURST_DELAY,
  STING_TAIL_DURATION,
} from '../lib/stingSound.js'
import styles from './Intro.module.css'

// Netflix-style intro: a lone red A on black, then the camera dives INTO
// the letter — it stretches and bursts into a spectrum of vertical light
// stripes that rush past the viewer before the homepage cuts in. The A
// never splits into halves; the camera moves, the letter becomes light.
// An original two-hit "TA-DUM" style sting is synthesized live (see
// lib/stingSound.js) and synced so the big hit lands on the stripe burst.
const VISUAL_DURATION = 2100 // overlay starts exiting here
const EXIT_DURATION = 400
const REDUCED_SPLASH_DURATION = 1400
const REDUCED_EXIT_DURATION = 50
const BURST_AT = 1.05 // seconds into the visual timeline: stripes burst
// If no gesture has started the sound within this window, the session
// retires instead of firing a stale sting over the homepage later.
const SOUND_START_WINDOW = 8

// The light stripes the A bursts into: [width %, colour, surge delay s].
// Widths vary like a prism fan; colours sweep the spectrum and back.
const STRIPES = [
  [2.6, '#8f0d16', 0],
  [1.4, '#c40f1d', 0.05],
  [3.4, '#7C3AED', 0.02],
  [1.8, '#f43f2a', 0.08],
  [2.4, '#ff6a1f', 0.04],
  [1.3, '#ff8a00', 0.1],
  [3.0, '#ffb300', 0.03],
  [1.7, '#ffd21f', 0.07],
  [2.2, '#a8d81f', 0.05],
  [1.4, '#3fce4e', 0.09],
  [3.2, '#12b76a', 0.02],
  [1.9, '#0fbfa8', 0.06],
  [2.5, '#12a5d8', 0.04],
  [1.5, '#2470e0', 0.08],
  [3.1, '#3b3fd4', 0.03],
  [1.8, '#6a35d8', 0.07],
  [2.3, '#9333ea', 0.05],
  [1.4, '#c026d3', 0.09],
  [3.0, '#e0218a', 0.02],
  [1.7, '#f43f5e', 0.06],
  [2.6, '#7C3AED', 0.04],
  [1.5, '#ff7847', 0.08],
  [2.1, '#ffb300', 0.05],
  [1.6, '#12b76a', 0.07],
  [2.8, '#2563eb', 0.03],
  [1.9, '#9333ea', 0.06],
]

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
        fill="#7C3AED"
      />
    </svg>
  )
}

// The sound session lives at module level, not in the component: App
// unmounts Intro the moment the overlay dismisses, but the sting must
// ring out to its natural end over the homepage. Nothing here can mute
// or stop it — there is deliberately no mute path at all.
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
  document.removeEventListener('touchstart', session.gestureHandler, true)
  window.clearTimeout(session.teardownTimer)
  if (session.controller) {
    session.controller.close().catch(error => {
      console.error('Unable to close ALPHAPLAY intro audio:', error)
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
  if (elapsed >= SOUND_START_WINDOW) {
    teardownSoundSession(session)
    return
  }

  // Sync the sting's big "DUM" hit to the visual stripe burst: if the
  // sound starts before the burst, compress the TA→DUM gap so the DUM
  // still lands at BURST_AT. If it starts after the burst has passed,
  // play the full sting as-is and let it ring over the homepage.
  const dumDelay = elapsed < BURST_AT - 0.3
    ? Math.max(0.3, BURST_AT - elapsed)
    : STING_BURST_DELAY

  session.starting = true
  setSessionStatus(session, 'loading')
  try {
    const started = userInitiated
      ? await session.controller.unlockAndPlay({ dumDelay })
      : await session.controller.tryAutoplay({ dumDelay })
    if (soundSession !== session) return
    if (started) {
      session.started = true
      setSessionStatus(session, 'playing')
      // Keep the controller alive until the sting has fully rung out,
      // long after the overlay is gone, then release it.
      const remainingMs = (dumDelay + STING_TAIL_DURATION + 0.5) * 1000
      session.teardownTimer = window.setTimeout(() => {
        teardownSoundSession(session)
      }, remainingMs)
    } else {
      setSessionStatus(session, 'blocked')
    }
  } catch (error) {
    if (soundSession === session) {
      console.error('Unable to load ALPHAPLAY intro sound:', error)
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
    session.controller = createStingSoundController()
  } catch (error) {
    console.error('Unable to initialize ALPHAPLAY intro sound:', error)
    session.status = 'unavailable'
  }

  // If the browser blocks audible autoplay, the first pointer or keyboard
  // gesture anywhere starts the sound. Gestures never stop or mute it.
  session.gestureHandler = () => {
    void startSessionSound(session, true)
  }
  document.addEventListener('pointerdown', session.gestureHandler, true)
  document.addEventListener('keydown', session.gestureHandler, true)
  document.addEventListener('touchstart', session.gestureHandler, true)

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
    }, reducedMotion ? REDUCED_SPLASH_DURATION : VISUAL_DURATION)

    return () => {
      session.listeners.delete(listener)
      window.clearTimeout(autoStartTimer)
      window.clearTimeout(dismissTimer)
      window.clearTimeout(exitTimer)
      // The sound session is intentionally left running: unmounting the
      // overlay must not cut the sting's ring-out short.
    }
  }, [])

  return (
    <div
      className={`${styles.overlay} ${exiting ? styles.exiting : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="ALPHAPLAY"
      onClick={() => onCompleteRef.current()}
    >
      <div className={styles.stage}>
        <div className={styles.stripes} aria-hidden="true">
          {STRIPES.map(([width, color, delay], index) => (
            <span
              key={index}
              className={styles.bar}
              style={{
                '--bar-width': `${width}%`,
                '--bar-color': color,
                '--bar-delay': `${delay}s`,
              }}
            />
          ))}
        </div>
        <div className={styles.letter}>
          <EmblemArt />
        </div>
        <div className={styles.bloom} aria-hidden="true" />
      </div>
      {soundStatus === 'blocked' && (
        <p className={styles.soundHint}>Tap for sound</p>
      )}
      <span className={styles.srOnly}>ALPHAPLAY</span>
    </div>
  )
}
