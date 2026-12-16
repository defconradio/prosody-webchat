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
import { formFieldValue, formFields } from '../web/plugins/muc-tools-form.js';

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
  assert.deepEqual(opts.whitelisted_plugins, ['xmpp-lat-muc-tools']);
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

test('the local MUC tools plugin loads after Converse and before client initialization', () => {
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const bundle = html.indexOf('converse.min.js');
  const plugin = html.indexOf('plugins/muc-tools.js');
  const main = html.indexOf('main.js');

  assert.ok(bundle >= 0 && plugin > bundle && main > plugin);
  assert.match(html.slice(plugin - 40, plugin + 80), /type=["']module["']/);
});

test('MUC tools use local discovery and XEP-0045 voice request forms', () => {
  const plugin = readFileSync(new URL('../web/plugins/muc-tools.js', import.meta.url), 'utf8');
  assert.match(plugin, /api\.disco\.items/);
  assert.doesNotMatch(plugin, /search\.jabber\.network/);
  assert.match(plugin, /http:\/\/jabber\.org\/protocol\/muc#request/);
  assert.match(plugin, /muc#request_allow/);
  assert.match(plugin, /api\.listen\.on\('message'/);
});

test('MUC tools never read the converse session or state without a guard', () => {
  // The plugin initializes before anyone logs in and its MutationObserver fires
  // during early DOM mutations. Reading `_converse.session.get('bare_jid')` or
  // `_converse.state.chatboxes` at those moments throws and aborts
  // `initializePlugins`, which takes the whole client down.
  const plugin = readFileSync(new URL('../web/plugins/muc-tools.js', import.meta.url), 'utf8');
  assert.doesNotMatch(plugin, /_converse\.session\.get\(/);
  assert.doesNotMatch(plugin, /_converse\.state\.chatboxes\.models/);
  assert.match(plugin, /_converse\.session\?\.get\?\.\('bare_jid'\)/);
  assert.match(plugin, /_converse\.state\?\.chatboxes/);
});

test('MUC tools read the field value, not a nested option value', () => {
  // Shape of the form Prosody actually broadcasts for a voice request: the
  // list-single `muc#role` field carries a <value> inside every <option>, and
  // the field's own value comes last. Reading the first <value> descendant
  // returns "none" (the first option) and silently dropped every request.
  const el = (localName, attrs = {}, children = []) => {
    const node = {
      localName,
      namespaceURI: attrs.ns ?? null,
      children,
      getAttribute: (name) => attrs[name] ?? null,
      // Real DOM lookup is a recursive descendant search, which is exactly why
      // the nested <option><value> elements were picked up instead of the field's
      // own <value>.
      getElementsByTagNameNS: (ns, name) => {
        const found = [];
        const walk = (current) => {
          for (const child of current.children ?? []) {
            if (typeof child === 'string') continue;
            if (child.namespaceURI === ns && child.localName === name) found.push(child);
            walk(child);
          }
        };
        walk(node);
        return found;
      },
      get textContent() {
        return children.map((child) => (typeof child === 'string' ? child : child.textContent)).join('');
      },
    };
    return node;
  };
  const field = (name, ...children) => el('field', { ns: 'jabber:x:data', var: name }, children);
  const value = (text) => el('value', { ns: 'jabber:x:data' }, [text]);
  const option = (text) => el('option', { ns: 'jabber:x:data' }, [value(text)]);

  const form = el('x', { ns: 'jabber:x:data' }, [
    field('FORM_TYPE', value('http://jabber.org/protocol/muc#request')),
    field('muc#jid', value('error404@xmpp.lat/converse.js-6822435')),
    field('muc#roomnick', value('error')),
    field('muc#role', option('none'), option('visitor'), option('participant'), value('participant')),
    field('muc#request_allow', value('0')),
  ]);

  assert.equal(formFieldValue(form, 'muc#role'), 'participant');
  assert.equal(formFieldValue(form, 'muc#jid'), 'error404@xmpp.lat/converse.js-6822435');
  assert.equal(formFieldValue(form, 'muc#roomnick'), 'error');
  assert.equal(formFieldValue(form, 'FORM_TYPE'), 'http://jabber.org/protocol/muc#request');
  assert.equal(formFieldValue(form, 'muc#missing'), undefined);
  assert.equal(formFields(form).length, 5);
  assert.deepEqual(formFields(undefined), []);
});

test('MUC tools tracing stays off unless explicitly enabled and cannot throw', () => {
  const plugin = readFileSync(new URL('../web/plugins/muc-tools.js', import.meta.url), 'utf8');
  const debug = readFileSync(new URL('../web/plugins/muc-tools-debug.js', import.meta.url), 'utf8');
  // Tracing is opt-in via the `muc_tools_debug` query parameter.
  assert.match(debug, /muc_tools_debug/);
  // Trace helpers swallow their own errors so diagnostics can never break the app.
  assert.match(debug, /Tracing must never break the application/);
  // Expensive details are resolved lazily, only when tracing is on.
  assert.match(plugin, /trace\('plugin initialized', \(\) => \(/);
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
