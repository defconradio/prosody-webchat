import { defaultWebSocketUrl, parseBareJid, XmppClient } from './xmpp.js';

const cfg = window.XMPP_CONFIG || {};
const LAST_JID_KEY = 'prosody_webchat_jid';
const LAST_WS_KEY = 'prosody_webchat_ws';

const els = {
  loginView: document.getElementById('loginView'),
  loginForm: document.getElementById('loginForm'),
  jidInput: document.getElementById('jidInput'),
  passwordInput: document.getElementById('passwordInput'),
  connectionDetails: document.getElementById('connectionDetails'),
  wsUrlInput: document.getElementById('wsUrlInput'),
  initialRoomInput: document.getElementById('initialRoomInput'),
  loginError: document.getElementById('loginError'),
  connectBtn: document.getElementById('connectBtn'),

  workspaceView: document.getElementById('workspaceView'),
  sidebar: document.getElementById('sidebar'),
  sidebarBackdrop: document.getElementById('sidebarBackdrop'),
  openSidebarBtn: document.getElementById('openSidebarBtn'),
  closeSidebarBtn: document.getElementById('closeSidebarBtn'),
  roomList: document.getElementById('roomList'),
  roomEmpty: document.getElementById('roomEmpty'),
  joinRoomForm: document.getElementById('joinRoomForm'),
  roomJidInput: document.getElementById('roomJidInput'),
  dmList: document.getElementById('dmList'),
  dmEmpty: document.getElementById('dmEmpty'),
  newDmForm: document.getElementById('newDmForm'),
  dmJidInput: document.getElementById('dmJidInput'),
  accountLabel: document.getElementById('accountLabel'),

  activeTitle: document.getElementById('activeTitle'),
  connectionStatus: document.getElementById('connectionStatus'),
  connectionStatusText: document.getElementById('connectionStatusText'),
  leaveRoomBtn: document.getElementById('leaveRoomBtn'),
  signOutBtn: document.getElementById('signOutBtn'),
  workspaceError: document.getElementById('workspaceError'),
  emptyChatState: document.getElementById('emptyChatState'),
  messageList: document.getElementById('messageList'),
  messageViewport: document.getElementById('mainContent'),
  composerForm: document.getElementById('composerForm'),
  messageInput: document.getElementById('messageInput'),
  sendBtn: document.getElementById('sendBtn'),
};

const state = {
  connected: false,
  bareJid: '',
  localNick: '',
  pendingRoom: '',
  activeId: null,
  conversations: new Map(),
};

function formatTime(date) {
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function showLoginError(message) {
  els.loginError.textContent = message;
  els.loginError.hidden = !message;
}

function showWorkspaceError(message) {
  els.workspaceError.textContent = message;
  els.workspaceError.hidden = !message;
}

function setSidebarOpen(open) {
  els.sidebar.classList.toggle('is-open', open);
  els.sidebarBackdrop.hidden = !open;
  els.openSidebarBtn.setAttribute('aria-expanded', String(open));
}

function ensureConversation(id, type, nick = '') {
  if (!state.conversations.has(id)) {
    state.conversations.set(id, {
      id,
      type,
      nick,
      unread: 0,
      messages: [],
      seenIds: new Set(),
    });
  }
  return state.conversations.get(id);
}

function renderSidebar() {
  els.roomList.textContent = '';
  els.dmList.textContent = '';

  let roomCount = 0;
  let dmCount = 0;

  for (const conv of state.conversations.values()) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'conversation-item';
    button.setAttribute('aria-current', conv.id === state.activeId ? 'true' : 'false');

    const name = document.createElement('span');
    name.className = 'conversation-name';
    name.textContent = conv.type === 'groupchat' ? conv.id.split('@')[0] : conv.id;
    button.title = conv.id;
    button.appendChild(name);

    if (conv.unread > 0) {
      const badge = document.createElement('span');
      badge.className = 'unread-count';
      badge.textContent = String(conv.unread);
      badge.setAttribute('aria-label', `${conv.unread} unread`);
      button.appendChild(badge);
    }

    button.addEventListener('click', () => selectConversation(conv.id));
    li.appendChild(button);

    if (conv.type === 'groupchat') {
      els.roomList.appendChild(li);
      roomCount += 1;
    } else {
      els.dmList.appendChild(li);
      dmCount += 1;
    }
  }

  els.roomEmpty.hidden = roomCount > 0;
  els.dmEmpty.hidden = dmCount > 0;
}

function buildMessageElement(msg) {
  const li = document.createElement('li');
  li.className = 'message-row';

  const time = document.createElement('time');
  time.className = 'message-time';
  time.dateTime = msg.timestamp.toISOString();
  time.textContent = formatTime(msg.timestamp);

  const content = document.createElement('div');
  content.className = 'message-content';

  const sender = document.createElement('span');
  sender.className = msg.outgoing ? 'message-sender is-self' : 'message-sender';
  sender.textContent = msg.sender;

  const body = document.createElement('span');
  body.className = 'message-body';
  body.textContent = msg.body;

  content.append(sender, body);
  li.append(time, content);
  return li;
}

function isNearBottom() {
  const vp = els.messageViewport;
  return vp.scrollHeight - vp.scrollTop <= vp.clientHeight + 48;
}

function scrollToBottom() {
  els.messageViewport.scrollTop = els.messageViewport.scrollHeight;
}

function renderActiveConversation() {
  const conv = state.activeId ? state.conversations.get(state.activeId) : null;
  if (!conv) {
    els.activeTitle.textContent = 'Select a conversation';
    els.leaveRoomBtn.hidden = true;
    els.messageList.hidden = true;
    els.emptyChatState.hidden = false;
    els.messageInput.disabled = true;
    els.sendBtn.disabled = true;
    return;
  }

  els.activeTitle.textContent = conv.id;
  els.leaveRoomBtn.hidden = conv.type !== 'groupchat';
  els.emptyChatState.hidden = false;
  els.messageList.textContent = '';

  if (conv.messages.length === 0) {
    els.emptyChatState.querySelector('.empty-state-title').textContent = 'No messages yet';
    els.emptyChatState.querySelector('.empty-state-body').textContent = `Send the first message to ${conv.id}.`;
    els.messageList.hidden = true;
  } else {
    els.emptyChatState.hidden = true;
    const fragment = document.createDocumentFragment();
    for (const msg of conv.messages) {
      fragment.appendChild(buildMessageElement(msg));
    }
    els.messageList.appendChild(fragment);
    els.messageList.hidden = false;
    scrollToBottom();
  }

  els.messageInput.disabled = !state.connected;
  els.sendBtn.disabled = !state.connected;
}

function selectConversation(id) {
  const conv = state.conversations.get(id);
  if (!conv) return;
  state.activeId = id;
  conv.unread = 0;
  showWorkspaceError('');
  renderSidebar();
  renderActiveConversation();
  setSidebarOpen(false);
  if (state.connected) els.messageInput.focus();
}

function appendMessage(conv, msg) {
  if (msg.id && conv.seenIds.has(msg.id)) return;
  if (msg.id) conv.seenIds.add(msg.id);
  conv.messages.push(msg);

  if (conv.id === state.activeId) {
    const stick = isNearBottom();
    els.emptyChatState.hidden = true;
    els.messageList.hidden = false;
    els.messageList.appendChild(buildMessageElement(msg));
    if (stick) scrollToBottom();
  } else {
    conv.unread += 1;
    renderSidebar();
  }
}

const client = new XmppClient({
  onStatus(phase, fullJid) {
    if (phase === 'connected') {
      state.connected = true;
      state.bareJid = fullJid.split('/')[0];
      state.localNick = state.bareJid.split('@')[0];
      els.accountLabel.textContent = state.bareJid;
      els.connectionStatus.dataset.state = 'connected';
      els.connectionStatusText.textContent = 'Connected';
      els.connectBtn.disabled = false;
      els.connectBtn.textContent = 'Sign in';
      els.loginView.hidden = true;
      els.workspaceView.hidden = false;
      showLoginError('');
      showWorkspaceError('');

      if (state.pendingRoom) {
        const room = state.pendingRoom;
        state.pendingRoom = '';
        try {
          const joined = client.joinRoom(room, state.localNick);
          ensureConversation(joined.bare, 'groupchat', joined.nick);
          selectConversation(joined.bare);
          return;
        } catch (err) {
          showWorkspaceError(err.message);
        }
      }
      renderSidebar();
      renderActiveConversation();
      return;
    }

    if (phase === 'disconnected') {
      state.connected = false;
      els.connectionStatus.dataset.state = 'disconnected';
      els.connectionStatusText.textContent = 'Disconnected';
      els.connectBtn.disabled = false;
      els.connectBtn.textContent = 'Sign in';
      els.messageInput.disabled = true;
      els.sendBtn.disabled = true;
      return;
    }

    els.connectionStatus.dataset.state = 'connecting';
    els.connectionStatusText.textContent = 'Connecting';
    els.connectBtn.disabled = true;
    els.connectBtn.textContent = 'Connecting...';
  },

  onMessage(msg) {
    const conv = ensureConversation(msg.conversationId, msg.type, state.localNick);
    const isOwnRoomEcho = msg.type === 'groupchat' && msg.sender === (conv.nick || state.localNick);
    appendMessage(conv, { ...msg, outgoing: isOwnRoomEcho });
    if (state.conversations.size === 1 && !state.activeId) {
      selectConversation(conv.id);
    } else {
      renderSidebar();
    }
  },

  onError(message) {
    if (els.workspaceView.hidden) {
      showLoginError(message);
    } else {
      showWorkspaceError(message);
    }
  },
});

function initDefaults() {
  const savedJid = localStorage.getItem(LAST_JID_KEY) || (cfg.defaultDomain ? `@${cfg.defaultDomain}` : '');
  const autoWs = defaultWebSocketUrl(window.location);
  const initialWs = cfg.defaultWsUrl || localStorage.getItem(LAST_WS_KEY) || autoWs;

  if (savedJid && !savedJid.startsWith('@')) els.jidInput.value = savedJid;
  else if (cfg.defaultDomain) els.jidInput.placeholder = `alice@${cfg.defaultDomain}`;

  els.wsUrlInput.value = initialWs;
  if (cfg.defaultRoom) els.initialRoomInput.value = cfg.defaultRoom;

  if (!cfg.defaultWsUrl && window.location.hostname.endsWith('.github.io')) {
    els.connectionDetails.open = true;
  }
}

els.loginForm.addEventListener('submit', (event) => {
  event.preventDefault();
  showLoginError('');

  const jid = els.jidInput.value.trim();
  const password = els.passwordInput.value;
  const wsUrl = els.wsUrlInput.value.trim();
  state.pendingRoom = els.initialRoomInput.value.trim();

  try {
    localStorage.setItem(LAST_JID_KEY, jid);
    localStorage.setItem(LAST_WS_KEY, wsUrl);
    client.connect({ wsUrl, jid, password });
    els.passwordInput.value = '';
  } catch (err) {
    showLoginError(err.message);
  }
});

els.joinRoomForm.addEventListener('submit', (event) => {
  event.preventDefault();
  showWorkspaceError('');
  try {
    const joined = client.joinRoom(els.roomJidInput.value, state.localNick);
    ensureConversation(joined.bare, 'groupchat', joined.nick);
    els.roomJidInput.value = '';
    selectConversation(joined.bare);
  } catch (err) {
    showWorkspaceError(err.message);
  }
});

els.newDmForm.addEventListener('submit', (event) => {
  event.preventDefault();
  showWorkspaceError('');
  try {
    const parsed = parseBareJid(els.dmJidInput.value);
    ensureConversation(parsed.bare, 'chat');
    els.dmJidInput.value = '';
    selectConversation(parsed.bare);
  } catch (err) {
    showWorkspaceError(err.message);
  }
});

els.composerForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const conv = state.activeId ? state.conversations.get(state.activeId) : null;
  const body = els.messageInput.value.trim();
  if (!conv || !body || !state.connected) return;

  try {
    const id = client.sendMessage(conv.id, conv.type, body);
    els.messageInput.value = '';
    // Group chats echo the stanza back from Prosody; direct chats are appended locally.
    if (conv.type === 'chat' && id) {
      appendMessage(conv, {
        id,
        type: 'chat',
        conversationId: conv.id,
        sender: state.localNick,
        body,
        timestamp: new Date(),
        outgoing: true,
      });
    }
  } catch (err) {
    showWorkspaceError(err.message);
  }
});

els.leaveRoomBtn.addEventListener('click', () => {
  const conv = state.activeId ? state.conversations.get(state.activeId) : null;
  if (!conv || conv.type !== 'groupchat') return;
  try {
    if (state.connected) client.leaveRoom(conv.id, conv.nick || state.localNick);
  } catch {
    // Ignore errors if already disconnected.
  }
  state.conversations.delete(conv.id);
  const next = state.conversations.keys().next().value || null;
  state.activeId = next;
  renderSidebar();
  renderActiveConversation();
});

els.signOutBtn.addEventListener('click', () => {
  client.disconnect();
  state.conversations.clear();
  state.activeId = null;
  state.bareJid = '';
  state.localNick = '';
  setSidebarOpen(false);
  els.workspaceView.hidden = true;
  els.loginView.hidden = false;
  showWorkspaceError('');
  els.passwordInput.focus();
});

els.openSidebarBtn.addEventListener('click', () => setSidebarOpen(true));
els.closeSidebarBtn.addEventListener('click', () => setSidebarOpen(false));
els.sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.connected) {
    try {
      client.sendPing();
    } catch {
      // Ignore transient wake errors; socket close event updates status.
    }
  }
});

initDefaults();
