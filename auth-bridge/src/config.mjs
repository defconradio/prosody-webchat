import { DOMAIN_RE, parseAllowedOrigins, validateHttpUrl } from './validation.mjs';

function requireEnv(name) {
  const value = process.env[name];
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function positiveIntEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

export function loadConfig({ requireMailer = true } = {}) {
  const xmppDomain = requireEnv('XMPP_DOMAIN').toLowerCase();
  if (!DOMAIN_RE.test(xmppDomain)) {
    throw new Error('XMPP_DOMAIN is not a valid domain name.');
  }

  const prosodyAdminToken = requireEnv('PROSODY_ADMIN_TOKEN');
  if (prosodyAdminToken.length < 32) {
    throw new Error('PROSODY_ADMIN_TOKEN must be at least 32 characters.');
  }

  return {
    port: positiveIntEnv('PORT', 3001),
    trustProxy: process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true',
    firebaseSaJson: requireEnv('FIREBASE_SA_JSON'),
    resendApiKey: requireMailer ? requireEnv('RESEND_API_KEY') : (process.env.RESEND_API_KEY || ''),
    resendFrom: requireMailer ? requireEnv('RESEND_FROM') : (process.env.RESEND_FROM || ''),
    appBaseUrl: validateHttpUrl(requireEnv('APP_BASE_URL'), 'APP_BASE_URL'),
    allowedOrigins: parseAllowedOrigins(process.env.ALLOWED_ORIGINS || process.env.APP_BASE_URL),
    xmppDomain,
    prosodyAdminUrl: validateHttpUrl(
      process.env.PROSODY_ADMIN_URL || 'http://prosody:5280',
      'PROSODY_ADMIN_URL'
    ),
    prosodyAdminToken,
    verificationCooldownSeconds: positiveIntEnv('VERIFICATION_COOLDOWN_SECONDS', 60),
    resetCooldownSeconds: positiveIntEnv('RESET_COOLDOWN_SECONDS', 120),
    rateLimitWindowMs: positiveIntEnv('RATE_LIMIT_WINDOW_MS', 60_000),
    rateLimitMaxRequests: positiveIntEnv('RATE_LIMIT_MAX_REQUESTS', 20),
    turnstileSecretKey: (process.env.TURNSTILE_SECRET_KEY || '').trim(),
  };
}
