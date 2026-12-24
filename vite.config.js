import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))

function serviceWorkerBuild() {
  return {
    name: 'alphaplay-service-worker-build-version',
    apply: 'build',
    async closeBundle() {
      const source = await readFile(resolve(projectRoot, 'public', 'sw.js'), 'utf8')
      const buildId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      await writeFile(
        resolve(projectRoot, 'dist', 'sw.js'),
        source.replace('__ALPHAPLAY_BUILD_ID__', buildId),
      )
    },
  }
}

export default defineConfig({
  cacheDir: 'node_modules/.vite/customer',
  plugins: [
    react(),
    serviceWorkerBuild(),
    {
      name: 'admin-base-redirect',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const pathname = request.url?.split('?')[0]
          if (pathname !== '/admin') return next()
          const query = request.url?.includes('?') ? request.url.slice(request.url.indexOf('?')) : ''
          response.statusCode = 308
          response.setHeader('Location', `/admin/${query}`)
          response.end()
        })
      },
    },
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3001',
      '/admin': {
        target: `http://localhost:${process.env.ALPHAPLAY_ADMIN_VITE_PORT || 5174}`,
        changeOrigin: true,
        ws: true,
      },
    },
  },
})
