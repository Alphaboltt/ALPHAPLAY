import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  scheduleTrailerPreview,
  TRAILER_PREVIEW_DELAY_MS,
} from './trailerPreview.js'

function createTimers() {
  let nextId = 0
  const scheduled = new Map()
  return {
    scheduled,
    setTimeout(callback, delay) {
      const id = ++nextId
      scheduled.set(id, { callback, delay })
      return id
    },
    clearTimeout(id) {
      scheduled.delete(id)
    },
  }
}

function createEventTarget() {
  const listeners = new Map()
  return {
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(listener)
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener)
    },
    dispatch(type, properties = {}) {
      for (const listener of listeners.get(type) || []) {
        listener({ type, ...properties })
      }
    },
    listenerCount() {
      return [...listeners.values()].reduce((count, items) => count + items.size, 0)
    },
  }
}

function interactiveTarget() {
  return {
    closest(selector) {
      if (selector === 'button, a, [role="button"], [role="link"]') return this
      return null
    },
  }
}

test('keeps the static image period for five seconds of inactivity', () => {
  const timers = createTimers()
  const target = createEventTarget()
  let started = false
  scheduleTrailerPreview(() => { started = true }, { timers, target })

  assert.equal(timers.scheduled.size, 1)
  assert.equal([...timers.scheduled.values()][0].delay, TRAILER_PREVIEW_DELAY_MS)
  assert.equal(started, false)
  ;[...timers.scheduled.values()][0].callback()
  assert.equal(started, true)
})

test('resets the dwell timer and stops an existing preview on scrolling', () => {
  const timers = createTimers()
  const target = createEventTarget()
  let stopCount = 0
  let started = false
  scheduleTrailerPreview(
    () => { started = true },
    { timers, target, onActivity: () => { stopCount += 1 } },
  )

  const firstTimer = [...timers.scheduled.keys()][0]
  target.dispatch('scroll')

  assert.equal(timers.scheduled.has(firstTimer), false)
  assert.equal(timers.scheduled.size, 1)
  assert.equal(stopCount, 1)
  assert.equal(started, false)
  ;[...timers.scheduled.values()][0].callback()
  assert.equal(started, true)
})

test('restarts the inactivity period for touch and keyboard navigation', () => {
  for (const [type, properties] of [
    ['touchmove', {}],
    ['keydown', { key: 'ArrowDown' }],
  ]) {
    const timers = createTimers()
    const target = createEventTarget()
    let activityCount = 0
    scheduleTrailerPreview(
      () => {},
      { timers, target, onActivity: () => { activityCount += 1 } },
    )
    const firstTimer = [...timers.scheduled.keys()][0]

    target.dispatch(type, properties)

    assert.equal(timers.scheduled.has(firstTimer), false)
    assert.equal(timers.scheduled.size, 1)
    assert.equal(activityCount, 1)
  }
})

test('resets when navigating between movie cards but ignores incidental pointer motion', () => {
  const timers = createTimers()
  const target = createEventTarget()
  let activityCount = 0
  scheduleTrailerPreview(
    () => {},
    { timers, target, onActivity: () => { activityCount += 1 } },
  )
  const firstTimer = [...timers.scheduled.keys()][0]
  const card = {
    contains: node => node === 'inside-card',
    querySelector: () => true,
  }
  const cardTarget = {
    closest: selector => selector === 'article' ? card : null,
  }

  target.dispatch('pointerover', { target: cardTarget, relatedTarget: 'inside-card' })
  assert.equal(timers.scheduled.has(firstTimer), true)
  target.dispatch('pointerover', { target: cardTarget, relatedTarget: null })
  assert.equal(timers.scheduled.has(firstTimer), false)
  assert.equal(timers.scheduled.size, 1)
  assert.equal(activityCount, 1)

  target.dispatch('pointermove', { target: cardTarget })
  target.dispatch('keydown', { key: 'a' })
  assert.equal(activityCount, 1)
})

test('interactive navigation resets the timer while sound activation does not', () => {
  const timers = createTimers()
  const target = createEventTarget()
  let activityCount = 0
  scheduleTrailerPreview(
    () => {},
    { timers, target, onActivity: () => { activityCount += 1 } },
  )
  const firstTimer = [...timers.scheduled.keys()][0]

  target.dispatch('pointerdown', { target: interactiveTarget() })
  assert.equal(timers.scheduled.has(firstTimer), false)
  assert.equal(timers.scheduled.size, 1)
  assert.equal(activityCount, 1)

  const soundButton = {
    closest(selector) {
      if (selector === '[aria-label^="Enable sound for "]') return this
      return null
    },
  }
  const resetTimer = [...timers.scheduled.keys()][0]
  target.dispatch('pointerdown', { target: soundButton })
  assert.equal(timers.scheduled.has(resetTimer), true)
  assert.equal(activityCount, 1)
})

test('cleans up timer and activity listeners when the movie changes', () => {
  const timers = createTimers()
  const target = createEventTarget()
  let previousStarted = false
  let selectedStarted = false
  const cancelPrevious = scheduleTrailerPreview(
    () => { previousStarted = true },
    { timers, target },
  )

  cancelPrevious()
  scheduleTrailerPreview(
    () => { selectedStarted = true },
    { timers, target },
  )

  assert.equal(timers.scheduled.size, 1)
  assert.equal(target.listenerCount(), 7)
  ;[...timers.scheduled.values()][0].callback()
  assert.equal(previousStarted, false)
  assert.equal(selectedStarted, true)
})

test('cancels the timer and listeners when the preview becomes ineligible', () => {
  const timers = createTimers()
  const target = createEventTarget()
  const cancel = scheduleTrailerPreview(() => {}, { timers, target })

  cancel()

  assert.equal(timers.scheduled.size, 0)
  assert.equal(target.listenerCount(), 0)
})
