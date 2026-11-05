import React, { useEffect, useRef, useState } from 'react'
import styles from './Intro.module.css'

const INTRO_DURATION = 8200
const EXIT_DURATION = 850
const AUDIO_LIFETIME = 11300
const AUDIO_CUES = {
  emblem: 2.85,
  lightPass: 3.15,
  wordmark: 5.35,
}

function createNoiseBuffer(context, duration = 9) {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate)
  const samples = buffer.getChannelData(0)
  let lowFrequency = 0

  for (let i = 0; i < samples.length; i += 1) {
    const white = Math.random() * 2 - 1
    lowFrequency = lowFrequency * 0.985 + white * 0.015
    samples[i] = white * 0.7 + lowFrequency * 2.5
  }
  return buffer
}

function createAudioGraph(context) {
  const master = context.createGain()
  const compressor = context.createDynamicsCompressor()
  const dryBus = context.createGain()
  const reverbSend = context.createGain()
  const reverb = context.createConvolver()
  const reverbReturn = context.createGain()
  const reverbLength = Math.floor(context.sampleRate * 2.8)
  const impulse = context.createBuffer(2, reverbLength, context.sampleRate)

  for (let channel = 0; channel < impulse.numberOfChannels; channel += 1) {
    const samples = impulse.getChannelData(channel)
    for (let i = 0; i < samples.length; i += 1) {
      const decay = Math.pow(1 - i / samples.length, 3.2)
      samples[i] = (Math.random() * 2 - 1) * decay
    }
  }

  master.gain.value = 0.0001
  compressor.threshold.value = -18
  compressor.knee.value = 16
  compressor.ratio.value = 4
  compressor.attack.value = 0.008
  compressor.release.value = 0.3
  dryBus.gain.value = 0.78
  reverbSend.gain.value = 0.22
  reverbReturn.gain.value = 0.2
  reverb.buffer = impulse

  dryBus.connect(master)
  reverbSend.connect(reverb)
  reverb.connect(reverbReturn)
  reverbReturn.connect(master)
  master.connect(compressor)
  compressor.connect(context.destination)

  return {
    context,
    master,
    dryBus,
    reverbSend,
    noise: createNoiseBuffer(context),
    masterRamp: {
      from: 0.0001,
      to: 0.0001,
      start: context.currentTime,
      end: context.currentTime,
    },
  }
}

function rampMaster(graph, target, duration) {
  const { context, master } = graph
  const now = context.currentTime
  const previous = graph.masterRamp
  const progress = previous.end > previous.start
    ? Math.max(0, Math.min(1, (now - previous.start) / (previous.end - previous.start)))
    : 1
  const current = previous.from + (previous.to - previous.from) * progress

  master.gain.cancelScheduledValues(now)
  master.gain.setValueAtTime(current, now)
  master.gain.linearRampToValueAtTime(target, now + duration)
  graph.masterRamp = { from: current, to: target, start: now, end: now + duration }
}

function scheduleEnvelope(gain, startAt, duration, level, attack = 0.12, release = 0.55) {
  const attackEnd = Math.min(startAt + attack, startAt + duration * 0.45)
  const releaseStart = Math.max(attackEnd, startAt + duration - release)
  gain.gain.setValueAtTime(0.0001, startAt)
  gain.gain.exponentialRampToValueAtTime(level, attackEnd)
  gain.gain.setValueAtTime(level, releaseStart)
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)
}

function scheduleTone(graph, elapsed, start, duration, {
  type = 'sine',
  from,
  to,
  level,
  attack = 0.12,
  release = 0.55,
  filterType,
  filterFrom,
  filterTo,
  resonance = 0.7,
}) {
  const progress = Math.max(0, elapsed - start)
  const remaining = duration - progress
  if (remaining <= 0.04) return

  const { context } = graph
  const startAt = context.currentTime + Math.max(0.015, start - elapsed)
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  let lastNode = oscillator
  const currentFrequency = from * Math.pow(to / from, progress / duration)

  oscillator.type = type
  oscillator.frequency.setValueAtTime(currentFrequency, startAt)
  oscillator.frequency.exponentialRampToValueAtTime(to, startAt + remaining)

  if (filterType) {
    const filter = context.createBiquadFilter()
    const currentCutoff = filterFrom * Math.pow(filterTo / filterFrom, progress / duration)
    filter.type = filterType
    filter.Q.value = resonance
    filter.frequency.setValueAtTime(currentCutoff, startAt)
    filter.frequency.exponentialRampToValueAtTime(filterTo, startAt + remaining)
    oscillator.connect(filter)
    lastNode = filter
  }

  scheduleEnvelope(gain, startAt, remaining, level, attack, release)
  lastNode.connect(gain)
  gain.connect(graph.dryBus)
  gain.connect(graph.reverbSend)
  oscillator.start(startAt)
  oscillator.stop(startAt + remaining)
}

function scheduleNoise(graph, elapsed, start, duration, {
  level,
  filterType = 'lowpass',
  from,
  peak,
  peakAt = 0.45,
  to,
  attack = 0.18,
  release = 0.6,
  resonance = 0.7,
}) {
  const progress = Math.max(0, elapsed - start)
  const remaining = duration - progress
  if (remaining <= 0.04) return

  const { context } = graph
  const startAt = context.currentTime + Math.max(0.015, start - elapsed)
  const source = context.createBufferSource()
  const filter = context.createBiquadFilter()
  const gain = context.createGain()
  const noiseOffset = Math.random() * Math.max(0, graph.noise.duration - remaining)
  const currentProgress = progress / duration
  const currentFrequency = currentProgress < peakAt / duration
    ? from * Math.pow(peak / from, progress / peakAt)
    : peak * Math.pow(to / peak, (progress - peakAt) / (duration - peakAt))

  source.buffer = graph.noise
  filter.type = filterType
  filter.Q.value = resonance
  filter.frequency.setValueAtTime(currentFrequency, startAt)

  const peakTime = Math.max(0.015, peakAt - progress)
  if (progress < peakAt) {
    filter.frequency.exponentialRampToValueAtTime(peak, startAt + peakTime)
    filter.frequency.exponentialRampToValueAtTime(to, startAt + remaining)
  } else {
    filter.frequency.exponentialRampToValueAtTime(to, startAt + remaining)
  }

  scheduleEnvelope(gain, startAt, remaining, level, attack, release)
  source.connect(filter)
  filter.connect(gain)
  gain.connect(graph.dryBus)
  gain.connect(graph.reverbSend)
  source.start(startAt, noiseOffset, remaining)
  source.stop(startAt + remaining)
}

function scheduleRevealSound(graph, elapsed) {
  scheduleTone(graph, elapsed, 0.08, 7.6, {
    from: 48, to: 34, level: 0.19, attack: 1.7, release: 1.25,
  })
  scheduleTone(graph, elapsed, 0.12, 6.7, {
    type: 'triangle', from: 72, to: 46, level: 0.06, attack: 2.1, release: 1.4,
    filterType: 'lowpass', filterFrom: 150, filterTo: 95,
  })
  scheduleNoise(graph, elapsed, 0.05, 7.1, {
    level: 0.11, filterType: 'lowpass', from: 110, peak: 145, peakAt: 1.2, to: 52,
    attack: 1.8, release: 1.5,
  })
  scheduleNoise(graph, elapsed, 0.48, 3.55, {
    level: 0.034, filterType: 'bandpass', from: 190, peak: 1450, peakAt: 2.4, to: 560,
    attack: 1.3, release: 0.85, resonance: 0.55,
  })

  scheduleTone(graph, elapsed, AUDIO_CUES.emblem, 2.05, {
    from: 78, to: 36, level: 0.3, attack: 0.035, release: 1.15,
  })
  scheduleTone(graph, elapsed, AUDIO_CUES.emblem, 1.45, {
    type: 'triangle', from: 156, to: 52, level: 0.105, attack: 0.025, release: 0.9,
    filterType: 'lowpass', filterFrom: 640, filterTo: 170,
  })
  scheduleNoise(graph, elapsed, AUDIO_CUES.emblem, 1.15, {
    level: 0.18, filterType: 'lowpass', from: 1250, peak: 1250, peakAt: 0.05, to: 145,
    attack: 0.018, release: 0.82,
  })

  scheduleNoise(graph, elapsed, AUDIO_CUES.lightPass, 1.35, {
    level: 0.082, filterType: 'bandpass', from: 680, peak: 5200, peakAt: 0.42, to: 1150,
    attack: 0.045, release: 0.72, resonance: 0.9,
  })
  scheduleTone(graph, elapsed, AUDIO_CUES.lightPass, 1.05, {
    type: 'sine', from: 1320, to: 740, level: 0.026, attack: 0.035, release: 0.65,
    filterType: 'highpass', filterFrom: 900, filterTo: 500,
  })
  scheduleTone(graph, elapsed, AUDIO_CUES.lightPass + 0.08, 0.9, {
    type: 'triangle', from: 1980, to: 990, level: 0.012, attack: 0.035, release: 0.65,
    filterType: 'highpass', filterFrom: 1300, filterTo: 700,
  })

  scheduleTone(graph, elapsed, AUDIO_CUES.wordmark, 2.6, {
    from: 62, to: 34, level: 0.27, attack: 0.045, release: 1.9,
  })
  scheduleTone(graph, elapsed, AUDIO_CUES.wordmark, 2.1, {
    type: 'triangle', from: 124, to: 58, level: 0.075, attack: 0.035, release: 1.6,
    filterType: 'lowpass', filterFrom: 520, filterTo: 145,
  })
  scheduleNoise(graph, elapsed, AUDIO_CUES.wordmark, 0.9, {
    level: 0.09, filterType: 'lowpass', from: 980, peak: 980, peakAt: 0.04, to: 135,
    attack: 0.02, release: 0.72,
  })
}

export default function Intro({ onComplete }) {
  const [exiting, setExiting] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [soundAvailable, setSoundAvailable] = useState(true)
  const [soundStarting, setSoundStarting] = useState(false)
  const [soundError, setSoundError] = useState('')
  const exitStarted = useRef(false)
  const mountedRef = useRef(false)
  const soundEnabledRef = useRef(false)
  const soundStartingRef = useRef(false)
  const introTimer = useRef(null)
  const exitTimer = useRef(null)
  const autoStartTimer = useRef(null)
  const audioCloseTimer = useRef(null)
  const audioContextRef = useRef(null)
  const audioStartedAtRef = useRef(0)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    mountedRef.current = true
    autoStartTimer.current = window.setTimeout(() => {
      if (!soundEnabledRef.current && !soundStartingRef.current) {
        soundStartingRef.current = true
        setSoundStarting(true)
        setSoundError('')
        void startSonicLogo(false)
      }
    }, 80)

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const duration = reducedMotion ? 1400 : INTRO_DURATION
    introTimer.current = window.setTimeout(() => {
      if (exitStarted.current) return
      exitStarted.current = true
      setExiting(true)
      exitTimer.current = window.setTimeout(
        () => onCompleteRef.current(),
        reducedMotion ? 50 : EXIT_DURATION
      )
    }, duration)

    return () => {
      mountedRef.current = false
      window.clearTimeout(autoStartTimer.current)
      window.clearTimeout(introTimer.current)
      window.clearTimeout(exitTimer.current)
      window.clearTimeout(audioCloseTimer.current)
      const activeGraph = audioContextRef.current
      if (activeGraph && activeGraph.context.state !== 'closed') {
        if (soundEnabledRef.current) {
          const elapsed = performance.now() - audioStartedAtRef.current
          const remaining = Math.max(0, AUDIO_LIFETIME - elapsed)
          window.setTimeout(() => {
            activeGraph.context.close().catch(error => {
              console.error('Unable to close completed AFLIX intro audio:', error)
            })
          }, remaining)
        } else {
          activeGraph.context.close().catch(error => {
            console.error('Unable to close AFLIX intro audio:', error)
          })
        }
      }
    }
  }, [])

  function finishIntro() {
    if (exitStarted.current) return
    exitStarted.current = true
    window.clearTimeout(introTimer.current)
    setExiting(true)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    exitTimer.current = window.setTimeout(
      () => onCompleteRef.current(),
      reducedMotion ? 50 : EXIT_DURATION
    )
  }

  function toggleSound() {
    const graph = audioContextRef.current
    if (soundEnabledRef.current && graph) {
      soundEnabledRef.current = false
      setSoundEnabled(false)
      rampMaster(graph, 0.0001, 0.18)
      window.clearTimeout(audioCloseTimer.current)
      audioCloseTimer.current = window.setTimeout(() => {
        if (audioContextRef.current !== graph || soundEnabledRef.current) return
        audioContextRef.current = null
        graph.context.close().catch(error => {
          console.error('Unable to close muted AFLIX intro audio:', error)
        })
      }, 220)
      return
    }

    if (soundEnabledRef.current || soundStartingRef.current) return

    soundStartingRef.current = true
    setSoundStarting(true)
    setSoundError('')
    window.clearTimeout(audioCloseTimer.current)

    void startSonicLogo(true)
  }

  async function startSonicLogo(userInitiated) {
    let context
    let graph
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext
      if (!AudioContextClass) {
        setSoundAvailable(false)
        throw new Error('Web Audio API is not supported by this browser.')
      }

      const previousGraph = audioContextRef.current
      if (previousGraph && previousGraph.context.state !== 'closed') {
        audioContextRef.current = null
        previousGraph.context.close().catch(error => {
          console.error('Unable to close previous AFLIX intro audio:', error)
        })
      }

      context = new AudioContextClass()
      graph = createAudioGraph(context)
      audioContextRef.current = graph

      const resumePromise = graph.context.resume()
      if (userInitiated) {
        await resumePromise
      } else {
        const resumed = await Promise.race([
          resumePromise.then(() => true),
          new Promise(resolve => window.setTimeout(() => resolve(false), 700)),
        ])
        if (!resumed) {
          throw new Error('Automatic sound was blocked by the browser. Tap Enable sound to start it.')
        }
      }

      if (graph.context.state !== 'running') {
        throw new Error(`AudioContext did not enter the running state (state: ${graph.context.state}).`)
      }

      if (!mountedRef.current) return

      // Start at cue zero on the resumed context; button timing never skips cues.
      scheduleRevealSound(graph, 0)
      rampMaster(graph, 0.68, 0.2)
      audioStartedAtRef.current = performance.now()
      soundEnabledRef.current = true
      setSoundEnabled(true)
    } catch (error) {
      const autoplayBlocked = !userInitiated
        && error instanceof Error
        && error.message.startsWith('Automatic sound was blocked')
      if (autoplayBlocked) {
        console.info('AFLIX sound autoplay was blocked; waiting for a visitor interaction.')
      } else {
        console.error('Unable to create AFLIX intro audio:', error)
      }
      if (audioContextRef.current === graph) audioContextRef.current = null
      const contextToClose = graph?.context || context
      if (contextToClose && contextToClose.state !== 'closed') {
        contextToClose.close().catch(closeError => {
          console.error('Unable to close failed AFLIX intro audio:', closeError)
        })
      }
      if (mountedRef.current) {
        setSoundError(error instanceof Error ? error.message : 'Audio could not be started.')
        setSoundEnabled(false)
      }
    } finally {
      soundStartingRef.current = false
      if (mountedRef.current) {
        setSoundStarting(false)
      }
    }
  }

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
          className={`${styles.soundButton} ${soundEnabled ? styles.soundEnabled : ''}`}
          onClick={toggleSound}
          disabled={!soundAvailable || soundStarting}
          aria-pressed={soundEnabled}
          aria-busy={soundStarting}
          aria-label={
            soundEnabled
              ? 'Mute intro sound'
              : soundError
                ? `Retry intro sound: ${soundError}`
                : 'Enable intro sound'
          }
          title={soundError || undefined}
        >
          <span className={styles.soundIndicator} aria-hidden="true" />
          {soundEnabled
            ? 'Sound on'
            : !soundAvailable
              ? 'Sound unavailable'
              : soundError
                ? 'Enable sound'
                : 'Enable sound'}
        </button>
        <button className={styles.skipButton} onClick={finishIntro}>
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
