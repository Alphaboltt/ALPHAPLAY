import 'dotenv/config'
import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { pathToFileURL } from 'node:url'
import { createDatabaseClient } from './database.js'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function provisionAdministrator(prisma, targetEmail, confirmation) {
  const email = typeof targetEmail === 'string' ? targetEmail.trim().toLowerCase() : ''
  if (!EMAIL_PATTERN.test(email) || email.length > 254 || confirmation !== email) {
    return { status: 'not-confirmed' }
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  })
  if (!user) return { status: 'not-found' }
  if (user.role === 'ADMIN') return { status: 'already-admin' }

  await prisma.user.update({
    where: { id: user.id },
    data: { role: 'ADMIN' },
  })
  return { status: 'promoted' }
}

async function run() {
  if (!stdin.isTTY || !stdout.isTTY || process.argv.length !== 3) {
    throw new Error('Run this command interactively with one existing account email.')
  }

  const targetEmail = process.argv[2].trim().toLowerCase()
  if (!EMAIL_PATTERN.test(targetEmail) || targetEmail.length > 254) {
    throw new Error('A valid existing account email is required.')
  }

  const prisma = createDatabaseClient()
  const prompt = createInterface({ input: stdin, output: stdout })
  try {
    const confirmation = (await prompt.question(
      'Type the target account email to confirm administrator promotion: ',
    )).trim().toLowerCase()
    const result = await provisionAdministrator(prisma, targetEmail, confirmation)
    if (result.status === 'promoted') {
      console.log('Administrator role granted.')
    } else if (result.status === 'already-admin') {
      console.log('The account is already an administrator.')
    } else if (result.status === 'not-found') {
      throw new Error('No existing account matches that email.')
    } else {
      throw new Error('Confirmation did not match; no role was changed.')
    }
  } finally {
    prompt.close()
    await prisma.$disconnect()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(() => {
    console.error('Administrator provisioning stopped without changing any other account.')
    process.exitCode = 1
  })
}
