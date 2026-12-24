import { cpSync, existsSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const nodeModules = resolve(projectRoot, 'node_modules')
const viteCli = resolve(nodeModules, 'vite', 'bin', 'vite.js')
const prismaCli = resolve(nodeModules, 'prisma', 'build', 'index.js')

function runNode(script, args, env = process.env) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: projectRoot,
    env,
    stdio: 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${script} exited with status ${result.status ?? 'unknown'}.`)
  }
}

runNode(prismaCli, ['generate'], {
  ...process.env,
  DATABASE_URL: 'postgresql://build:build@127.0.0.1:5432/alphaplay?schema=public',
})
// Force a production build: if the deployment environment leaks
// NODE_ENV=development into this process, Vite would otherwise ship a
// React development bundle (jsxDEV, unminified) instead of the
// production build that local verification produces.
const productionEnv = { ...process.env, NODE_ENV: 'production' }
runNode(viteCli, ['build', '--config', 'vite.config.js'], productionEnv)
runNode(viteCli, ['build', '--config', 'apps/admin/vite.config.js'], productionEnv)

const customerOutput = resolve(projectRoot, 'dist')
const adminOutput = resolve(projectRoot, 'apps', 'admin', 'dist')
const adminDeploymentOutput = resolve(customerOutput, 'admin')
if (!existsSync(resolve(customerOutput, 'index.html'))) {
  throw new Error('The customer build did not produce dist/index.html.')
}
if (!existsSync(resolve(adminOutput, 'index.html'))) {
  throw new Error('The admin build did not produce apps/admin/dist/index.html.')
}

rmSync(adminDeploymentOutput, { recursive: true, force: true })
cpSync(adminOutput, adminDeploymentOutput, { recursive: true })
