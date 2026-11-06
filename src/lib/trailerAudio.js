export function requestAudibleTrailerPlayback(player) {
  player.unMute()
  player.playVideo()
  return typeof player.isMuted === 'function' && player.isMuted()
}
