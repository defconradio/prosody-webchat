import { DEFAULT_LOCALE, normalizeLocale } from './i18n.js';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const DOMAIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
const BARE_JID_RE = /^[^\s@/"'&<>:]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
const ALLOWED_THEMES = new Set(['classic', 'dracula', 'cyberpunk']);

export const HANDOFF_STORAGE_KEY = 'xmpp_one_time_handoff';
const HANDOFF_TTL_MS = 60_000;

export function isLoopbackHost(hostname) {
  return LOOPBACK_HOSTS.has(String(hostname || '').toLowerCase());
}

export function defaultWebSocketUrl(loc) {
  if (!loc || !loc.host) {
    throw new Error('Cannot derive WebSocket URL without a page host.');
  }
  const isHttpLoopback = loc.protocol === 'http:' && isLoopbackHost(loc.hostname);
  const scheme = isHttpLoopback ? 'ws:' : 'wss:';
  return `${scheme}//${loc.host}/xmpp-websocket`;
}

export function validateWebSocketUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('WebSocket URL must be a non-empty string.');
  }
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error('WebSocket URL is malformed.');
  }
  if (parsed.protocol === 'wss:') {
    return parsed.toString();
  }
  if (parsed.protocol === 'ws:' && isLoopbackHost(parsed.hostname)) {
    return parsed.toString();
  }
  throw new Error('Only wss:// URLs are permitted outside loopback development hosts.');
}

export function resolveAuthBridgeUrl(userConfig = {}, loc) {
  const raw = userConfig?.authBridgeUrl;
  if (typeof raw === 'string' && raw.trim()) {
    let parsed;
    try {
      parsed = new URL(raw.trim());
    } catch {
      throw new Error('authBridgeUrl is malformed.');
    }
    const isHttpLoopback = parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname);
    if (parsed.protocol !== 'https:' && !isHttpLoopback) {
      throw new Error('authBridgeUrl must use https:// outside loopback development hosts.');
    }
    return parsed.toString().replace(/\/+$/, '');
  }
  if (!loc || !loc.origin) {
    throw new Error('Cannot derive authBridgeUrl without a page origin.');
  }
  return `${loc.origin.replace(/\/+$/, '')}/auth`;
}

export function consumeOneTimeHandoff(storage, nowMs = Date.now()) {
  if (!storage || typeof storage.getItem !== 'function') {
    return null;
  }
  let raw = null;
  try {
    raw = storage.getItem(HANDOFF_STORAGE_KEY);
    storage.removeItem(HANDOFF_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed.jid !== 'string' ||
      !BARE_JID_RE.test(parsed.jid) ||
      typeof parsed.password !== 'string' ||
      parsed.password.length < 16 ||
      typeof parsed.createdAt !== 'number' ||
      nowMs - parsed.createdAt > HANDOFF_TTL_MS ||
      parsed.createdAt > nowMs + 5_000
    ) {
      return null;
    }
    return { jid: parsed.jid, password: parsed.password };
  } catch {
    return null;
  }
}

function optionalDomain(value, label) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return undefined;
  }
  const cleaned = String(value).trim().toLowerCase();
  if (!DOMAIN_RE.test(cleaned)) {
    throw new Error(`Invalid ${label}: "${cleaned}".`);
  }
  return cleaned;
}

function optionalBareJid(value, label) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return undefined;
  }
  const cleaned = String(value).trim().toLowerCase();
  if (!BARE_JID_RE.test(cleaned)) {
    throw new Error(`Invalid ${label}: "${cleaned}".`);
  }
  return cleaned;
}

export function buildConverseOptions(userConfig = {}, loc, handoff = null, runtime = {}) {
  const cfg = userConfig && typeof userConfig === 'object' ? userConfig : {};
  const websocketUrl = cfg.defaultWsUrl
    ? validateWebSocketUrl(cfg.defaultWsUrl)
    : validateWebSocketUrl(defaultWebSocketUrl(loc));

  const inferredHost = loc && loc.hostname && DOMAIN_RE.test(loc.hostname)
    ? loc.hostname.toLowerCase()
    : undefined;

  const defaultDomain = optionalDomain(cfg.defaultDomain, 'defaultDomain') || inferredHost;
  const mucDomain = optionalDomain(cfg.mucDomain, 'mucDomain');
  const defaultRoom = optionalBareJid(cfg.defaultRoom, 'defaultRoom');

  const rawTheme = typeof cfg.theme === 'string' ? cfg.theme.trim().toLowerCase() : 'classic';
  const theme = ALLOWED_THEMES.has(rawTheme) ? rawTheme : 'classic';
  const locale = normalizeLocale(runtime?.locale) || normalizeLocale(cfg.defaultLocale) || DEFAULT_LOCALE;

  const options = {
    view_mode: 'embedded',
    assets_path: './vendor/converse/',
    websocket_url: websocketUrl,
    authentication: 'login',
    allow_registration: false,
    allow_logout: true,
    auto_login: false,
    allow_non_roster_messaging: true,
    allow_message_corrections: 'last',
    allow_message_retraction: 'all',
    message_archiving: 'always',
    omemo_default: true,
    whitelisted_plugins: ['xmpp-lat-muc-tools'],
    enable_smacks: true,
    show_desktop_notifications: true,
    i18n: locale,
    theme,
    dark_theme: 'dracula',
    loglevel: 'warn',
  };

  if (handoff && handoff.jid && handoff.password) {
    options.jid = handoff.jid;
    options.password = handoff.password;
    options.auto_login = true;
  }

  if (defaultDomain) {
    options.default_domain = defaultDomain;
    options.domain_placeholder = defaultDomain;
    if (cfg.lockDomain === true) {
      options.locked_domain = defaultDomain;
    }
  }
  if (mucDomain) {
    options.muc_domain = mucDomain;
  }
  if (defaultRoom) {
    options.auto_join_rooms = [defaultRoom];
  }

  return options;
}
