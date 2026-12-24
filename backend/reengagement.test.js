import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, it } from 'node:test'
import request from 'supertest'
import { createApp } from './app.js'

const CLIENT_ORIGIN = 'http://localhost:5173'
const ADMIN_ORIGIN = 'http://localhost:5174'
const CSRF_SECRET = 'test-secret-that-is-long-enough-123456'
const CRON_SECRET = 'test-cron-secret-value'
const DAY = 24 * 60 * 60 * 1000
const RUN_PATH = '/api/internal/reengagement/run'

function createCronPrisma({ users = [], activity = [], sessions = [] } = {}) {
  function groupMax(rows, field) {
    return async ({ where }) => {
      const groups = new Map()
      for (const row of rows) {
        if (!where.userId.in.includes(row.userId)) continue
        const current = groups.get(row.userId)
        if (!current || row[field] > current) groups.set(row.userId, row[field])
      }
      return [...groups.entries()].map(([userId, value]) => ({
        userId,
        _max: { [field]: value },
      }))
    }
  }

  return {
    user: {
      async findMany({ where } = {}) {
        return users
          .filter(user => !where?.role || user.role === where.role)
          .map(user => ({
            id: user.id,
            email: user.email,
            createdAt: user.createdAt,
            profile: user.profile ? { displayName: user.profile.displayName } : null,
          }))
      },
    },
    recentActivity: { groupBy: groupMax(activity, 'openedAt') },
    session: { groupBy: groupMax(sessions, 'lastSeenAt') },
  }
}

function member(email, { role = 'USER', createdDaysAgo = 90, displayName = 'Member' } = {}) {
  return {
    id: randomUUID(),
    email,
    role,
    createdAt: new Date(Date.now() - createdDaysAgo * DAY),
    profile: displayName ? { displayName } : null,
  }
}

function openedDaysAgo(userId, days) {
  return { userId, openedAt: new Date(Date.now() - days * DAY) }
}

function setup({ prisma, cronSecret = CRON_SECRET, emailConfigured = true } = {}) {
  const sent = []
  const app = createApp({
    prisma,
    csrfSecret: CSRF_SECRET,
    clientOrigin: CLIENT_ORIGIN,
    adminOrigin: ADMIN_ORIGIN,
    cronSecret,
    passwordResetEmailSender: {
      configured: emailConfigured,
      async send() {},
      async sendReengagement(message) {
        sent.push(message)
      },
    },
  })
  return { app, sent }
}

describe('Automated re-engagement cron endpoint', () => {
  afterEach(() => {
    delete process.env.CRON_SECRET
    delete process.env.REENGAGEMENT_SUBJECT
    delete process.env.REENGAGEMENT_MESSAGE
    delete process.env.REENGAGEMENT_FOLLOWUP_SUBJECT
    delete process.env.REENGAGEMENT_FOLLOWUP_MESSAGE
  })

  it('is disabled with 503 and sends nothing when CRON_SECRET is not configured', async () => {
    delete process.env.CRON_SECRET
    const quiet = member('quiet@example.com')
    const prisma = createCronPrisma({
      users: [quiet],
      activity: [openedDaysAgo(quiet.id, 3.5)],
    })
    const { app, sent } = setup({ prisma, cronSecret: null })

    await request(app).get(RUN_PATH)
      .set('Authorization', `Bearer ${CRON_SECRET}`)
      .expect(503)
    assert.equal(sent.length, 0)
  })

  it('rejects missing or incorrect bearer secrets with 401 and sends nothing', async () => {
    const quiet = member('quiet@example.com')
    const prisma = createCronPrisma({
      users: [quiet],
      activity: [openedDaysAgo(quiet.id, 3.5)],
    })
    const { app, sent } = setup({ prisma })

    await request(app).get(RUN_PATH).expect(401)
    await request(app).get(RUN_PATH)
      .set('Authorization', 'Bearer not-the-secret')
      .expect(401)
    await request(app).get(RUN_PATH)
      .set('Authorization', CRON_SECRET)
      .expect(401)
    assert.equal(sent.length, 0)
  })

  it('emails members only inside the first and follow-up windows', async () => {
    const almostThree = member('almost@example.com')
    const firstWindow = member('first@example.com', { displayName: 'First Window' })
    const betweenWindows = member('between@example.com')
    const followUpWindow = member('followup@example.com', { displayName: null })
    const beyondWindows = member('beyond@example.com')
    const neverActive = member('never@example.com', { createdDaysAgo: 3.5, displayName: 'Never Active' })
    const activeAdmin = member('boss@example.com', { role: 'ADMIN' })
    const prisma = createCronPrisma({
      users: [
        almostThree,
        firstWindow,
        betweenWindows,
        followUpWindow,
        beyondWindows,
        neverActive,
        activeAdmin,
      ],
      activity: [
        openedDaysAgo(almostThree.id, 2.9),
        openedDaysAgo(firstWindow.id, 3.5),
        openedDaysAgo(betweenWindows.id, 9),
        openedDaysAgo(followUpWindow.id, 10.5),
        openedDaysAgo(beyondWindows.id, 15),
        openedDaysAgo(activeAdmin.id, 3.5),
      ],
    })
    const { app, sent } = setup({ prisma })

    const response = await request(app).get(RUN_PATH)
      .set('Authorization', `Bearer ${CRON_SECRET}`)
      .expect(200)
    assert.deepEqual(response.body, { ran: true, sent: 3, failed: 0 })

    assert.deepEqual(
      sent.map(message => message.to).sort(),
      ['first@example.com', 'followup@example.com', 'never@example.com'],
    )
    for (const message of sent) {
      assert.equal(typeof message.to, 'string')
      assert.equal(message.siteUrl, CLIENT_ORIGIN)
    }
    const first = sent.find(message => message.to === 'first@example.com')
    assert.equal(first.subject, 'We miss you on ALPHAPLAY')
    assert.equal(first.name, 'First Window')
    const never = sent.find(message => message.to === 'never@example.com')
    assert.equal(never.subject, 'We miss you on ALPHAPLAY')
    const followUp = sent.find(message => message.to === 'followup@example.com')
    assert.equal(followUp.subject, 'A friendly hello from ALPHAPLAY')
    assert.equal(followUp.name, null)
  })

  it('honours environment overrides for the automated content', async () => {
    process.env.REENGAGEMENT_SUBJECT = 'Custom first subject'
    process.env.REENGAGEMENT_MESSAGE = 'Custom first message.'
    process.env.REENGAGEMENT_FOLLOWUP_SUBJECT = 'Custom follow-up subject'
    process.env.REENGAGEMENT_FOLLOWUP_MESSAGE = 'Custom follow-up message.'
    const firstWindow = member('first@example.com')
    const followUpWindow = member('followup@example.com')
    const prisma = createCronPrisma({
      users: [firstWindow, followUpWindow],
      activity: [
        openedDaysAgo(firstWindow.id, 3.5),
        openedDaysAgo(followUpWindow.id, 10.5),
      ],
    })
    const { app, sent } = setup({ prisma })

    await request(app).get(RUN_PATH)
      .set('Authorization', `Bearer ${CRON_SECRET}`)
      .expect(200)
    const first = sent.find(message => message.to === 'first@example.com')
    assert.equal(first.subject, 'Custom first subject')
    assert.equal(first.message, 'Custom first message.')
    const followUp = sent.find(message => message.to === 'followup@example.com')
    assert.equal(followUp.subject, 'Custom follow-up subject')
    assert.equal(followUp.message, 'Custom follow-up message.')
  })

  it('reports 503 when email delivery is not configured', async () => {
    const quiet = member('quiet@example.com')
    const prisma = createCronPrisma({
      users: [quiet],
      activity: [openedDaysAgo(quiet.id, 3.5)],
    })
    const { app, sent } = setup({ prisma, emailConfigured: false })

    await request(app).get(RUN_PATH)
      .set('Authorization', `Bearer ${CRON_SECRET}`)
      .expect(503)
    assert.equal(sent.length, 0)
  })
})
