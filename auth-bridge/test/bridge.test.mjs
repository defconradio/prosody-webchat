import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAndValidateHandle,
  generateXmppPassword,
  RESERVED_HANDLES,
} from '../src/validation.mjs';
import { createMemoryRateLimiter } from '../src/rate-limit.mjs';
import { createAuthBridgeService, HttpError } from '../src/service.mjs';
import { createProsodyClient } from '../src/prosody.mjs';

function createFakeDb() {
  const tables = new Map([
    ['users', new Map()],
    ['handles', new Map()],
    ['rate_limits', new Map()],
  ]);
  const getTable = (name) => {
    if (!tables.has(name)) tables.set(name, new Map());
    return tables.get(name);
  };
  const clone = (v) => (v === undefined ? null : structuredClone(v));

  return {
    tables,
    async get(col, id) {
      return clone(getTable(col).get(id));
    },
    async update(col, id, patch) {
      const table = getTable(col);
      const cur = table.get(id);
      if (!cur) throw new Error(`Missing doc ${col}/${id}`);
      table.set(id, { ...cur, ...clone(patch) });
    },
    async listActiveUsers() {
      return [...getTable('users').values()].filter((u) => u.status === 'active').map(clone);
    },
    async runTransaction(fn) {
      const staged = [];
      const tx = {
        async get(col, id) {
          return clone(getTable(col).get(id));
        },
        set(col, id, data) {
          staged.push({ op: 'set', col, id, data: clone(data) });
        },
        update(col, id, patch) {
          staged.push({ op: 'update', col, id, patch: clone(patch) });
        },
        delete(col, id) {
          staged.push({ op: 'delete', col, id });
        },
      };
      const result = await fn(tx);
      for (const step of staged) {
        const table = getTable(step.col);
        if (step.op === 'set') table.set(step.id, step.data);
        if (step.op === 'update') {
          const cur = table.get(step.id);
          if (!cur) throw new Error(`Missing doc ${step.col}/${step.id}`);
          table.set(step.id, { ...cur, ...step.patch });
        }
        if (step.op === 'delete') table.delete(step.id);
      }
      return result;
    },
  };
}

function makeHarness({
  tokens = {},
  firebaseUsers = {},
  prosodyOverrides = {},
  turnstileEnabled = false,
  turnstileResult = true,
  startNow = 1_700_000_000_000,
} = {}) {
  let now = startNow;
  const db = createFakeDb();
  const sentEmails = [];
  const prosodyUsers = new Map();
  const deletedUsers = [];
  const verifyCalls = [];

  const auth = {
    async verifyIdToken(token, checkRevoked) {
      verifyCalls.push({ token, checkRevoked });
      if (!tokens[token]) throw new Error('bad token');
      return tokens[token];
    },
    async getUser(uid) {
      if (!firebaseUsers[uid]) {
        const err = new Error('not found');
        err.code = 'auth/user-not-found';
        throw err;
      }
      return firebaseUsers[uid];
    },
    async generateEmailVerificationLink(email) {
      return `https://example.firebaseapp.com/__/auth/action?mode=verifyEmail&email=${encodeURIComponent(email)}`;
    },
    async generatePasswordResetLink(email) {
      const exists = Object.values(firebaseUsers).some((u) => u.email === email);
      if (!exists) {
        const err = new Error('not found');
        err.code = 'auth/user-not-found';
        throw err;
      }
      return `https://example.firebaseapp.com/__/auth/action?mode=resetPassword&email=${encodeURIComponent(email)}`;
    },
  };

  const prosody = {
    async createUser(localpart, password) {
      if (prosodyUsers.has(localpart)) {
        const err = new Error('exists');
        err.status = 409;
        throw err;
      }
      prosodyUsers.set(localpart, password);
      return { jid: `${localpart}@chat.example.com` };
    },
    async setPassword(localpart, password) {
      if (!prosodyUsers.has(localpart)) {
        const err = new Error('missing');
        err.status = 404;
        throw err;
      }
      prosodyUsers.set(localpart, password);
      return { jid: `${localpart}@chat.example.com`, disconnected: 1 };
    },
    async deleteUser(localpart) {
      deletedUsers.push(localpart);
      prosodyUsers.delete(localpart);
      return { deleted: true, alreadyMissing: false, disconnected: 1 };
    },
    ...prosodyOverrides,
  };

  const mailer = {
    async sendVerification(to, link) {
      sentEmails.push({ kind: 'verification', to, link });
    },
    async sendReset(to, link) {
      sentEmails.push({ kind: 'reset', to, link });
    },
  };

  const service = createAuthBridgeService({
    auth,
    db,
    prosody,
    mailer,
    turnstile: {
      enabled: turnstileEnabled,
      async verify() {
        return turnstileResult;
      },
    },
    ipLimiter: createMemoryRateLimiter({ windowMs: 60_000, maxRequests: 100, nowFn: () => now }),
    config: {
      xmppDomain: 'chat.example.com',
      appBaseUrl: 'https://chat.example.com',
      verificationCooldownSeconds: 60,
      resetCooldownSeconds: 120,
    },
    passwordGenerator: () => 'random_24byte_base64url_secret_01',
    nowFn: () => now,
  });

  return {
    service,
    db,
    sentEmails,
    prosodyUsers,
    deletedUsers,
    verifyCalls,
    advanceMs: (ms) => {
      now += ms;
    },
  };
}

test('normalizeAndValidateHandle normalizes valid handles and blocks invalid or reserved ones', () => {
  assert.deepEqual(normalizeAndValidateHandle('  Alice_01  '), { ok: true, handle: 'alice_01' });
  assert.deepEqual(normalizeAndValidateHandle('a.b-c'), { ok: true, handle: 'a.b-c' });
  assert.equal(normalizeAndValidateHandle('ab').ok, false);
  assert.equal(normalizeAndValidateHandle('a'.repeat(33)).ok, false);
  assert.equal(normalizeAndValidateHandle('_alice').ok, false);
  assert.equal(normalizeAndValidateHandle('alice.').ok, false);
  assert.equal(normalizeAndValidateHandle('alice@example.com').ok, false);
  for (const name of ['admin', 'root', 'support', 'postmaster', 'hostmaster', 'abuse']) {
    assert.equal(RESERVED_HANDLES.has(name), true);
    assert.equal(normalizeAndValidateHandle(name).ok, false);
    assert.equal(normalizeAndValidateHandle(name.toUpperCase()).ok, false);
  }
});

test('generateXmppPassword yields 32-char base64url (24 random bytes) values', () => {
  const a = generateXmppPassword();
  const b = generateXmppPassword();
  assert.match(a, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(a, b);
});

test('claimHandle enforces checkRevoked, email_verified, persists mapping without password, and blocks duplicates', async () => {
  const { service, db, verifyCalls, prosodyUsers } = makeHarness({
    tokens: {
      unverified: { uid: 'u1', email: 'u1@example.com', email_verified: false },
      alice: { uid: 'u1', email: 'u1@example.com', email_verified: true },
      bob: { uid: 'u2', email: 'u2@example.com', email_verified: true },
    },
  });

  await assert.rejects(
    () => service.claimHandle({ idToken: 'unverified', handle: 'alice', remoteIp: '1.2.3.4' }),
    (err) => err instanceof HttpError && err.status === 403
  );
  assert.equal(verifyCalls[0].checkRevoked, true);

  const res = await service.claimHandle({ idToken: 'alice', handle: 'Alice', remoteIp: '1.2.3.4' });
  assert.equal(res.status, 201);
  assert.equal(res.body.jid, 'alice@chat.example.com');
  assert.equal(res.body.xmppPassword, 'random_24byte_base64url_secret_01');
  assert.equal(prosodyUsers.get('alice'), 'random_24byte_base64url_secret_01');

  const userDoc = await db.get('users', 'u1');
  const handleDoc = await db.get('handles', 'alice');
  assert.equal(userDoc.status, 'active');
  assert.equal(handleDoc.status, 'active');
  assert.equal('xmppPassword' in userDoc, false);
  assert.equal('password' in userDoc, false);

  await assert.rejects(
    () => service.claimHandle({ idToken: 'alice', handle: 'alice2', remoteIp: '1.2.3.4' }),
    (err) => err instanceof HttpError && err.status === 409
  );
  await assert.rejects(
    () => service.claimHandle({ idToken: 'bob', handle: 'alice', remoteIp: '1.2.3.4' }),
    (err) => err instanceof HttpError && err.status === 409
  );
});

test('claimHandle rolls back Firestore docs when Prosody provisioning fails so handles are not burned', async () => {
  const { service, db } = makeHarness({
    tokens: { alice: { uid: 'u1', email: 'a@example.com', email_verified: true } },
    prosodyOverrides: {
      async createUser() {
        const err = new Error('prosody down');
        err.status = 502;
        throw err;
      },
    },
  });

  await assert.rejects(
    () => service.claimHandle({ idToken: 'alice', handle: 'alice', remoteIp: '1.2.3.4' }),
    (err) => err instanceof HttpError && err.status === 502
  );
  assert.equal(await db.get('users', 'u1'), null);
  assert.equal(await db.get('handles', 'alice'), null);
});

test('claimHandle rolls back and returns 409 when Prosody reports an existing pre-provisioned user', async () => {
  const { service, db, prosodyUsers } = makeHarness({
    tokens: { alice: { uid: 'u1', email: 'a@example.com', email_verified: true } },
  });
  prosodyUsers.set('legacy', 'existing_hash');

  await assert.rejects(
    () => service.claimHandle({ idToken: 'alice', handle: 'legacy', remoteIp: '1.2.3.4' }),
    (err) => err instanceof HttpError && err.status === 409
  );
  assert.equal(await db.get('users', 'u1'), null);
  assert.equal(await db.get('handles', 'legacy'), null);
});

test('syncRevocations deletes disabled and deleted Firebase users and permanently tombstones handles', async () => {
  const { service, db, deletedUsers } = makeHarness({
    tokens: {
      u1: { uid: 'u1', email: 'u1@example.com', email_verified: true },
      u2: { uid: 'u2', email: 'u2@example.com', email_verified: true },
      u3: { uid: 'u3', email: 'u3@example.com', email_verified: true },
      u4: { uid: 'u4', email: 'u4@example.com', email_verified: true },
    },
    firebaseUsers: {
      u1: { uid: 'u1', email: 'u1@example.com', disabled: false },
      u2: { uid: 'u2', email: 'u2@example.com', disabled: true },
      // u3 deleted from Firebase Auth
      u4: { uid: 'u4', email: 'u4@example.com', disabled: false },
    },
  });

  await service.claimHandle({ idToken: 'u1', handle: 'active_user', remoteIp: '1.1.1.1' });
  await service.claimHandle({ idToken: 'u2', handle: 'banned_user', remoteIp: '1.1.1.1' });
  await service.claimHandle({ idToken: 'u3', handle: 'gone_user', remoteIp: '1.1.1.1' });

  const dry = await service.syncRevocations({ dryRun: true });
  assert.deepEqual(dry, { checked: 3, active: 1, revoked: 2, errors: 0, dryRun: true });
  assert.equal(deletedUsers.length, 0);

  const summary = await service.syncRevocations({ dryRun: false });
  assert.deepEqual(summary, { checked: 3, active: 1, revoked: 2, errors: 0, dryRun: false });
  assert.deepEqual(deletedUsers.sort(), ['banned_user', 'gone_user']);

  assert.equal((await db.get('users', 'u1')).status, 'active');
  assert.equal((await db.get('handles', 'banned_user')).status, 'revoked');
  assert.equal((await db.get('handles', 'banned_user')).revokedReason, 'firebase_disabled');
  assert.equal((await db.get('handles', 'gone_user')).status, 'revoked');
  assert.equal((await db.get('handles', 'gone_user')).revokedReason, 'firebase_deleted');

  // Tombstoned handle cannot be claimed by another user.
  await assert.rejects(
    () => service.claimHandle({ idToken: 'u4', handle: 'banned_user', remoteIp: '1.1.1.1' }),
    (err) => err instanceof HttpError && err.status === 409
  );
  // Revoked user cannot claim a fresh handle or rotate password.
  await assert.rejects(
    () => service.claimHandle({ idToken: 'u2', handle: 'fresh_name', remoteIp: '1.1.1.1' }),
    (err) => err instanceof HttpError && err.status === 403
  );
  await assert.rejects(
    () => service.rotatePassword({ idToken: 'u2', remoteIp: '1.1.1.1' }),
    (err) => err instanceof HttpError && err.status === 403
  );
});

test('rotatePassword requires email_verified and updates active user password without saving plaintext', async () => {
  const { service, db } = makeHarness({
    tokens: {
      verified: { uid: 'u1', email: 'a@example.com', email_verified: true },
      unverified: { uid: 'u1', email: 'a@example.com', email_verified: false },
    },
  });
  await service.claimHandle({ idToken: 'verified', handle: 'alice', remoteIp: '1.1.1.1' });

  await assert.rejects(
    () => service.rotatePassword({ idToken: 'unverified', remoteIp: '1.1.1.1' }),
    (err) => err instanceof HttpError && err.status === 403
  );

  const rotated = await service.rotatePassword({ idToken: 'verified', remoteIp: '1.1.1.1' });
  assert.equal(rotated.status, 200);
  assert.equal(rotated.body.jid, 'alice@chat.example.com');
  assert.equal(typeof rotated.body.xmppPassword, 'string');
  const userDoc = await db.get('users', 'u1');
  assert.equal(typeof userDoc.passwordRotatedAt, 'string');
  assert.equal('xmppPassword' in userDoc, false);
});

test('sendReset returns generic 200 for unknown emails and enforces Turnstile when enabled', async () => {
  const h = makeHarness({
    firebaseUsers: { u1: { uid: 'u1', email: 'real@example.com', disabled: false } },
    turnstileEnabled: true,
    turnstileResult: false,
  });

  await assert.rejects(
    () => h.service.sendReset({ email: 'real@example.com', turnstileToken: 'bad', remoteIp: '1.1.1.1' }),
    (err) => err instanceof HttpError && err.status === 400
  );

  const h2 = makeHarness({
    firebaseUsers: { u1: { uid: 'u1', email: 'real@example.com', disabled: false } },
  });
  const missing = await h2.service.sendReset({ email: 'nobody@example.com', remoteIp: '1.1.1.1' });
  const existing = await h2.service.sendReset({ email: 'real@example.com', remoteIp: '1.1.1.1' });
  assert.equal(missing.status, 200);
  assert.deepEqual(missing.body, existing.body);
  assert.equal(h2.sentEmails.length, 1);
  assert.equal(h2.sentEmails[0].to, 'real@example.com');
});

test('sendVerification enforces persistent Firestore cooldown per uid', async () => {
  const h = makeHarness({
    tokens: { u1: { uid: 'u1', email: 'a@example.com', email_verified: false } },
  });

  const first = await h.service.sendVerification({ idToken: 'u1', remoteIp: '1.1.1.1' });
  assert.equal(first.status, 200);
  assert.equal(h.sentEmails.length, 1);

  await assert.rejects(
    () => h.service.sendVerification({ idToken: 'u1', remoteIp: '9.9.9.9' }),
    (err) => err instanceof HttpError && err.status === 429
  );

  h.advanceMs(61_000);
  const second = await h.service.sendVerification({ idToken: 'u1', remoteIp: '9.9.9.9' });
  assert.equal(second.status, 200);
  assert.equal(h.sentEmails.length, 2);
});

test('createProsodyClient sends Bearer token and Host header to internal_provision routes', async () => {
  const calls = [];
  const client = createProsodyClient({
    baseUrl: 'http://prosody:5280',
    xmppDomain: 'chat.example.com',
    adminToken: 't'.repeat(32),
    async requestImpl(req) {
      calls.push(req);
      return { status: 201, ok: true, data: { created: true } };
    },
  });

  await client.createUser('alice', 'secret_password_123456');
  assert.equal(calls[0].url, 'http://prosody:5280/internal_provision/users/alice');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers.Host, 'chat.example.com');
  assert.equal(calls[0].headers.Authorization, `Bearer ${'t'.repeat(32)}`);
});
