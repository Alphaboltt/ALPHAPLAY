import 'dotenv/config'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, env } from 'prisma/config'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))
const caCertificatePath = resolve(projectRoot, 'certs', 'supabase-ca.crt', 'supabase-ca.crt')
const databaseUrl = new URL(env('DATABASE_URL'))
databaseUrl.searchParams.set('sslmode', 'verify-full')
databaseUrl.searchParams.set('sslrootcert', caCertificatePath)

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: databaseUrl.toString(),
  },
})
