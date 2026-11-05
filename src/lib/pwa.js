export function isStandaloneDisplay({
  matchesStandalone = false,
  navigatorStandalone = false,
} = {}) {
  return matchesStandalone || navigatorStandalone
}

export function installPlatform({
  userAgent = '',
  platform = '',
  maxTouchPoints = 0,
  standalone = false,
  matchesStandalone = false,
} = {}) {
  if (isStandaloneDisplay({ standalone, matchesStandalone })) return 'installed'
  const iosDevice = /iPhone|iPad|iPod/i.test(userAgent)
    || (platform === 'MacIntel' && maxTouchPoints > 1)
  const iosSafari = iosDevice
    && /Safari/i.test(userAgent)
    && !/(CriOS|FxiOS|EdgiOS|OPiOS)/i.test(userAgent)
  return iosSafari ? 'ios' : 'prompt'
}

export function canCachePwaRequest({ method = 'GET', url, origin }) {
  if (method !== 'GET' || typeof url !== 'string' || typeof origin !== 'string') return false
  let requestUrl
  let requestOrigin
  try {
    requestUrl = new URL(url, origin)
    requestOrigin = new URL(origin).origin
  } catch {
    return false
  }
  if (requestUrl.origin !== requestOrigin) return false
  return !(
    requestUrl.pathname === '/api'
    || requestUrl.pathname.startsWith('/api/')
    || requestUrl.pathname === '/admin'
    || requestUrl.pathname.startsWith('/admin/')
  )
}
