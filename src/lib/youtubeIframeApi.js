let apiPromise

export function loadYouTubeIframeApi() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('YouTube playback is only available in a browser.'))
  }
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (apiPromise) return apiPromise

  apiPromise = new Promise((resolve, reject) => {
    const existingScript = document.getElementById('youtube-iframe-api')
    const previousCallback = window.onYouTubeIframeAPIReady
    let settled = false

    const finish = (error) => {
      if (settled) return
      settled = true
      window.onYouTubeIframeAPIReady = previousCallback
      if (error) {
        apiPromise = null
        reject(error)
      } else {
        resolve(window.YT)
      }
    }

    window.onYouTubeIframeAPIReady = () => {
      try {
        previousCallback?.()
      } catch (error) {
        console.error('An existing YouTube API callback failed.', error)
      }
      if (window.YT?.Player) finish()
      else finish(new Error('YouTube player API is unavailable.'))
    }

    const script = existingScript || document.createElement('script')
    script.addEventListener('error', () => {
      script.remove()
      finish(new Error('YouTube player API could not be loaded.'))
    }, { once: true })
    if (!existingScript) {
      script.id = 'youtube-iframe-api'
      script.src = 'https://www.youtube.com/iframe_api'
      script.async = true
      document.head.appendChild(script)
    }
  })

  return apiPromise
}
