export const TRAILER_PREVIEW_DELAY_MS = 5000

const NAVIGATION_KEYS = new Set([
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'End',
  'Enter',
  'Escape',
  'Home',
  'PageDown',
  'PageUp',
  ' ',
  'Tab',
])

export function scheduleTrailerPreview(
  callback,
  {
    delay = TRAILER_PREVIEW_DELAY_MS,
    timers = globalThis,
    target = globalThis.window || globalThis,
    onActivity = () => {},
  } = {},
) {
  let timer

  function resetTimer() {
    timers.clearTimeout(timer)
    timer = timers.setTimeout(callback, delay)
  }

  function handleActivity(event) {
    if (event.type === 'keydown' && !NAVIGATION_KEYS.has(event.key)) return

    const element = event.target?.closest ? event.target : null
    if (element?.closest('[aria-label^="Enable sound for "]')) return

    if (event.type === 'pointerover') {
      const card = element?.closest('article')
      if (!card?.querySelector('button[aria-label^="Open "]')) return
      if (event.relatedTarget && card.contains(event.relatedTarget)) return
    } else if (event.type === 'pointerdown') {
      if (!element?.closest('button, a, [role="button"], [role="link"]')) return
    }

    resetTimer()
    onActivity()
  }

  const listeners = [
    ['scroll', handleActivity, { capture: true, passive: true }],
    ['wheel', handleActivity, { passive: true }],
    ['touchstart', handleActivity, { passive: true }],
    ['touchmove', handleActivity, { passive: true }],
    ['keydown', handleActivity],
    ['pointerdown', handleActivity],
    ['pointerover', handleActivity],
  ]

  listeners.forEach(([type, listener, options]) => {
    target.addEventListener(type, listener, options)
  })
  resetTimer()

  return () => {
    timers.clearTimeout(timer)
    listeners.forEach(([type, listener, options]) => {
      target.removeEventListener(type, listener, options)
    })
  }
}
