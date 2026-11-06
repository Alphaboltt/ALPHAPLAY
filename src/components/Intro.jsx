import React, { useEffect, useRef, useState } from 'react'
import {
  createIntroAudioController,
  readIntroSoundMuted,
  writeIntroSoundMuted,
} from '../lib/introAudio.js'
import styles from './Intro.module.css'

const INTRO_DURATION = 8200
const EXIT_DURATION = 850
const AUDIO_DURATION = 8.2

export default function Intro({ onComplete }) {
  const [exiting, setExiting] = useState(false)
  const [muted, setMuted] = useState(() => readIntroSoundMuted())
  const [soundStatus, setSoundStatus] = useState('loading')
  const [soundAvailable, setSoundAvailable] = useState(true)
  const exitStartedRef = useRef(false)
  const mountedRef = useRef(false)
  const mutedRef = useRef(muted)
  const soundEnabledRef = useRef(false)
  const soundStartingRef = useRef(false)
  const introTimerRef = useRef(null)
  const exitTimerRef = useRef(null)
  const autoStartTimerRef = useRef(null)
  const audioControllerRef = useRef(null)
  const introStartedAtRef = useRef(0)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  function setMutedPreference(nextMuted) {
    mutedRef.current = nextMuted
    setMuted(nextMuted)
    writeIntroSoundMuted(nextMuted)
  }

  async function startSound(userInitiated) {
    if (
      exitStartedRef.current
      || mutedRef.current
      || soundEnabledRef.current
      || (soundStartingRef.current && !userInitiated)
    ) return

    const controller = audioControllerRef.current
    if (!controller) {
      setSoundAvailable(false)
      setSoundStatus('unavailable')
      return
    }

    soundStartingRef.current = true
    setSoundStatus('loading')
    try {
      const getAudioOffset = () => Math.min(
        (performance.now() - introStartedAtRef.current) / 1000,
        AUDIO_DURATION,
      )
      const started = userInitiated
        ? await controller.unlockAndPlay(getAudioOffset)
        : await controller.tryAutoplay(getAudioOffset)
      if (!mountedRef.current) return
      if (started) {
        soundEnabledRef.current = true
        setSoundStatus('playing')
      } else {
        setSoundStatus('blocked')
      }
    } catch (error) {
      if (mountedRef.current) {
        console.error('Unable to load AFLIX intro sound:', error)
        setSoundAvailable(false)
        setSoundStatus('unavailable')
      }
    } finally {
      soundStartingRef.current = false
    }
  }

  function finishIntro() {
    if (exitStartedRef.current) return
    exitStartedRef.current = true
    window.clearTimeout(introTimerRef.current)
    window.clearTimeout(autoStartTimerRef.current)
    audioControllerRef.current?.stop(0.18)
    soundEnabledRef.current = false
    setExiting(true)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    exitTimerRef.current = window.setTimeout(
      () => onCompleteRef.current(),
      reducedMotion ? 50 : EXIT_DURATION,
    )
  }

  function toggleSound() {
    if (!soundAvailable || exitStartedRef.current) return
    if (soundEnabledRef.current) {
      audioControllerRef.current?.stop(0.12)
      soundEnabledRef.current = false
      setMutedPreference(true)
      setSoundStatus('muted')
      return
    }

    setMutedPreference(false)
    void startSound(true)
  }

  useEffect(() => {
    mountedRef.current = true
    introStartedAtRef.current = performance.now()
    let controller
    try {
      controller = createIntroAudioController()
      audioControllerRef.current = controller
    } catch (error) {
      console.error('Unable to initialize AFLIX intro sound:', error)
      setSoundAvailable(false)
      setSoundStatus('unavailable')
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (mutedRef.current) setSoundStatus('muted')
    else if (reducedMotion) setSoundStatus('blocked')
    else {
      autoStartTimerRef.current = window.setTimeout(() => {
        void startSound(false)
      }, 80)
    }

    function enableSoundFromGesture(event) {
      if (
        mutedRef.current
        || soundEnabledRef.current
        || exitStartedRef.current
      ) return
      const target = event.target
      if (target instanceof Element && target.closest('[data-intro-action]')) return
      void startSound(true)
    }

    document.addEventListener('pointerdown', enableSoundFromGesture, true)
    document.addEventListener('keydown', enableSoundFromGesture, true)

    introTimerRef.current = window.setTimeout(() => {
      finishIntro()
    }, reducedMotion ? 1400 : INTRO_DURATION)

    return () => {
      mountedRef.current = false
      document.removeEventListener('pointerdown', enableSoundFromGesture, true)
      document.removeEventListener('keydown', enableSoundFromGesture, true)
      window.clearTimeout(autoStartTimerRef.current)
      window.clearTimeout(introTimerRef.current)
      window.clearTimeout(exitTimerRef.current)
      audioControllerRef.current = null
      if (controller) {
        controller.close().catch(error => {
          console.error('Unable to close AFLIX intro audio:', error)
        })
      }
    }
  }, [])

  const soundLabel = !soundAvailable
    ? 'Sound unavailable'
    : soundStatus === 'playing'
      ? 'Mute sound'
      : soundStatus === 'loading'
        ? 'Preparing sound…'
        : muted
          ? 'Unmute sound'
          : 'Tap to enable sound'

  return (
    <div
      className={`${styles.overlay} ${exiting ? styles.exiting : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="AFLIX cinematic introduction"
    >
      <div className={styles.atmosphere} />
      <div className={`${styles.lightStreak} ${styles.streakOne}`} />
      <div className={`${styles.lightStreak} ${styles.streakTwo}`} />
      <div className={`${styles.lightStreak} ${styles.streakThree}`} />
      <div className={styles.particles} aria-hidden="true">
        <i className={styles.particleOne} />
        <i className={styles.particleTwo} />
        <i className={styles.particleThree} />
        <i className={styles.particleFour} />
        <i className={styles.particleFive} />
        <i className={styles.particleSix} />
      </div>

      <div className={styles.controls}>
        <button
          className={`${styles.soundButton} ${soundStatus === 'playing' ? styles.soundEnabled : ''}`}
          onClick={toggleSound}
          disabled={!soundAvailable}
          aria-pressed={soundStatus === 'playing'}
          aria-label={soundStatus === 'playing' ? 'Mute intro sound' : soundLabel}
          data-intro-action="sound"
        >
          <span className={styles.soundIndicator} aria-hidden="true" />
          {soundLabel}
        </button>
        <button
          className={styles.skipButton}
          onClick={finishIntro}
          data-intro-action="skip"
        >
          Skip intro <span aria-hidden="true">›</span>
        </button>
      </div>

      <div className={styles.brandReveal}>
        <div className={styles.emblemWrap} aria-hidden="true">
          <svg className={styles.emblem} viewBox="0 0 280 310" focusable="false">
            <defs>
              <linearGradient id="aflix-metal-face" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset="0.22" stopColor="#aaaeb5" />
                <stop offset="0.38" stopColor="#f8f8f8" />
                <stop offset="0.61" stopColor="#737780" />
                <stop offset="0.78" stopColor="#e9e9eb" />
                <stop offset="1" stopColor="#8e929a" />
              </linearGradient>
              <linearGradient id="aflix-metal-edge" x1="0" y1="0" x2="0.9" y2="1">
                <stop offset="0" stopColor="#f22" />
                <stop offset="0.48" stopColor="#68050a" />
                <stop offset="1" stopColor="#18090a" />
              </linearGradient>
              <linearGradient id="aflix-light-pass" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0" stopColor="#e50914" stopOpacity="0" />
                <stop offset="0.52" stopColor="#ff7c80" stopOpacity="0.94" />
                <stop offset="1" stopColor="#e50914" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              className={styles.emblemDepth}
              d="M140 18 264 291h-54l-70-158-70 158H16L140 18Zm-22 174h44l-22-50-22 50Z"
              fillRule="evenodd"
              transform="translate(9 11)"
            />
            <path
              className={styles.emblemFace}
              d="M140 18 264 291h-54l-70-158-70 158H16L140 18Zm-22 174h44l-22-50-22 50Z"
              fillRule="evenodd"
            />
            <path
              className={styles.emblemCrossbar}
              d="M94 205h92l10 23H84l10-23Z"
            />
            <path
              className={styles.emblemLight}
              d="m140 30 111 247M140 30 29 277"
              pathLength="1"
            />
          </svg>
          <span className={styles.emblemFlare} />
        </div>
        <div className={styles.wordmark}>AFLIX</div>
        <p className={styles.tagline}>Every Story. One Destination.</p>
      </div>

      <span className={styles.srOnly}>AFLIX. Every Story. One Destination.</span>
    </div>
  )
}
