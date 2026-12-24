// ALPHAPLAY intro sting — an original two-hit cinematic "TA-DUM" style sting,
// synthesized live with the Web Audio API. There is no audio asset: every
// sound is generated in code (sub booms, a layered minor-key orchestral
// stab, metallic shimmer and a generated convolution tail).
//
// The module is safe to import in Node (the test suite runs there): it
// only touches AudioContext when a controller is created.

export const STING_BURST_DELAY = 1.85 // default seconds from "TA" to "DUM"
export const STING_TAIL_DURATION = 2.6 // ring-out after the "DUM" hit

const MASTER_GAIN = 0.9

// D-minor orchestral stack across three octaves: [frequency, weight].
const CHORD_NOTES = [
  [73.42, 0.5], // D2
  [110.0, 0.42], // A2
  [146.83, 0.5], // D3
  [174.61, 0.4], // F3
  [220.0, 0.38], // A3
  [293.66, 0.34], // D4
  [349.23, 0.26], // F4
  [440.0, 0.2], // A4
]

export function createStingSoundController({
  AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
} = {}) {
  if (!AudioContextClass) throw new Error('Web Audio API is not supported by this browser.')

  const context = new AudioContextClass()
  let started = false
  let disposed = false
  let master = null
  let reverbSend = null
  let noiseBuffer = null

  function getNoiseBuffer() {
    if (noiseBuffer) return noiseBuffer
    const length = Math.floor(context.sampleRate * 2)
    noiseBuffer = context.createBuffer(1, length, context.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1
    return noiseBuffer
  }

  function createImpulseResponse(durationSeconds = 2.4, decay = 2.8) {
    const length = Math.floor(context.sampleRate * durationSeconds)
    const impulse = context.createBuffer(2, length, context.sampleRate)
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel)
      for (let i = 0; i < length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** decay
      }
    }
    return impulse
  }

  function buildMasterChain() {
    if (master) return
    const compressor = context.createDynamicsCompressor()
    compressor.threshold.value = -14
    compressor.knee.value = 18
    compressor.ratio.value = 4
    compressor.attack.value = 0.003
    compressor.release.value = 0.24
    compressor.connect(context.destination)

    master = context.createGain()
    master.gain.value = MASTER_GAIN
    master.connect(compressor)

    // Generated-impulse reverb tail, fed by a shared send.
    const convolver = context.createConvolver()
    convolver.buffer = createImpulseResponse()
    const wet = context.createGain()
    wet.gain.value = 0.5
    convolver.connect(wet)
    wet.connect(compressor)
    reverbSend = context.createGain()
    reverbSend.gain.value = 0.38
    reverbSend.connect(convolver)
  }

  function subDrop(t, { from, to, peak, duration }) {
    const osc = context.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(to, t + duration * 0.55)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    osc.connect(gain)
    gain.connect(master)
    gain.connect(reverbSend)
    osc.start(t)
    osc.stop(t + duration + 0.05)
  }

  function noiseHit(t, { type, frequency, q = 1, peak, duration }) {
    const source = context.createBufferSource()
    source.buffer = getNoiseBuffer()
    const filter = context.createBiquadFilter()
    filter.type = type
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(master)
    source.start(t, Math.random() * 1.2)
    source.stop(t + duration + 0.05)
  }

  function playTa(t) {
    // Deep low boom: sub drop + timpani-like thump + a short noise knock.
    subDrop(t, { from: 130, to: 38, peak: 0.85, duration: 0.55 })

    const timpani = context.createOscillator()
    timpani.type = 'sine'
    timpani.frequency.setValueAtTime(105, t)
    timpani.frequency.exponentialRampToValueAtTime(62, t + 0.25)
    const timpaniGain = context.createGain()
    timpaniGain.gain.setValueAtTime(0.0001, t)
    timpaniGain.gain.exponentialRampToValueAtTime(0.5, t + 0.01)
    timpaniGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45)
    timpani.connect(timpaniGain)
    timpaniGain.connect(master)
    timpani.start(t)
    timpani.stop(t + 0.5)

    noiseHit(t, { type: 'bandpass', frequency: 380, q: 0.9, peak: 0.32, duration: 0.2 })
  }

  function playDum(t) {
    // The big hit: sub boom + low noise wash under a full minor-key stab.
    subDrop(t, { from: 115, to: 31, peak: 1.0, duration: 1.6 })
    noiseHit(t, { type: 'lowpass', frequency: 240, peak: 0.5, duration: 0.5 })

    const chordFilter = context.createBiquadFilter()
    chordFilter.type = 'lowpass'
    chordFilter.Q.value = 0.7
    chordFilter.frequency.setValueAtTime(5200, t)
    chordFilter.frequency.exponentialRampToValueAtTime(750, t + 1.4)

    const chordGain = context.createGain()
    chordGain.gain.setValueAtTime(0.0001, t)
    chordGain.gain.exponentialRampToValueAtTime(0.55, t + 0.015)
    chordGain.gain.exponentialRampToValueAtTime(0.12, t + 0.6)
    chordGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.3)
    chordFilter.connect(chordGain)
    chordGain.connect(master)
    chordGain.connect(reverbSend)

    for (const [frequency, weight] of CHORD_NOTES) {
      for (const detune of [-7, 7]) {
        const saw = context.createOscillator()
        saw.type = 'sawtooth'
        saw.frequency.value = frequency
        saw.detune.value = detune
        const sawGain = context.createGain()
        sawGain.gain.value = weight * 0.16
        saw.connect(sawGain)
        sawGain.connect(chordFilter)
        saw.start(t)
        saw.stop(t + 2.4)
      }
      const body = context.createOscillator()
      body.type = 'triangle'
      body.frequency.value = frequency
      const bodyGain = context.createGain()
      bodyGain.gain.value = weight * 0.1
      body.connect(bodyGain)
      bodyGain.connect(chordFilter)
      body.start(t)
      body.stop(t + 2.4)
    }

    // Bright metallic shimmer riding on top of the chord.
    for (const [frequency, peak] of [[2349.32, 0.045], [3520.0, 0.028]]) {
      const shimmer = context.createOscillator()
      shimmer.type = 'sine'
      shimmer.frequency.value = frequency
      const shimmerGain = context.createGain()
      shimmerGain.gain.setValueAtTime(0.0001, t)
      shimmerGain.gain.exponentialRampToValueAtTime(peak, t + 0.008)
      shimmerGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.85)
      shimmer.connect(shimmerGain)
      shimmerGain.connect(master)
      shimmerGain.connect(reverbSend)
      shimmer.start(t)
      shimmer.stop(t + 0.9)
    }
    noiseHit(t, { type: 'highpass', frequency: 6000, peak: 0.05, duration: 0.3 })
  }

  function scheduleSting(dumDelay) {
    buildMasterChain()
    const t0 = context.currentTime + 0.03
    playTa(t0)
    playDum(t0 + Math.max(0.05, dumDelay))
    started = true
  }

  async function tryAutoplay({ dumDelay = STING_BURST_DELAY } = {}, timeoutMs = 700) {
    if (disposed) return false
    if (started) return true
    const resume = context.resume().then(() => true, () => false)
    let timeout
    const resumed = await Promise.race([
      resume,
      new Promise(resolve => {
        timeout = globalThis.setTimeout(() => resolve(false), timeoutMs)
      }),
    ])
    globalThis.clearTimeout(timeout)
    if (!resumed || context.state !== 'running') return false
    scheduleSting(dumDelay)
    return true
  }

  async function unlockAndPlay({ dumDelay = STING_BURST_DELAY } = {}) {
    if (disposed) throw new Error('The ALPHAPLAY intro sound is no longer available.')
    if (started) return true
    await context.resume()
    if (context.state !== 'running') {
      throw new Error('The browser has not enabled audio playback yet.')
    }
    scheduleSting(dumDelay)
    return true
  }

  function stop(fadeSeconds = 0.15) {
    if (!master) return
    const now = context.currentTime
    master.gain.cancelScheduledValues(now)
    master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now)
    master.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.01, fadeSeconds))
  }

  async function close() {
    if (disposed) return
    disposed = true
    stop(0.05)
    if (context.state !== 'closed') await context.close()
  }

  return {
    context,
    tryAutoplay,
    unlockAndPlay,
    stop,
    close,
  }
}
