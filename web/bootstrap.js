const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const DOMAIN_RE = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
const BARE_JID_RE = /^[^\s@/"'&<>:]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
const ALLOWED_THEMES = new Set(['classic', 'dracula', 'cyberpunk']);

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

export function buildConverseOptions(userConfig = {}, loc) {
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

  const options = {
    view_mode: 'fullscreen',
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
    enable_smacks: true,
    show_desktop_notifications: true,
    theme,
    dark_theme: 'dracula',
    loglevel: 'warn',
  };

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
