import 'dotenv/config'
import express from 'express'
import { extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { createDatabaseClient } from './database.js'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const isProduction = process.env.NODE_ENV === 'production'
const port = Number(process.env.PORT || (isProduction ? 3000 : 3001))
const prisma = createDatabaseClient()
const app = createApp({ prisma, isProduction })

if (isProduction) {
  const customerBuild = resolve(projectRoot, 'dist')
  const adminBuild = resolve(projectRoot, 'apps', 'admin', 'dist')
  const serveSpaFallback = (buildPath, label) => (request, response, next) => {
    if (
      !['GET', 'HEAD'].includes(request.method)
      || !request.accepts('html')
      || extname(request.path)
    ) {
      return next()
    }
    response.sendFile(resolve(buildPath, 'index.html'), error => {
      if (error) {
        console.error(`Unable to serve the ${label} application build.`)
        if (!response.headersSent) response.status(500).send('Application build is unavailable.')
      }
    })
  }

  app.get(/^\/admin$/, (_request, response) => response.redirect(308, '/admin/'))
  app.use('/admin', express.static(adminBuild, { index: false, redirect: false }))
  app.use('/admin', serveSpaFallback(adminBuild, 'admin'))
  app.use(express.static(customerBuild, { index: false }))
  app.use(serveSpaFallback(customerBuild, 'customer'))
}

const server = app.listen(port, () => {
  console.log(`ALPHAPLAY API listening on port ${port}`)
})

async function shutdown() {
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
