import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HANDOFF_STORAGE_KEY,
  defaultWebSocketUrl,
  validateWebSocketUrl,
  resolveAuthBridgeUrl,
  consumeOneTimeHandoff,
  buildConverseOptions,
} from '../web/bootstrap.js';

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('defaultWebSocketUrl uses wss for remote origins and ws only on loopback http', () => {
  assert.equal(
    defaultWebSocketUrl({ protocol: 'https:', host: 'chat.example.com', hostname: 'chat.example.com' }),
    'wss://chat.example.com/xmpp-websocket'
  );
  assert.equal(
    defaultWebSocketUrl({ protocol: 'http:', host: 'chat.example.com', hostname: 'chat.example.com' }),
    'wss://chat.example.com/xmpp-websocket'
  );
  assert.equal(
    defaultWebSocketUrl({ protocol: 'http:', host: '127.0.0.1:8080', hostname: '127.0.0.1' }),
    'ws://127.0.0.1:8080/xmpp-websocket'
  );
});

test('validateWebSocketUrl rejects plaintext ws on non-loopback hosts and invalid schemes', () => {
  assert.equal(
    validateWebSocketUrl('wss://chat.example.com/xmpp-websocket'),
    'wss://chat.example.com/xmpp-websocket'
  );
  assert.equal(
    validateWebSocketUrl('ws://127.0.0.1:8080/xmpp-websocket'),
    'ws://127.0.0.1:8080/xmpp-websocket'
  );
  assert.throws(() => validateWebSocketUrl('ws://chat.example.com/xmpp-websocket'));
  assert.throws(() => validateWebSocketUrl('javascript:alert(1)'));
});

test('resolveAuthBridgeUrl defaults to same-origin /auth and requires https remotely', () => {
  assert.equal(
    resolveAuthBridgeUrl({}, { origin: 'https://chat.example.com' }),
    'https://chat.example.com/auth'
  );
  assert.equal(
    resolveAuthBridgeUrl({ authBridgeUrl: 'https://api.example.com/auth/' }, { origin: 'https://defconradio.github.io' }),
    'https://api.example.com/auth'
  );
  assert.throws(() =>
    resolveAuthBridgeUrl({ authBridgeUrl: 'http://api.example.com/auth' }, { origin: 'https://defconradio.github.io' })
  );
});

test('consumeOneTimeHandoff returns fresh credentials once and rejects stale entries', () => {
  const storage = fakeStorage();
  const now = 1_700_000_000_000;
  storage.setItem(
    HANDOFF_STORAGE_KEY,
    JSON.stringify({ jid: 'alice@chat.example.com', password: 'a_secure_generated_password_123', createdAt: now - 5_000 })
  );
  assert.deepEqual(consumeOneTimeHandoff(storage, now), {
    jid: 'alice@chat.example.com',
    password: 'a_secure_generated_password_123',
  });
  assert.equal(consumeOneTimeHandoff(storage, now), null);

  storage.setItem(
    HANDOFF_STORAGE_KEY,
    JSON.stringify({ jid: 'alice@chat.example.com', password: 'a_secure_generated_password_123', createdAt: now - 120_000 })
  );
  assert.equal(consumeOneTimeHandoff(storage, now), null);
});

test('buildConverseOptions produces secure embedded defaults and accepts optional one-time handoff', () => {
  const loc = { protocol: 'https:', host: 'chat.example.com', hostname: 'chat.example.com' };
  const opts = buildConverseOptions({}, loc);
  assert.equal(opts.view_mode, 'embedded');
  assert.equal(opts.websocket_url, 'wss://chat.example.com/xmpp-websocket');
  assert.equal(opts.allow_registration, false);
  assert.equal(opts.auto_login, false);
  assert.equal(opts.omemo_default, true);
  assert.equal(opts.theme, 'classic');
  assert.equal(opts.i18n, 'es');

  const withHandoff = buildConverseOptions({}, loc, {
    jid: 'alice@chat.example.com',
    password: 'a_secure_generated_password_123',
  });
  assert.equal(withHandoff.auto_login, true);
  assert.equal(withHandoff.jid, 'alice@chat.example.com');
  assert.equal(withHandoff.password, 'a_secure_generated_password_123');
});

test('buildConverseOptions applies validated split-hosting overrides and rejects invalid fields', () => {
  const loc = { protocol: 'https:', host: 'defconradio.github.io', hostname: 'defconradio.github.io' };
  const opts = buildConverseOptions(
    {
      defaultWsUrl: 'wss://xmpp.example.com/xmpp-websocket',
      defaultDomain: 'xmpp.example.com',
      mucDomain: 'conference.xmpp.example.com',
      defaultRoom: 'general@conference.xmpp.example.com',
      lockDomain: true,
      theme: 'dracula',
    },
    loc
  );
  assert.equal(opts.locked_domain, 'xmpp.example.com');
  assert.deepEqual(opts.auto_join_rooms, ['general@conference.xmpp.example.com']);
  assert.equal(opts.theme, 'dracula');
  assert.throws(() => buildConverseOptions({ defaultDomain: 'bad host!' }, loc));
  assert.throws(() => buildConverseOptions({ defaultRoom: 'not-a-jid' }, loc));
  assert.equal(buildConverseOptions({ theme: 'unknown-theme' }, loc).theme, 'classic');
});

test('the Converse.js bundle is loaded as an ES module', () => {
  // Converse.js 14 is published as ESM only ("type": "module" in its package.json).
  // Loading it with a classic <script> tag throws "Cannot use 'import.meta' outside
  // a module" before it can assign window.converse, which made the client report
  // "Converse.js bundle not installed" even though the bundle was present.
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const converseTags = html.match(/<script[^>]*converse\.min\.js[^>]*>/g) ?? [];

  assert.equal(converseTags.length, 1, 'expected exactly one Converse.js script tag');
  assert.match(
    converseTags[0],
    /type=["']module["']/,
    'Converse.js must be loaded with type="module"'
  );
  assert.doesNotMatch(
    converseTags[0],
    /\sdefer\b/,
    'type="module" scripts are deferred already; defer is redundant'
  );
});

test('the client waits for the Converse.js global instead of assuming a load order', () => {
  // main.js does not import the bundle, so the module system's ordering guarantees
  // do not apply to it. It must poll for the global instead.
  const src = readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');
  assert.match(src, /converseBundleReady/);
  assert.match(src, /await converseBundleReady\(\)/);
});

test('the welcome banner dismissal lasts only until the next page load', () => {
  const src = readFileSync(new URL('../web/main.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /prosody-webchat-welcome-dismissed/);
  assert.match(src, /dismissWelcomeBtnEl\.addEventListener\('click'/);
});

test('buildConverseOptions respects validated runtime locale and defaults to Spanish', () => {
  const loc = { protocol: 'https:', host: 'chat.example.com', hostname: 'chat.example.com' };
  assert.equal(buildConverseOptions({}, loc).i18n, 'es');
  assert.equal(buildConverseOptions({}, loc, null, { locale: 'en-US' }).i18n, 'en');
  assert.equal(buildConverseOptions({}, loc, null, { locale: 'fr' }).i18n, 'es');
});
