import http from 'node:http';
import { loadConfig } from './config.mjs';
import { initFirebase } from './firebase.mjs';
import { createProsodyClient } from './prosody.mjs';
import { createResendMailer } from './email.mjs';
import { createTurnstileVerifier } from './turnstile.mjs';
import { createMemoryRateLimiter } from './rate-limit.mjs';
import { createAuthBridgeService, HttpError } from './service.mjs';
import { extractBearerToken } from './validation.mjs';

const MAX_BODY_BYTES = 16 * 1024;
const config = loadConfig({ requireMailer: true });
const { auth, db } = initFirebase(config.firebaseSaJson);

const prosody = createProsodyClient({
  baseUrl: config.prosodyAdminUrl,
  xmppDomain: config.xmppDomain,
  adminToken: config.prosodyAdminToken,
});
const mailer = createResendMailer({
  apiKey: config.resendApiKey,
  from: config.resendFrom,
  xmppDomain: config.xmppDomain,
});
const turnstile = createTurnstileVerifier({ secretKey: config.turnstileSecretKey });
const ipLimiter = createMemoryRateLimiter({
  windowMs: config.rateLimitWindowMs,
  maxRequests: config.rateLimitMaxRequests,
});

const service = createAuthBridgeService({
  auth,
  db,
  prosody,
  mailer,
  turnstile,
  ipLimiter,
  config,
});

function getClientIp(req) {
  if (config.trustProxy) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      const parts = forwarded.split(',').map((s) => s.trim()).filter(Boolean);
      if (parts.length > 0) {
        // Rightmost address appended by the trusted local Caddy proxy.
        return parts[parts.length - 1];
      }
    }
  }
  return req.socket.remoteAddress || 'unknown';
}

function applyCommonHeaders(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const origin = req.headers.origin;
  if (typeof origin === 'string' && config.allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}

function sendJson(req, res, status, body, extraHeaders = {}) {
  applyCommonHeaders(req, res);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (ct && !ct.startsWith('application/json')) {
    throw new HttpError(415, 'Content-Type must be application/json.');
  }

  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body too large.');
    }
    chunks.push(chunk);
  }
  if (total === 0) {
    return {};
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected JSON object');
    }
    return parsed;
  } catch {
    throw new HttpError(400, 'Malformed JSON request body.');
  }
}

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;

  if (method === 'OPTIONS') {
    applyCommonHeaders(req, res);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (method === 'GET' && pathname === '/healthz') {
    sendJson(req, res, 200, { ok: true, turnstileEnabled: turnstile.enabled });
    return;
  }

  try {
    const remoteIp = getClientIp(req);
    const idToken = extractBearerToken(req.headers.authorization);

    if (method === 'POST' && pathname === '/send-verification') {
      const body = await readJsonBody(req);
      const result = await service.sendVerification({
        idToken,
        turnstileToken: body.turnstileToken,
        remoteIp,
      });
      sendJson(req, res, result.status, result.body);
      return;
    }

    if (method === 'POST' && pathname === '/send-reset') {
      const body = await readJsonBody(req);
      const result = await service.sendReset({
        email: body.email,
        turnstileToken: body.turnstileToken,
        remoteIp,
      });
      sendJson(req, res, result.status, result.body);
      return;
    }

    if (method === 'POST' && pathname === '/claim-handle') {
      const body = await readJsonBody(req);
      const result = await service.claimHandle({
        idToken,
        handle: body.handle,
        remoteIp,
      });
      sendJson(req, res, result.status, result.body);
      return;
    }

    if (method === 'POST' && pathname === '/rotate-password') {
      await readJsonBody(req);
      const result = await service.rotatePassword({ idToken, remoteIp });
      sendJson(req, res, result.status, result.body);
      return;
    }

    if (method === 'POST' && pathname === '/delete-account') {
      const body = await readJsonBody(req);
      const result = await service.deleteAccount({
        idToken,
        confirmation: body.confirmation,
        confirmJid: body.confirmJid,
        remoteIp,
      });
      sendJson(req, res, result.status, result.body);
      return;
    }

    sendJson(req, res, 404, { error: 'Not found.' });
  } catch (err) {
    if (err instanceof HttpError) {
      const headers = err.extra?.retryAfterSeconds
        ? { 'Retry-After': String(err.extra.retryAfterSeconds) }
        : {};
      sendJson(req, res, err.status, { error: err.message, ...err.extra }, headers);
      return;
    }
    console.error(`[auth-bridge] Unhandled error on ${method} ${pathname}`);
    sendJson(req, res, 500, { error: 'Internal server error.' });
  }
});

server.listen(config.port, '0.0.0.0', () => {
  console.log(
    `[auth-bridge] Listening on :${config.port} for ${config.xmppDomain} (turnstile=${turnstile.enabled ? 'on' : 'off'})`
  );
});
