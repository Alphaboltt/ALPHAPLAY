import { createApp } from '../backend/app.js'
import { createDatabaseClient } from '../backend/database.js'

const prisma = createDatabaseClient()
const app = createApp({
  prisma,
  trustProxyHops: 1,
  isProduction: process.env.NODE_ENV === 'production',
})

export function createVercelHandler(expressApp) {
  return function vercelHandler(request, response) {
    try {
      return expressApp(request, response)
    } catch (error) {
      console.error('AFLIX serverless API handler failed.', error)
      if (!response.headersSent) {
        response.statusCode = 500
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        response.end(JSON.stringify({ error: 'An unexpected server error occurred.' }))
      }
    }
  }
}

export default createVercelHandler(app)
