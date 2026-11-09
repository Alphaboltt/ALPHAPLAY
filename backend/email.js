const RESEND_EMAILS_ENDPOINT = 'https://api.resend.com/emails'

export function createPasswordResetEmailSender({
  apiKey,
  from,
  fetchImpl = globalThis.fetch,
} = {}) {
  const configured = typeof apiKey === 'string'
    && Boolean(apiKey.trim())
    && typeof from === 'string'
    && Boolean(from.trim())
    && !/[\r\n]/.test(from)
    && typeof fetchImpl === 'function'

  return {
    configured,
    async send({ to, resetUrl }) {
      if (!configured) throw new Error('Password reset email delivery is not configured.')

      const htmlUrl = resetUrl.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
      const response = await fetchImpl(RESEND_EMAILS_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject: 'Reset your AFLIX password',
          text: `Use this link to reset your AFLIX password. It expires in 30 minutes:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
          html: `<p>Use the link below to reset your AFLIX password. It expires in 30 minutes.</p><p><a href="${htmlUrl}">Reset your password</a></p><p>If you did not request this, you can ignore this email.</p>`,
        }),
      })
      if (!response.ok) throw new Error('Password reset email provider rejected the request.')
    },
  }
}
