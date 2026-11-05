import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const caCertificatePath = resolve(projectRoot, 'certs', 'supabase-ca.crt', 'supabase-ca.crt')

export function createDatabaseClient(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error('DATABASE_URL must be configured before connecting to PostgreSQL.')
  }

  const ca = readFileSync(caCertificatePath, 'utf8')
  const adapter = new PrismaPg({
    connectionString,
    ssl: {
      ca,
      rejectUnauthorized: true,
    },
  })
  return new PrismaClient({ adapter })
}
