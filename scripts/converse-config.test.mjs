import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultWebSocketUrl,
  validateWebSocketUrl,
  buildConverseOptions,
} from '../web/bootstrap.js';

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
  assert.equal(
    defaultWebSocketUrl({ protocol: 'http:', host: 'localhost:8080', hostname: 'localhost' }),
    'ws://localhost:8080/xmpp-websocket'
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
  assert.throws(() => validateWebSocketUrl('https://chat.example.com/xmpp-websocket'));
  assert.throws(() => validateWebSocketUrl('javascript:alert(1)'));
});

test('buildConverseOptions produces secure fullscreen defaults for single-VPS hosting', () => {
  const opts = buildConverseOptions(
    {},
    { protocol: 'https:', host: 'chat.example.com', hostname: 'chat.example.com' }
  );
  assert.equal(opts.view_mode, 'fullscreen');
  assert.equal(opts.assets_path, './vendor/converse/');
  assert.equal(opts.websocket_url, 'wss://chat.example.com/xmpp-websocket');
  assert.equal(opts.default_domain, 'chat.example.com');
  assert.equal(opts.locked_domain, undefined);
  assert.equal(opts.allow_registration, false);
  assert.equal(opts.enable_smacks, true);
  assert.equal(opts.message_archiving, 'always');
  assert.equal(opts.theme, 'classic');
});

test('buildConverseOptions applies validated split-hosting overrides', () => {
  const opts = buildConverseOptions(
    {
      defaultWsUrl: 'wss://xmpp.example.com/xmpp-websocket',
      defaultDomain: 'xmpp.example.com',
      mucDomain: 'conference.xmpp.example.com',
      defaultRoom: 'general@conference.xmpp.example.com',
      lockDomain: true,
      theme: 'dracula',
    },
    { protocol: 'https:', host: 'defconradio.github.io', hostname: 'defconradio.github.io' }
  );
  assert.equal(opts.websocket_url, 'wss://xmpp.example.com/xmpp-websocket');
  assert.equal(opts.default_domain, 'xmpp.example.com');
  assert.equal(opts.locked_domain, 'xmpp.example.com');
  assert.equal(opts.muc_domain, 'conference.xmpp.example.com');
  assert.deepEqual(opts.auto_join_rooms, ['general@conference.xmpp.example.com']);
  assert.equal(opts.theme, 'dracula');
});

test('buildConverseOptions rejects invalid domains or room JIDs and falls back unknown theme', () => {
  const loc = { protocol: 'https:', host: 'chat.example.com', hostname: 'chat.example.com' };
  assert.throws(() => buildConverseOptions({ defaultDomain: 'bad host!' }, loc));
  assert.throws(() => buildConverseOptions({ defaultRoom: 'not-a-jid' }, loc));
  assert.equal(buildConverseOptions({ theme: 'unknown-theme' }, loc).theme, 'classic');
});
