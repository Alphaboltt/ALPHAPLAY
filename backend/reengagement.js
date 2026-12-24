import { timingSafeEqual } from 'node:crypto'
import { Router } from 'express'

export const DAY_MS = 24 * 60 * 60 * 1000
export const REENGAGEMENT_DAYS = [3, 14, 30, 60]
export const MAX_REENGAGEMENT_RECIPIENTS = 200

export const FIRST_WINDOW = { startDays: 3, endDays: 4 }
export const FOLLOW_UP_WINDOW = { startDays: 10, endDays: 11 }

export const DEFAULT_REENGAGEMENT_SUBJECT = 'We miss you on ALPHAPLAY'
export const DEFAULT_REENGAGEMENT_MESSAGE = "It's been a few days since you last stopped by ALPHAPLAY. We've been adding new movies and series, and your next watch is waiting whenever you're ready. Come by and say hello — we'd love to see you."
export const DEFAULT_REENGAGEMENT_FOLLOWUP_SUBJECT = 'A friendly hello from ALPHAPLAY'
export const DEFAULT_REENGAGEMENT_FOLLOWUP_MESSAGE = "Just a quick hello — it's been a little while since your last visit to ALPHAPLAY. Everything is right where you left it, and there are some new additions we think you'll enjoy. Drop in whenever you have a moment."

const INACTIVE_USER_SELECT = {
  id: true,
  email: true,
  createdAt: true,
  profile: { select: { displayName: true } },
}

export function latestDate(...values) {
  let latest = null
  for (const value of values) {
    if (!value) continue
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) continue
    if (!latest || date > latest) latest = date
  }
  return latest
}

// The single source of truth for "when was this user last active": the latest
// title they opened, or the last time a session was seen, whichever is newer.
// Note: session lastSeenAt is only written when a session is created, so in
// practice this tracks the last sign-in rather than every request.
export async function loadLastActiveAtByUserId(prisma, userIds) {
  const lastActiveAt = new Map()
  if (userIds.length === 0) return lastActiveAt

  const [activityGroups, sessionGroups] = await Promise.all([
    prisma.recentActivity.groupBy({
      by: ['userId'],
      where: { userId: { in: userIds } },
      _max: { openedAt: true },
    }),
    prisma.session.groupBy({
      by: ['userId'],
      where: { userId: { in: userIds } },
      _max: { lastSeenAt: true },
    }),
  ])

  for (const group of activityGroups) {
    const latest = latestDate(group._max?.openedAt)
    if (latest) lastActiveAt.set(group.userId, latest)
  }
  for (const group of sessionGroups) {
    const latest = latestDate(group._max?.lastSeenAt)
    if (!latest) continue
    const current = lastActiveAt.get(group.userId)
    if (!current || latest > current) lastActiveAt.set(group.userId, latest)
  }
  return lastActiveAt
}

// Every non-admin member with their inactivity age. A member who has never
// been active ages from the day their account was created.
export async function loadInactiveCandidates(prisma, { now = new Date() } = {}) {
  const users = await prisma.user.findMany({
    where: { role: 'USER' },
    select: INACTIVE_USER_SELECT,
  })
  const lastActiveAtById = await loadLastActiveAtByUserId(prisma, users.map(user => user.id))

  return users.map(user => {
    const lastActiveAt = lastActiveAtById.get(user.id) ?? null
    const reference = lastActiveAt ?? user.createdAt
    const ageMs = Math.max(0, now.getTime() - new Date(reference).getTime())
    return {
      id: user.id,
      email: user.email,
      profileName: user.profile?.displayName ?? null,
      lastActiveAt,
      daysInactive: Math.floor(ageMs / DAY_MS),
      ageMs,
    }
  })
}

function byMostInactiveFirst(a, b) {
  return b.ageMs - a.ageMs || a.email.localeCompare(b.email)
}

function publicRecipient(candidate) {
  return {
    id: candidate.id,
    email: candidate.email,
    profileName: candidate.profileName,
    lastActiveAt: candidate.lastActiveAt,
    daysInactive: candidate.daysInactive,
  }
}

// Members whose inactivity age has reached the given number of days,
// most inactive first.
export async function findInactiveUsers(prisma, { days, now = new Date() }) {
  const candidates = await loadInactiveCandidates(prisma, { now })
  return candidates
    .filter(candidate => candidate.ageMs >= days * DAY_MS)
    .sort(byMostInactiveFirst)
    .map(publicRecipient)
}

// Sends one individual email per recipient, in order. A failed send is
// recorded and never aborts the rest of the batch.
export async function sendReengagementBatch({ emailSender, recipients, subject, message, siteUrl }) {
  let sent = 0
  const failures = []
  for (const recipient of recipients) {
    try {
      await emailSender.sendReengagement({
        to: recipient.email,
        name: recipient.profileName,
        subject,
        message,
        siteUrl,
      })
      sent += 1
    } catch {
      failures.push({ email: recipient.email, error: 'The email could not be delivered.' })
    }
  }
  return { sent, failed: failures.length, failures }
}

function envOverride(env, key, fallback) {
  const value = env?.[key]
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

// The single resolution path for the automated emails' content: optional
// environment overrides win, otherwise the built-in defaults apply. The cron
// run and the admin test-send both resolve their content through here, so a
// test email is always exactly what a member would receive.
export function resolveReengagementContent(env = process.env) {
  return {
    subject: envOverride(env, 'REENGAGEMENT_SUBJECT', DEFAULT_REENGAGEMENT_SUBJECT),
    message: envOverride(env, 'REENGAGEMENT_MESSAGE', DEFAULT_REENGAGEMENT_MESSAGE),
  }
}

export function resolveReengagementFollowUpContent(env = process.env) {
  return {
    subject: envOverride(env, 'REENGAGEMENT_FOLLOWUP_SUBJECT', DEFAULT_REENGAGEMENT_FOLLOWUP_SUBJECT),
    message: envOverride(env, 'REENGAGEMENT_FOLLOWUP_MESSAGE', DEFAULT_REENGAGEMENT_FOLLOWUP_MESSAGE),
  }
}

function inWindow(candidate, { startDays, endDays }) {
  return candidate.ageMs >= startDays * DAY_MS && candidate.ageMs < endDays * DAY_MS
}

// Automated daily run. With no send history stored, dedupe is by window: a
// quiet streak earns one email while its age is in [3d, 4d) and one follow-up
// while in [10d, 11d) — never more than two emails per streak. Becoming
// active again resets the clock, so a later streak can earn a fresh pair.
export async function runAutomatedReengagement({
  prisma,
  emailSender,
  clientOrigin,
  now = new Date(),
  env = process.env,
}) {
  const candidates = await loadInactiveCandidates(prisma, { now })
  const first = candidates.filter(candidate => inWindow(candidate, FIRST_WINDOW)).sort(byMostInactiveFirst)
  const followUp = candidates.filter(candidate => inWindow(candidate, FOLLOW_UP_WINDOW)).sort(byMostInactiveFirst)

  let sent = 0
  let failed = 0
  if (first.length > 0) {
    const result = await sendReengagementBatch({
      emailSender,
      recipients: first,
      ...resolveReengagementContent(env),
      siteUrl: clientOrigin,
    })
    sent += result.sent
    failed += result.failed
  }
  if (followUp.length > 0) {
    const result = await sendReengagementBatch({
      emailSender,
      recipients: followUp,
      ...resolveReengagementFollowUpContent(env),
      siteUrl: clientOrigin,
    })
    sent += result.sent
    failed += result.failed
  }
  return { sent, failed }
}

function bearerMatches(header, secret) {
  if (typeof header !== 'string' || !secret) return false
  const provided = Buffer.from(header)
  const expected = Buffer.from(`Bearer ${secret}`)
  return provided.length === expected.length && timingSafeEqual(provided, expected)
}

export function createReengagementRouter({ prisma, emailSender, clientOrigin, cronSecret }) {
  const router = Router()

  router.get('/run', async (request, response) => {
    response.set('Cache-Control', 'no-store')
    if (!cronSecret) {
      return response.status(503).json({ error: 'Automated re-engagement is not enabled.' })
    }
    if (!bearerMatches(request.get('authorization'), cronSecret)) {
      return response.status(401).json({ error: 'Unauthorized.' })
    }
    if (!emailSender?.configured || typeof emailSender.sendReengagement !== 'function') {
      return response.status(503).json({ error: 'Email delivery is not configured.' })
    }
    try {
      const { sent, failed } = await runAutomatedReengagement({
        prisma,
        emailSender,
        clientOrigin,
      })
      return response.json({ ran: true, sent, failed })
    } catch {
      console.error('Automated re-engagement run failed.')
      return response.status(500).json({ error: 'The re-engagement run could not be completed.' })
    }
  })

  return router
}
