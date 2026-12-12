import { escapeHtml } from './validation.mjs';

export function buildVerificationEmail({ link, xmppDomain }) {
  const safeLink = escapeHtml(link);
  const safeDomain = escapeHtml(xmppDomain);
  return {
    subject: `Verify your email for ${xmppDomain} chat`,
    text: [
      `Verify your email address to claim your XMPP handle on ${xmppDomain}.`,
      '',
      link,
      '',
      'If you did not create this account, you can safely ignore this message.',
    ].join('\n'),
    html: [
      `<p>Verify your email address to claim your XMPP handle on <strong>${safeDomain}</strong>.</p>`,
      `<p><a href="${safeLink}">Verify email address</a></p>`,
      `<p>Or paste this link into your browser:<br><code>${safeLink}</code></p>`,
      '<p>If you did not create this account, you can safely ignore this message.</p>',
    ].join('\n'),
  };
}

export function buildResetEmail({ link, xmppDomain }) {
  const safeLink = escapeHtml(link);
  const safeDomain = escapeHtml(xmppDomain);
  return {
    subject: `Reset your ${xmppDomain} web account password`,
    text: [
      `A password reset was requested for your ${xmppDomain} web account.`,
      '',
      link,
      '',
      'Note: This resets your web portal login only. It does NOT change an already-issued XMPP chat app-password. To change your XMPP password, sign in to the Account Portal and rotate it.',
      '',
      'If you did not request this reset, you can safely ignore this message.',
    ].join('\n'),
    html: [
      `<p>A password reset was requested for your <strong>${safeDomain}</strong> web account.</p>`,
      `<p><a href="${safeLink}">Reset web account password</a></p>`,
      `<p>Or paste this link into your browser:<br><code>${safeLink}</code></p>`,
      '<p><strong>Note:</strong> This resets your web portal login only. It does <em>not</em> change an already-issued XMPP chat app-password. To change your XMPP password, sign in to the Account Portal and choose <em>Rotate XMPP password</em>.</p>',
      '<p>If you did not request this reset, you can safely ignore this message.</p>',
    ].join('\n'),
  };
}

export function createResendMailer({
  apiKey,
  from,
  xmppDomain,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10_000,
}) {
  async function send({ to, subject, text, html }) {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`Resend API request failed with status ${response.status}.`);
    }
  }

  return {
    async sendVerification(to, link) {
      await send({ to, ...buildVerificationEmail({ link, xmppDomain }) });
    },
    async sendReset(to, link) {
      await send({ to, ...buildResetEmail({ link, xmppDomain }) });
    },
  };
}
