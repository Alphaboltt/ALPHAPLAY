import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import {
  createIntroAudioController,
  INTRO_SOUND_PREFERENCE_KEY,
  INTRO_SOUND_URL,
  readIntroSoundMuted,
  writeIntroSoundMuted,
} from './introAudio.js'

function createAudioContextClass({ allowResume = false } = {}) {
  const state = {
    allowResume,
    instances: [],
  }

  class MockAudioContext {
    constructor() {
      this.state = 'suspended'
      this.currentTime = 0
      this.destination = {}
      this.sources = []
      this.gain = {
        value: 0.68,
        cancelScheduledValues() {},
        setValueAtTime(value) { this.value = value },
        exponentialRampToValueAtTime(value) { this.value = value },
      }
      state.instances.push(this)
    }

    createGain() {
      return { gain: this.gain, connect() {} }
    }

    async decodeAudioData(data) {
      return { data, duration: 8.2 }
    }

    createBufferSource() {
      const source = {
        buffer: null,
        stopped: false,
        connect() {},
        start(...args) { this.started = true; this.startArgs = args },
        stop() { this.stopped = true },
      }
      this.sources.push(source)
      return source
    }

    async resume() {
      if (state.allowResume) this.state = 'running'
    }

    async close() {
      this.state = 'closed'
    }
  }

  return { AudioContextClass: MockAudioContext, state }
}

describe('ALPHAPLAY intro audio', () => {
  it('ships a compact, valid stereo PCM WAV asset', async () => {
    const audioUrl = new URL('../../public/audio/alphaplay-intro.wav', import.meta.url)
    const audioFile = await readFile(fileURLToPath(audioUrl))

    assert.equal(audioFile.toString('ascii', 0, 4), 'RIFF')
    assert.equal(audioFile.toString('ascii', 8, 12), 'WAVE')
    assert.equal(audioFile.readUInt16LE(22), 2)
    assert.equal(audioFile.readUInt32LE(24), 22050)
    assert.equal(audioFile.readUInt16LE(34), 16)
    assert.ok(audioFile.length < 750_000)
  })

  it('uses a persistent, explicit mute preference and defaults to enabled', () => {
    const values = new Map()
    const storage = {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    }

    assert.equal(readIntroSoundMuted(storage), false)
    writeIntroSoundMuted(true, storage)
    assert.equal(values.get(INTRO_SOUND_PREFERENCE_KEY), 'muted')
    assert.equal(readIntroSoundMuted(storage), true)
    writeIntroSoundMuted(false, storage)
    assert.equal(readIntroSoundMuted(storage), false)
  })

  it('plays automatically when the browser permits AudioContext playback', async () => {
    const { AudioContextClass, state } = createAudioContextClass({ allowResume: true })
    const requests = []
    const controller = createIntroAudioController({
      AudioContextClass,
      fetchImpl: async (url, options) => {
        requests.push({ url, options })
        return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }
      },
    })

    assert.equal(await controller.tryAutoplay(), true)
    assert.equal(state.instances[0].sources.length, 1)
    assert.equal(state.instances[0].sources[0].started, true)
    assert.equal(requests.length, 1)
    assert.equal(requests[0].url, INTRO_SOUND_URL)
    assert.equal(requests[0].options.credentials, 'same-origin')
    await controller.close()
  })

  it('does not claim autoplay succeeded when blocked and starts after a user gesture', async () => {
    const { AudioContextClass, state } = createAudioContextClass()
    const controller = createIntroAudioController({
      AudioContextClass,
      fetchImpl: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }),
    })

    assert.equal(await controller.tryAutoplay(() => 0, 1), false)
    assert.equal(state.instances[0].sources.length, 0)
    state.allowResume = true
    assert.equal(await controller.unlockAndPlay(), true)
    assert.equal(state.instances[0].sources.length, 1)
    assert.equal(state.instances[0].sources[0].started, true)
    assert.equal(state.instances[0].sources[0].startArgs[1], 0)
    await controller.close()
  })

  it('reports failed audio loads and closes an intro that is skipped', async () => {
    const { AudioContextClass, state } = createAudioContextClass({ allowResume: true })
    const controller = createIntroAudioController({
      AudioContextClass,
      fetchImpl: async () => ({ ok: false, arrayBuffer: async () => new ArrayBuffer(0) }),
    })

    await assert.rejects(controller.tryAutoplay(), /could not be loaded/i)
    await controller.close()
    assert.equal(state.instances[0].state, 'closed')
    assert.equal(state.instances[0].sources.length, 0)
  })
})
