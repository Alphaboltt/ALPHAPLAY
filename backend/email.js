const RESEND_EMAILS_ENDPOINT = 'https://api.resend.com/emails'

function createResendTransport({ apiKey, from, fetchImpl = globalThis.fetch } = {}) {
  const configured = typeof apiKey === 'string'
    && Boolean(apiKey.trim())
    && typeof from === 'string'
    && Boolean(from.trim())
    && !/[\r\n]/.test(from)
    && typeof fetchImpl === 'function'

  return {
    configured,
    async post({ to, subject, text, html }) {
      if (!configured) throw new Error('Email delivery is not configured.')

      const response = await fetchImpl(RESEND_EMAILS_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject,
          text,
          html,
        }),
      })
      if (!response.ok) throw new Error('Email provider rejected the request.')
    },
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export function buildReengagementEmail({ name, subject, message, siteUrl }) {
  const safeSubject = String(subject ?? '').replace(/[\r\n]+/g, ' ').trim()
  const displayName = typeof name === 'string' && name.trim() ? name.trim() : null
  const greeting = displayName ? `Hi ${displayName},` : 'Hi there,'
  const body = String(message ?? '').trim()
  const footer = "You're receiving this because you have an ALPHAPLAY account."

  const text = [
    greeting,
    '',
    body,
    '',
    `Visit ALPHAPLAY: ${siteUrl}`,
    '',
    footer,
  ].join('\n')

  const html = [
    `<p>${escapeHtml(greeting)}</p>`,
    `<p>${escapeHtml(body).replaceAll('\n', '<br>')}</p>`,
    `<p><a href="${escapeHtml(siteUrl)}">Visit ALPHAPLAY</a></p>`,
    `<p>${escapeHtml(footer)}</p>`,
  ].join('')

  return { subject: safeSubject, text, html }
}

export function createPasswordResetEmailSender({
  apiKey,
  from,
  fetchImpl = globalThis.fetch,
} = {}) {
  const transport = createResendTransport({ apiKey, from, fetchImpl })

  return {
    configured: transport.configured,
    async send({ to, resetUrl }) {
      if (!transport.configured) throw new Error('Password reset email delivery is not configured.')

      const htmlUrl = resetUrl.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
      await transport.post({
        to,
        subject: 'Reset your ALPHAPLAY password',
        text: `Use this link to reset your ALPHAPLAY password. It expires in 30 minutes:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
        html: `<p>Use the link below to reset your ALPHAPLAY password. It expires in 30 minutes.</p><p><a href="${htmlUrl}">Reset your password</a></p><p>If you did not request this, you can ignore this email.</p>`,
      })
    },
    async sendReengagement({ to, name, subject, message, siteUrl }) {
      if (!transport.configured) throw new Error('Re-engagement email delivery is not configured.')

      const email = buildReengagementEmail({ name, subject, message, siteUrl })
      await transport.post({
        to,
        subject: email.subject,
        text: email.text,
        html: email.html,
      })
    },
  }
}
