// Minimal zero-dependency RFC 7395 XMPP-over-WebSocket client.
// Supports SASL PLAIN (over wss:// or loopback ws://), resource binding,
// direct chat (type="chat"), multi-user chat (XEP-0045), and keepalive pings.

const XML_ENTITIES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

const WS_URL_RE = /^wss:\/\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+$|^ws:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?(\/[^\s]*)?$/;
const BARE_JID_RE = /^([^\s@<>&"']{1,64})@([A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)$/;

export function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => XML_ENTITIES[ch]);
}

export function validateWebSocketUrl(raw) {
  const url = String(raw || '').trim();
  if (!WS_URL_RE.test(url)) {
    throw new Error('Use a secure wss:// WebSocket URL (ws:// is allowed only for localhost).');
  }
  return url;
}

export function parseBareJid(raw) {
  const withoutResource = String(raw || '').trim().split('/')[0];
  if (withoutResource.length > 254) {
    throw new Error('Address is too long.');
  }
  const match = BARE_JID_RE.exec(withoutResource);
  if (!match) {
    throw new Error('Enter a valid XMPP address like user@example.com.');
  }
  return {
    bare: `${match[1]}@${match[2]}`,
    local: match[1],
    domain: match[2],
  };
}

export function defaultWebSocketUrl(loc) {
  if (!loc || !loc.host) return '';
  const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${loc.host}/xmpp-websocket`;
}

export function encodeSaslPlain(authcid, password) {
  const bytes = new TextEncoder().encode(`\u0000${authcid}\u0000${password}`);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function buildOpenStanza(domain) {
  return `<open xmlns="urn:ietf:params:xml:ns:xmpp-framing" to="${escapeXml(domain)}" version="1.0"/>`;
}

export function buildCloseStanza() {
  return '<close xmlns="urn:ietf:params:xml:ns:xmpp-framing"/>';
}

export function buildAuthStanza(authcid, password) {
  return `<auth xmlns="urn:ietf:params:xml:ns:xmpp-sasl" mechanism="PLAIN">${encodeSaslPlain(authcid, password)}</auth>`;
}

export function buildBindStanza(id, resource) {
  return (
    `<iq type="set" id="${escapeXml(id)}">` +
    `<bind xmlns="urn:ietf:params:xml:ns:xmpp-bind">` +
    `<resource>${escapeXml(resource)}</resource>` +
    '</bind></iq>'
  );
}

export function buildPresenceStanza(to = '', includeMuc = false) {
  if (!to) return '<presence/>';
  const body = includeMuc
    ? '<x xmlns="http://jabber.org/protocol/muc"><history maxstanzas="30"/></x>'
    : '';
  return `<presence to="${escapeXml(to)}">${body}</presence>`;
}

export function buildUnavailablePresence(to) {
  return `<presence to="${escapeXml(to)}" type="unavailable"/>`;
}

export function buildMessageStanza({ id, to, type, body }) {
  const safeType = type === 'groupchat' ? 'groupchat' : 'chat';
  return (
    `<message id="${escapeXml(id)}" to="${escapeXml(to)}" type="${safeType}">` +
    `<body>${escapeXml(body)}</body>` +
    '</message>'
  );
}

export function buildPingStanza(id, domain) {
  return (
    `<iq type="get" id="${escapeXml(id)}" to="${escapeXml(domain)}">` +
    '<ping xmlns="urn:xmpp:ping"/>' +
    '</iq>'
  );
}

function nextId(prefix) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function directChild(node, localName) {
  for (const child of node.children) {
    if (child.localName === localName) return child;
  }
  return null;
}

export class XmppClient {
  constructor({ onStatus, onMessage, onError } = {}) {
    this.onStatus = onStatus || (() => {});
    this.onMessage = onMessage || (() => {});
    this.onError = onError || (() => {});
    this.ws = null;
    this.parser = new DOMParser();
    this.phase = 'disconnected';
    this.jid = null;
    this.fullJid = '';
    this.secret = '';
    this.bindId = '';
    this.pingTimer = null;
    this.closingByUser = false;
  }

  connect({ wsUrl, jid, password }) {
    this.disconnect();
    const safeUrl = validateWebSocketUrl(wsUrl);
    const parsed = parseBareJid(jid);
    if (!password) {
      throw new Error('Enter your password.');
    }

    this.closingByUser = false;
    this.jid = parsed;
    this.fullJid = parsed.bare;
    this.secret = String(password);
    this.setPhase('connecting');

    const socket = new WebSocket(safeUrl, 'xmpp');
    this.ws = socket;

    socket.addEventListener('open', () => {
      if (this.ws !== socket) return;
      this.setPhase('opening');
      socket.send(buildOpenStanza(this.jid.domain));
    });

    socket.addEventListener('message', (event) => {
      if (this.ws !== socket || typeof event.data !== 'string') return;
      this.handleFrame(event.data);
    });

    socket.addEventListener('error', () => {
      if (this.ws !== socket || this.closingByUser) return;
      this.onError('Could not connect to the XMPP WebSocket endpoint.');
    });

    socket.addEventListener('close', () => {
      if (this.ws !== socket) return;
      this.cleanup();
      this.setPhase('disconnected');
    });
  }

  disconnect() {
    this.closingByUser = true;
    const socket = this.ws;
    this.cleanup();
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(buildCloseStanza());
      } catch {
        // Ignore send errors while tearing down the socket.
      }
      socket.close(1000, 'Signed out');
    } else if (socket && socket.readyState === WebSocket.CONNECTING) {
      socket.close();
    }
    this.setPhase('disconnected');
  }

  joinRoom(roomBareJid, nick) {
    const parsed = parseBareJid(roomBareJid);
    const cleanNick = String(nick || this.jid?.local || 'guest').trim().slice(0, 32);
    if (!cleanNick || cleanNick.includes('/')) {
      throw new Error('Enter a valid room nickname.');
    }
    const occupantJid = `${parsed.bare}/${cleanNick}`;
    this.sendRaw(buildPresenceStanza(occupantJid, true));
    return { bare: parsed.bare, nick: cleanNick };
  }

  leaveRoom(roomBareJid, nick) {
    this.sendRaw(buildUnavailablePresence(`${roomBareJid}/${nick}`));
  }

  sendMessage(to, type, body) {
    const trimmed = String(body || '').trim();
    if (!trimmed) return null;
    const id = nextId('msg');
    this.sendRaw(buildMessageStanza({ id, to, type, body: trimmed }));
    return id;
  }

  sendPing() {
    if (this.phase !== 'connected' || !this.jid) return;
    this.sendRaw(buildPingStanza(nextId('ping'), this.jid.domain));
  }

  sendRaw(xml) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Not connected to the server.');
    }
    this.ws.send(xml);
  }

  setPhase(next) {
    this.phase = next;
    this.onStatus(next, this.fullJid);
  }

  startKeepalive() {
    this.stopKeepalive();
    this.pingTimer = window.setInterval(() => {
      if (!document.hidden && this.phase === 'connected') {
        try {
          this.sendPing();
        } catch {
          // Close event handles disconnected transitions.
        }
      }
    }, 45000);
  }

  stopKeepalive() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  cleanup() {
    this.stopKeepalive();
    this.secret = '';
    this.ws = null;
  }

  handleFrame(rawXml) {
    const doc = this.parser.parseFromString(rawXml, 'application/xml');
    const root = doc.documentElement;
    if (!root || root.localName === 'parsererror') return;

    switch (root.localName) {
      case 'features':
        this.handleFeatures(root);
        break;
      case 'success':
        this.setPhase('reopening');
        this.sendRaw(buildOpenStanza(this.jid.domain));
        break;
      case 'failure': {
        this.secret = '';
        const reason = root.firstElementChild?.localName || 'authentication-failed';
        this.onError(`Sign-in rejected by server (${reason}).`);
        this.disconnect();
        break;
      }
      case 'iq':
        this.handleIq(root);
        break;
      case 'message':
        this.handleMessage(root);
        break;
      case 'error':
        this.onError(`Stream error (${root.firstElementChild?.localName || 'unknown'}).`);
        this.disconnect();
        break;
      case 'close':
        this.disconnect();
        break;
      default:
        break;
    }
  }

  handleFeatures(features) {
    const mechanisms = directChild(features, 'mechanisms');
    if (this.phase === 'opening' && mechanisms) {
      const supported = Array.from(mechanisms.children).map((el) => el.textContent?.trim());
      if (!supported.includes('PLAIN')) {
        this.secret = '';
        this.onError('Server did not advertise SASL PLAIN over this connection.');
        this.disconnect();
        return;
      }
      const stanza = buildAuthStanza(this.jid.local, this.secret);
      this.secret = '';
      this.setPhase('authenticating');
      this.sendRaw(stanza);
      return;
    }

    const bind = directChild(features, 'bind');
    if (this.phase === 'reopening' && bind) {
      this.bindId = nextId('bind');
      const resource = `web-${Math.random().toString(36).slice(2, 6)}`;
      this.setPhase('binding');
      this.sendRaw(buildBindStanza(this.bindId, resource));
    }
  }

  handleIq(iq) {
    if (iq.getAttribute('id') !== this.bindId) return;
    if (iq.getAttribute('type') !== 'result') {
      this.onError('Could not bind an XMPP session resource.');
      this.disconnect();
      return;
    }
    const boundJid = iq.querySelector('jid')?.textContent?.trim();
    if (boundJid) this.fullJid = boundJid;
    this.sendRaw(buildPresenceStanza());
    this.setPhase('connected');
    this.startKeepalive();
  }

  handleMessage(msg) {
    const bodyEl = directChild(msg, 'body');
    const body = bodyEl?.textContent;
    if (!body) return;

    const type = msg.getAttribute('type') === 'groupchat' ? 'groupchat' : 'chat';
    const fromRaw = msg.getAttribute('from') || '';
    const slashIdx = fromRaw.indexOf('/');
    const fromBare = slashIdx === -1 ? fromRaw : fromRaw.slice(0, slashIdx);
    const fromResource = slashIdx === -1 ? '' : fromRaw.slice(slashIdx + 1);
    const delayEl = directChild(msg, 'delay');
    const stamp = delayEl?.getAttribute('stamp');
    const timestamp = stamp ? new Date(stamp) : new Date();

    this.onMessage({
      id: msg.getAttribute('id') || nextId('in'),
      type,
      conversationId: fromBare,
      sender: type === 'groupchat' ? (fromResource || fromBare) : fromBare.split('@')[0],
      body,
      timestamp: Number.isNaN(timestamp.getTime()) ? new Date() : timestamp,
      outgoing: false,
    });
  }
}
