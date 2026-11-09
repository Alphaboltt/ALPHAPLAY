import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPasswordResetEmailSender } from './email.js'

test('password reset email sender delivers through the configured Resend API', async () => {
  const calls = []
  const sender = createPasswordResetEmailSender({
    apiKey: 'resend-test-key',
    from: 'AFLIX <no-reply@example.com>',
    fetchImpl: async (url, options) => {
      calls.push({ url, options })
      return new Response(null, { status: 200 })
    },
  })

  assert.equal(sender.configured, true)
  await sender.send({
    to: 'member@example.com',
    resetUrl: 'https://aflix.example/reset-password#token=fixture&source=email',
  })

  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.resend.com/emails')
  assert.equal(calls[0].options.method, 'POST')
  assert.equal(calls[0].options.headers.Authorization, 'Bearer resend-test-key')
  const message = JSON.parse(calls[0].options.body)
  assert.equal(message.from, 'AFLIX <no-reply@example.com>')
  assert.deepEqual(message.to, ['member@example.com'])
  assert.match(message.text, /#token=fixture/)
  assert.match(message.html, /#token=fixture&amp;source=email/)
})

test('password reset email sender rejects incomplete configuration', async () => {
  const sender = createPasswordResetEmailSender({ apiKey: 'resend-test-key' })

  assert.equal(sender.configured, false)
  await assert.rejects(
    sender.send({ to: 'member@example.com', resetUrl: 'https://aflix.example/reset-password' }),
    /not configured/,
  )
})

test('password reset email sender surfaces provider rejection without logging message details', async () => {
  const sender = createPasswordResetEmailSender({
    apiKey: 'resend-test-key',
    from: 'AFLIX <onboarding@resend.dev>',
    fetchImpl: async () => new Response(null, { status: 403 }),
  })

  await assert.rejects(
    sender.send({
      to: 'recipient@example.com',
      resetUrl: 'https://aflix.example/reset-password#token=fixture',
    }),
    /provider rejected the request/,
  )
})
