export function requestAudibleTrailerPlayback(player) {
  player.unMute()
  player.playVideo()
  return typeof player.isMuted === 'function' && player.isMuted()
}

export function requestMutedTrailerPlayback(player) {
  player.mute()
  player.playVideo()
  return typeof player.isMuted === 'function' ? player.isMuted() : true
}

export const STOP_ALL_TRAILERS_EVENT = 'alphaplay:stop-all-trailers'

// Kill every hero/modal/hover trailer (audio included) before the watch
// player opens, so nothing talks over the movie.
export function stopAllTrailers() {
  window.dispatchEvent(new Event(STOP_ALL_TRAILERS_EVENT))
}
