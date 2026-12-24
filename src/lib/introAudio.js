export const INTRO_SOUND_URL = '/audio/alphaplay-intro.wav'
export const INTRO_SOUND_PREFERENCE_KEY = 'alphaplay-intro-muted'
const INTRO_SOUND_GAIN = 0.68

function reportStorageFailure(error) {
  console.warn('ALPHAPLAY intro sound preference could not be saved.', error)
}

export function readIntroSoundMuted(storage) {
  try {
    const target = storage ?? globalThis.localStorage
    return target.getItem(INTRO_SOUND_PREFERENCE_KEY) === 'muted'
  } catch (error) {
    reportStorageFailure(error)
    return false
  }
}

export function writeIntroSoundMuted(muted, storage) {
  try {
    const target = storage ?? globalThis.localStorage
    target.setItem(INTRO_SOUND_PREFERENCE_KEY, muted ? 'muted' : 'enabled')
  } catch (error) {
    reportStorageFailure(error)
  }
}

export function createIntroAudioController({
  AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
  fetchImpl = globalThis.fetch,
  sourceUrl = INTRO_SOUND_URL,
} = {}) {
  if (!AudioContextClass) throw new Error('Web Audio API is not supported by this browser.')

  const context = new AudioContextClass()
  const output = context.createGain()
  output.gain.value = 0.0001
  output.connect(context.destination)

  let bufferPromise
  let source = null
  let disposed = false

  function load() {
    if (!bufferPromise) {
      bufferPromise = fetchImpl(sourceUrl, {
        credentials: 'same-origin',
        cache: 'force-cache',
      }).then(response => {
        if (!response.ok) throw new Error('The ALPHAPLAY intro sound could not be loaded.')
        return response.arrayBuffer()
      }).then(audioData => context.decodeAudioData(audioData))
    }
    return bufferPromise
  }

  function play(buffer, offsetSeconds) {
    if (disposed) throw new Error('The ALPHAPLAY intro sound is no longer available.')
    if (source) return true
    const offset = Math.max(0, Math.min(offsetSeconds, buffer.duration))
    if (offset >= buffer.duration) return false
    const activeSource = context.createBufferSource()
    source = activeSource
    activeSource.buffer = buffer
    activeSource.connect(output)
    activeSource.onended = () => {
      if (source === activeSource) source = null
    }
    const now = context.currentTime
    output.gain.cancelScheduledValues(now)
    output.gain.setValueAtTime(0.0001, now)
    output.gain.exponentialRampToValueAtTime(INTRO_SOUND_GAIN, now + 0.12)
    activeSource.start(now, offset)
    return true
  }

  async function tryAutoplay(getOffsetSeconds = () => 0, timeoutMs = 700) {
    if (disposed) return false
    const resume = context.resume().then(() => true, () => false)
    const bufferPromise = load()
    let timeout
    const resumed = await Promise.race([
      resume,
      new Promise(resolve => {
        timeout = globalThis.setTimeout(() => resolve(false), timeoutMs)
      }),
    ])
    globalThis.clearTimeout(timeout)
    if (!resumed || context.state !== 'running') {
      bufferPromise.catch(() => {})
      return false
    }
    const buffer = await bufferPromise
    if (context.state !== 'running') return false
    return play(buffer, getOffsetSeconds())
  }

  async function unlockAndPlay(getOffsetSeconds = () => 0) {
    if (disposed) throw new Error('The ALPHAPLAY intro sound is no longer available.')
    const resume = context.resume()
    const buffer = await load()
    await resume
    if (context.state !== 'running') {
      throw new Error('The browser has not enabled audio playback yet.')
    }
    return play(buffer, getOffsetSeconds())
  }

  function stop(fadeSeconds = 0) {
    if (!source) return
    const now = context.currentTime
    output.gain.cancelScheduledValues(now)
    if (fadeSeconds > 0) {
      output.gain.setValueAtTime(Math.max(output.gain.value, 0.0001), now)
      output.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds)
      source.stop(now + fadeSeconds)
    } else {
      output.gain.setValueAtTime(0.0001, now)
      source.stop()
    }
    source = null
  }

  async function close() {
    if (disposed) return
    disposed = true
    stop()
    if (context.state !== 'closed') await context.close()
  }

  return {
    context,
    load,
    tryAutoplay,
    unlockAndPlay,
    stop,
    close,
  }
}
