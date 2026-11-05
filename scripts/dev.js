import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const viteCli = resolve(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js')
const adminConfig = resolve(projectRoot, 'apps', 'admin', 'vite.config.js')
const preferredAdminPort = 5174
const adminPort = await findAvailablePort(preferredAdminPort, preferredAdminPort + 10)

if (!adminPort) {
  console.error(`No free admin Vite port found in ${preferredAdminPort}-${preferredAdminPort + 10}.`)
  process.exit(1)
}

const unifiedOrigin = 'http://localhost:3000'
const children = []
let shuttingDown = false

function start(label, args, env = process.env) {
  const child = spawn(process.execPath, args, {
    cwd: projectRoot,
    env,
    stdio: ['inherit', 'pipe', 'pipe'],
    windowsHide: true,
  })
  for (const [stream, output] of [['stdout', process.stdout], ['stderr', process.stderr]]) {
    child[stream].on('data', chunk => {
      for (const line of chunk.toString().split(/\r?\n/).filter(Boolean)) {
        output.write(`[${label}] ${line}\n`)
      }
    })
  }
  child.once('error', error => {
    console.error(`[${label}] Unable to start: ${error.message}`)
    shutdown(1)
  })
  child.once('exit', (code, signal) => {
    if (!shuttingDown) {
      console.error(`[${label}] stopped (${signal || `exit ${code}`}).`)
      shutdown(code || 1)
    }
  })
  children.push(child)
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return
  shuttingDown = true
  for (const child of children) {
    if (child.exitCode === null && !child.killed) child.kill()
  }
  process.exitCode = exitCode
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

const commonEnv = {
  ...process.env,
  CLIENT_ORIGIN: unifiedOrigin,
  ADMIN_ORIGIN: unifiedOrigin,
}

start('API', [resolve(projectRoot, 'backend', 'server.js')], {
  ...commonEnv,
  NODE_ENV: 'development',
  PORT: '3001',
})
start('Admin Vite', [
  viteCli,
  '--config', adminConfig,
  '--host', 'localhost',
  '--port', String(adminPort),
  '--strictPort',
], {
  ...commonEnv,
  AFLIX_ADMIN_VITE_PORT: String(adminPort),
})
start('Customer Vite', [
  viteCli,
  '--host', 'localhost',
  '--port', '3000',
  '--strictPort',
], {
  ...commonEnv,
  AFLIX_ADMIN_VITE_PORT: String(adminPort),
})

console.log(`AFLIX customer and admin apps: ${unifiedOrigin}`)

async function findAvailablePort(startPort, endPort) {
  for (let port = startPort; port <= endPort; port += 1) {
    const available = await new Promise(resolvePort => {
      const server = createServer()
      server.once('error', () => resolvePort(false))
      server.listen(port, 'localhost', () => server.close(() => resolvePort(true)))
    })
    if (available) return port
  }
  return null
}
