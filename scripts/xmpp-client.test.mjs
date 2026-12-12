import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAuthStanza,
  buildBindStanza,
  buildCloseStanza,
  buildMessageStanza,
  buildOpenStanza,
  buildPingStanza,
  buildPresenceStanza,
  defaultWebSocketUrl,
  encodeSaslPlain,
  escapeXml,
  parseBareJid,
  validateWebSocketUrl,
} from '../web/xmpp.js';

test('escapeXml escapes all five XML delimiter characters', () => {
  assert.equal(escapeXml(`<tag attr="a" single='b'>&`), '&lt;tag attr=&quot;a&quot; single=&apos;b&apos;&gt;&amp;');
});

test('validateWebSocketUrl allows wss and loopback ws only', () => {
  assert.equal(validateWebSocketUrl('wss://chat.example.com/xmpp-websocket'), 'wss://chat.example.com/xmpp-websocket');
  assert.equal(validateWebSocketUrl('ws://127.0.0.1:8080/xmpp-websocket'), 'ws://127.0.0.1:8080/xmpp-websocket');
  assert.equal(validateWebSocketUrl('ws://localhost:8080/xmpp-websocket'), 'ws://localhost:8080/xmpp-websocket');
  assert.throws(() => validateWebSocketUrl('ws://chat.example.com/xmpp-websocket'));
  assert.throws(() => validateWebSocketUrl('ws://localhost.evil.com/xmpp-websocket'));
  assert.throws(() => validateWebSocketUrl('javascript:alert(1)'));
});

test('parseBareJid strips resources and rejects invalid addresses', () => {
  assert.deepEqual(parseBareJid('alice@chat.example.com/phone'), {
    bare: 'alice@chat.example.com',
    local: 'alice',
    domain: 'chat.example.com',
  });
  assert.throws(() => parseBareJid('not-a-jid'));
  assert.throws(() => parseBareJid('alice@bad host'));
  assert.throws(() => parseBareJid('al<ice>@chat.example.com'));
});

test('encodeSaslPlain encodes UTF-8 credentials as RFC 4616 base64', () => {
  const decoded = Buffer.from(encodeSaslPlain('alice', 'p@ss-ñ'), 'base64').toString('utf8');
  assert.equal(decoded, '\u0000alice\u0000p@ss-ñ');
});

test('defaultWebSocketUrl matches page scheme and host', () => {
  assert.equal(
    defaultWebSocketUrl({ protocol: 'https:', host: 'chat.example.com' }),
    'wss://chat.example.com/xmpp-websocket',
  );
  assert.equal(
    defaultWebSocketUrl({ protocol: 'http:', host: '127.0.0.1:8080' }),
    'ws://127.0.0.1:8080/xmpp-websocket',
  );
});

test('stanza builders escape dynamic fields and enforce message type', () => {
  assert.match(buildOpenStanza('chat.example.com'), /^<open xmlns="urn:ietf:params:xml:ns:xmpp-framing" to="chat\.example\.com"/);
  assert.equal(buildCloseStanza(), '<close xmlns="urn:ietf:params:xml:ns:xmpp-framing"/>');
  assert.match(buildAuthStanza('alice', 'secret'), /^<auth xmlns="urn:ietf:params:xml:ns:xmpp-sasl" mechanism="PLAIN">/);
  assert.match(buildBindStanza('b1', 'web'), /<resource>web<\/resource>/);
  assert.equal(buildPresenceStanza(), '<presence/>');
  assert.match(buildPresenceStanza('general@conference.example.com/alice', true), /protocol\/muc/);
  assert.equal(
    buildMessageStanza({ id: 'm1', to: 'bob@example.com', type: 'evil', body: '<b>hi</b>' }),
    '<message id="m1" to="bob@example.com" type="chat"><body>&lt;b&gt;hi&lt;/b&gt;</body></message>',
  );
  assert.match(buildPingStanza('p1', 'chat.example.com'), /urn:xmpp:ping/);
});
