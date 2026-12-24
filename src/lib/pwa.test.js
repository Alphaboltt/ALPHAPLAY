import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { canCachePwaRequest, installPlatform, isStandaloneDisplay } from './pwa.js'

const projectRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)))

test('detects standalone mode across display-mode and iOS navigator APIs', () => {
  assert.equal(isStandaloneDisplay({ matchesStandalone: true }), true)
  assert.equal(isStandaloneDisplay({ navigatorStandalone: true }), true)
  assert.equal(isStandaloneDisplay(), false)
  assert.equal(installPlatform({ matchesStandalone: true }), 'installed')
})

test('offers iOS installation guidance only in Safari and prompt support elsewhere', () => {
  assert.equal(installPlatform({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1',
    platform: 'iPhone',
  }), 'ios')
  assert.equal(installPlatform({
    userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 CriOS/120.0 Mobile Safari/604.1',
    platform: 'iPhone',
  }), 'prompt')
})

test('allows caching only same-origin safe GET requests outside API and admin paths', () => {
  const origin = 'https://alphaplay.example'
  assert.equal(canCachePwaRequest({ url: `${origin}/assets/app.js`, origin }), true)
  assert.equal(canCachePwaRequest({ url: `${origin}/api/auth/me`, origin }), false)
  assert.equal(canCachePwaRequest({ url: `${origin}/api/library`, origin }), false)
  assert.equal(canCachePwaRequest({ url: `${origin}/admin/`, origin }), false)
  assert.equal(canCachePwaRequest({ url: 'https://provider.example/stream', origin }), false)
  assert.equal(canCachePwaRequest({ method: 'POST', url: `${origin}/api/auth/logout`, origin }), false)
})

test('manifest declares a standalone ALPHAPLAY app and real correctly-sized PNG icons', async () => {
  const manifest = JSON.parse(await readFile(resolve(projectRoot, 'public', 'manifest.webmanifest'), 'utf8'))
  assert.equal(manifest.name, 'ALPHAPLAY')
  assert.equal(manifest.short_name, 'ALPHAPLAY')
  assert.equal(manifest.description, 'Every Story. One Destination.')
  assert.equal(manifest.start_url, '/')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.display, 'standalone')
  assert.equal(manifest.background_color, '#090909')
  assert.equal(manifest.theme_color, '#7C3AED')
  assert.equal(manifest.orientation, 'any')

  for (const icon of manifest.icons) {
    const bytes = await readFile(resolve(projectRoot, 'public', icon.src.slice(1)))
    assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
    assert.equal(bytes.readUInt32BE(16), Number(icon.sizes.split('x')[0]))
    assert.equal(bytes.readUInt32BE(20), Number(icon.sizes.split('x')[1]))
  }

  const appleIcon = await readFile(resolve(projectRoot, 'public', 'apple-touch-icon.png'))
  assert.deepEqual([...appleIcon.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  assert.equal(appleIcon.readUInt32BE(16), 180)
  assert.equal(appleIcon.readUInt32BE(20), 180)
})

test('service worker excludes private and cross-origin responses and provides offline fallbacks', async () => {
  const serviceWorker = await readFile(resolve(projectRoot, 'public', 'sw.js'), 'utf8')
  assert.ok(serviceWorker.includes("url.pathname.startsWith('/api/')"))
  assert.ok(serviceWorker.includes("url.pathname.startsWith('/admin/')"))
  assert.ok(serviceWorker.includes('url.origin !== self.location.origin'))
  assert.ok(serviceWorker.includes('caches.match(OFFLINE_URL)'))
  assert.ok(serviceWorker.includes('caches.delete(key)'))
  assert.ok(!/https:\/\/[^'"]+\/(?:embed|stream)/i.test(serviceWorker))
})
