import crypto from 'node:crypto';

export const HANDLE_RE = /^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$/;
export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{2,63}$/;
export const DOMAIN_RE = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/;

export const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'root',
  'support',
  'postmaster',
  'hostmaster',
  'abuse',
  'security',
  'system',
  'noreply',
]);

export function normalizeAndValidateHandle(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Handle is required.' };
  }
  const handle = raw.trim().toLowerCase();
  if (!HANDLE_RE.test(handle)) {
    return {
      ok: false,
      error: 'Handle must be 3–32 characters using lowercase letters, digits, dots, hyphens, or underscores, starting and ending with a letter or digit.',
    };
  }
  if (RESERVED_HANDLES.has(handle)) {
    return { ok: false, error: 'That handle is reserved.' };
  }
  return { ok: true, handle };
}

export function normalizeAndValidateEmail(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'A valid email address is required.' };
  }
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return { ok: false, error: 'A valid email address is required.' };
  }
  return { ok: true, email };
}

export function generateXmppPassword() {
  return crypto.randomBytes(24).toString('base64url');
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function extractBearerToken(authorizationHeader) {
  if (typeof authorizationHeader !== 'string') {
    return null;
  }
  const match = authorizationHeader.match(/^Bearer\s+([^\s]+)$/);
  return match ? match[1] : null;
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function validateHttpUrl(raw, label) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error(`${label} is required.`);
  }
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error(`${label} must be a valid URL.`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`${label} must use http or https.`);
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function parseAllowedOrigins(raw) {
  const set = new Set();
  for (const entry of String(raw || '').split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        set.add(parsed.origin);
      }
    } catch {
      throw new Error(`Invalid origin in ALLOWED_ORIGINS: ${trimmed}`);
    }
  }
  return set;
}
