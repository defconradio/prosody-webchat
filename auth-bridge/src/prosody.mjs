import http from 'node:http';
import https from 'node:https';

export class ProsodyError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ProsodyError';
    this.status = status;
  }
}

function defaultHttpRequest({ url, method, headers, body, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const transport = parsed.protocol === 'https:' ? https : http;
    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let data = null;
          try {
            data = text ? JSON.parse(text) : null;
          } catch {
            data = null;
          }
          const status = res.statusCode || 502;
          resolve({ status, ok: status >= 200 && status < 300, data });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', reject);
    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

export function createProsodyClient({
  baseUrl,
  xmppDomain,
  adminToken,
  requestImpl = defaultHttpRequest,
  timeoutMs = 10_000,
}) {
  const cleanBase = baseUrl.replace(/\/+$/, '');

  async function request(method, path, body) {
    const headers = {
      Host: xmppDomain,
      Authorization: `Bearer ${adminToken}`,
      Accept: 'application/json',
    };
    let payload;
    if (body !== undefined) {
      payload = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(payload, 'utf8'));
    }

    try {
      return await requestImpl({
        url: `${cleanBase}${path}`,
        method,
        headers,
        body: payload,
        timeoutMs,
      });
    } catch {
      throw new ProsodyError('Could not reach Prosody provisioning API.', 502);
    }
  }

  return {
    async createUser(localpart, password) {
      const res = await request(
        'POST',
        `/internal_provision/users/${encodeURIComponent(localpart)}`,
        { password }
      );
      if (res.status === 201 || res.status === 200) {
        return { jid: `${localpart}@${xmppDomain}` };
      }
      if (res.status === 409) {
        throw new ProsodyError('Handle already exists in Prosody.', 409);
      }
      throw new ProsodyError(
        `Prosody createUser failed with status ${res.status}.`,
        res.status >= 400 ? res.status : 502
      );
    },

    async setPassword(localpart, password) {
      const res = await request(
        'PUT',
        `/internal_provision/users/${encodeURIComponent(localpart)}/password`,
        { password }
      );
      if (res.ok) {
        return { jid: `${localpart}@${xmppDomain}`, disconnected: res.data?.disconnected ?? 0 };
      }
      if (res.status === 404) {
        throw new ProsodyError('XMPP account not found in Prosody.', 404);
      }
      throw new ProsodyError(
        `Prosody setPassword failed with status ${res.status}.`,
        res.status >= 400 ? res.status : 502
      );
    },

    async deleteUser(localpart) {
      const res = await request(
        'DELETE',
        `/internal_provision/users/${encodeURIComponent(localpart)}`
      );
      if (res.ok) {
        return { deleted: true, alreadyMissing: false, disconnected: res.data?.disconnected ?? 0 };
      }
      if (res.status === 404) {
        return { deleted: false, alreadyMissing: true, disconnected: res.data?.disconnected ?? 0 };
      }
      throw new ProsodyError(
        `Prosody deleteUser failed with status ${res.status}.`,
        res.status >= 400 ? res.status : 502
      );
    },
  };
}
