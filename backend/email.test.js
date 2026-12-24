import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPasswordResetEmailSender } from './email.js'

test('password reset email sender delivers through the configured Resend API', async () => {
  const calls = []
  const sender = createPasswordResetEmailSender({
    apiKey: 'resend-test-key',
    from: 'ALPHAPLAY <no-reply@example.com>',
    fetchImpl: async (url, options) => {
      calls.push({ url, options })
      return new Response(null, { status: 200 })
    },
  })

  assert.equal(sender.configured, true)
  await sender.send({
    to: 'member@example.com',
    resetUrl: 'https://alphaplay.example/reset-password#token=fixture&source=email',
  })

  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.resend.com/emails')
  assert.equal(calls[0].options.method, 'POST')
  assert.equal(calls[0].options.headers.Authorization, 'Bearer resend-test-key')
  const message = JSON.parse(calls[0].options.body)
  assert.equal(message.from, 'ALPHAPLAY <no-reply@example.com>')
  assert.deepEqual(message.to, ['member@example.com'])
  assert.match(message.text, /#token=fixture/)
  assert.match(message.html, /#token=fixture&amp;source=email/)
})

test('password reset email sender rejects incomplete configuration', async () => {
  const sender = createPasswordResetEmailSender({ apiKey: 'resend-test-key' })

  assert.equal(sender.configured, false)
  await assert.rejects(
    sender.send({ to: 'member@example.com', resetUrl: 'https://alphaplay.example/reset-password' }),
    /not configured/,
  )
})

test('re-engagement email is individually addressed with a plain text body and escaped HTML', async () => {
  const calls = []
  const sender = createPasswordResetEmailSender({
    apiKey: 'resend-test-key',
    from: 'ALPHAPLAY <no-reply@example.com>',
    fetchImpl: async (url, options) => {
      calls.push({ url, options })
      return new Response(null, { status: 200 })
    },
  })

  await sender.sendReengagement({
    to: 'member@example.com',
    name: 'Ada <Admin> & "Co"',
    subject: 'We miss you\r\nBcc: spy@example.com',
    message: 'Come <back> & see "what\'s" new.\nSecond line.',
    siteUrl: 'https://alphaplay.example',
  })

  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://api.resend.com/emails')
  const message = JSON.parse(calls[0].options.body)
  assert.equal(message.from, 'ALPHAPLAY <no-reply@example.com>')
  assert.deepEqual(message.to, ['member@example.com'])
  assert.equal(message.subject, 'We miss you Bcc: spy@example.com')
  assert.match(message.text, /^Hi Ada <Admin> & "Co",/)
  assert.match(message.text, /Come <back> & see "what's" new\.\nSecond line\./)
  assert.match(message.text, /Visit ALPHAPLAY: https:\/\/alphaplay\.example/)
  assert.match(message.text, /You're receiving this because you have an ALPHAPLAY account\./)
  assert.match(message.html, /Hi Ada &lt;Admin&gt; &amp; &quot;Co&quot;,/)
  assert.match(message.html, /Come &lt;back&gt; &amp; see &quot;what&#39;s&quot; new\.<br>Second line\./)
  assert.match(message.html, /<a href="https:\/\/alphaplay\.example">Visit ALPHAPLAY<\/a>/)
  assert.equal(message.html.includes('<back>'), false)
})

test('re-engagement email greets generically without a profile name', async () => {
  const calls = []
  const sender = createPasswordResetEmailSender({
    apiKey: 'resend-test-key',
    from: 'ALPHAPLAY <no-reply@example.com>',
    fetchImpl: async (url, options) => {
      calls.push({ url, options })
      return new Response(null, { status: 200 })
    },
  })

  await sender.sendReengagement({
    to: 'member@example.com',
    name: null,
    subject: 'Hello',
    message: 'We miss you.',
    siteUrl: 'https://alphaplay.example',
  })

  const message = JSON.parse(calls[0].options.body)
  assert.match(message.text, /^Hi there,/)
  assert.match(message.html, /^<p>Hi there,<\/p>/)
})

test('re-engagement email rejects when delivery is not configured', async () => {
  const sender = createPasswordResetEmailSender({ apiKey: 'resend-test-key' })

  assert.equal(sender.configured, false)
  await assert.rejects(
    sender.sendReengagement({
      to: 'member@example.com',
      name: null,
      subject: 'Hello',
      message: 'We miss you.',
      siteUrl: 'https://alphaplay.example',
    }),
    /not configured/,
  )
})

test('password reset email sender surfaces provider rejection without logging message details', async () => {
  const sender = createPasswordResetEmailSender({
    apiKey: 'resend-test-key',
    from: 'ALPHAPLAY <onboarding@resend.dev>',
    fetchImpl: async () => new Response(null, { status: 403 }),
  })

  await assert.rejects(
    sender.send({
      to: 'recipient@example.com',
      resetUrl: 'https://alphaplay.example/reset-password#token=fixture',
    }),
    /provider rejected the request/,
  )
})
