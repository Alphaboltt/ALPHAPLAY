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
